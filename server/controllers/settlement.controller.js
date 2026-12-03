const crypto = require("crypto");
const bcrypt = require("bcrypt");
const User = require("../models/user.model");
const Manual = require("../models/manual.model");
const Transaction = require("../models/transaction.model");
const Withdrawal = require("../models/withdrawal.model");
const { getRepTier } = require("../util/tier");
const { invalidateRepPortal } = require("../util/redis");
const { squadRequest } = require("../services/squadApi.service");

const BANKS_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const NIGERIAN_BANKS_API_URL =
  process.env.NIGERIAN_BANKS_API_URL || "https://nigerianbanks.xyz";

let cachedBanks = null;
let cacheExpiresAt = 0;

const normalizeAccountNumber = (value) => String(value || "").replace(/\D/g, "");

const tokenizeName = (name) => {
  const rawTokens = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  return [...new Set(rawTokens)];
};

const verifyNameMatchesProfile = (profileName, resolvedAccountName) => {
  const profileTokens = tokenizeName(profileName);
  const bankTokens = new Set(tokenizeName(resolvedAccountName));

  const matches = profileTokens.filter((token) => bankTokens.has(token));
  const requiredMatches = Math.min(2, profileTokens.length);
  return {
    isMatch: requiredMatches > 0 && matches.length >= requiredMatches,
    matchedTokens: matches,
    requiredMatches,
  };
};

const getPaystackBanksList = async () => {
  if (cachedBanks && Date.now() < cacheExpiresAt) {
    return cachedBanks;
  }

  const paystackSecret = String(process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!paystackSecret) {
    const error = new Error(
      "Bank list service is not configured (missing PAYSTACK_SECRET_KEY)."
    );
    error.statusCode = 500;
    throw error;
  }

  const response = await fetch("https://api.paystack.co/bank?country=nigeria", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${paystackSecret}`,
      Accept: "application/json",
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.status === false || !Array.isArray(payload?.data)) {
    const error = new Error(
      payload?.message || "Unable to fetch Nigerian banks from Paystack API."
    );
    error.statusCode = response.status >= 400 ? response.status : 502;
    throw error;
  }

  const normalized = payload.data
    .filter(
      (bank) => bank && bank.name && bank.code && !bank.is_deleted && bank.active !== false
    )
    .map((bank) => ({
      name: String(bank.name).trim(),
      code: String(bank.code).trim(),
      nipCode: bank.nip_code ? String(bank.nip_code).trim() : undefined,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (normalized.length === 0) {
    const error = new Error("Paystack bank API returned no active Nigerian banks.");
    error.statusCode = 502;
    throw error;
  }

  cachedBanks = normalized;
  cacheExpiresAt = Date.now() + BANKS_CACHE_TTL_MS;
  return cachedBanks;
};

const resolveBankAccountViaPaystack = async ({ accountNumber, bankCode }) => {
  const paystackSecret = String(process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!paystackSecret) {
    const error = new Error(
      "Bank verification service is not configured (missing PAYSTACK_SECRET_KEY)."
    );
    error.statusCode = 500;
    throw error;
  }

  const url = `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
    accountNumber
  )}&bank_code=${encodeURIComponent(bankCode)}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${paystackSecret}`,
      Accept: "application/json",
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.status !== true || !payload?.data?.account_name) {
    const error = new Error(
      payload?.message || "Could not resolve account details with Paystack."
    );
    error.statusCode = response.status >= 400 ? response.status : 422;
    throw error;
  }

  return {
    accountName: String(payload.data.account_name).trim(),
    accountNumber: String(payload.data.account_number || accountNumber).trim(),
  };
};

const resolveSquadTransferBankCode = async (storedBankCode, storedBankName) => {
  const code = String(storedBankCode || "").trim();
  const banks = await getPaystackBanksList().catch(() => []);
  const matchedCached = banks.find((b) => b.code === code);
  if (matchedCached?.nipCode) {
    return matchedCached.nipCode;
  }

  try {
    const response = await fetch(NIGERIAN_BANKS_API_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const data = await response.json().catch(() => []);
      const list = Array.isArray(data) ? data : data?.data || [];
      const nameLower = String(storedBankName || "").trim().toLowerCase();
      const dynamicMatch = list.find(
        (item) =>
          String(item.code || "").trim() === code ||
          String(item.nipCode || item.nip_code || "").trim() === code ||
          (nameLower &&
            String(item.name || item.bank_name || "")
              .trim()
              .toLowerCase() === nameLower)
      );
      const dynamicNip = String(
        dynamicMatch?.nipCode || dynamicMatch?.nip_code || dynamicMatch?.code || ""
      ).trim();
      if (dynamicNip) {
        return dynamicNip;
      }
    }
  } catch (err) {
    console.warn("Dynamic NIP bank lookup fallback skipped:", err.message);
  }

  return code;
};

const buildSummaryData = async (repId) => {
  const user = await User.findById(repId)
    .select("fullName settlementAccount")
    .lean();
  const manuals = await Manual.find({ addedBy: repId })
    .select("_id courseCode courseTitle price printedStock claimedCount salesCount")
    .lean();
  const manualIds = manuals.map((m) => m._id);

  const transactions = await Transaction.find({
    $or: [{ manual: { $in: manualIds } }, { repId }],
    status: { $in: ["SUCCESS", "PAID"] },
  })
    .sort({ paymentDate: -1, createdAt: -1 })
    .populate("student", "fullName matricNumber department level")
    .populate("manual", "courseCode courseTitle")
    .lean();

  const withdrawals = await Withdrawal.find({
    $or: [{ rep: repId }, { representative: repId }],
  })
    .sort({ createdAt: -1 })
    .lean();

  const totalSales = transactions.reduce(
    (sum, tx) => sum + Number(tx.amount || 0),
    0
  );
  const collectedRevenue = transactions
    .filter(
      (tx) =>
        tx.collectionStatus === "collected" || tx.dispatchStatus === "CLAIMED"
    )
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  const tier = getRepTier();
  const feeRate = tier.isFree ? 0 : Number(tier.feePercentage || 0);
  const systemDeduction = Number(((totalSales * feeRate) / 100).toFixed(2));

  const totalWithdrawn = withdrawals
    .filter((w) => !["failed", "Failed"].includes(w.status))
    .reduce((sum, w) => sum + Number(w.amount || 0), 0);

  const withdrawableBalance = Math.max(
    0,
    Number((totalSales - systemDeduction - totalWithdrawn).toFixed(2))
  );

  const account = user?.settlementAccount || {};
  const settlementAccount = {
    bankName: account.bankName || null,
    bankCode: account.bankCode || null,
    accountNumber: account.accountNumber || null,
    accountName: account.accountName || null,
    isVerified: Boolean(account.isVerified && account.accountNumber),
    updatedAt: account.updatedAt || null,
  };

  return {
    totalSales,
    grossSales: totalSales,
    collectedRevenue,
    systemDeduction,
    systemDeductionRate: feeRate,
    subscriptionTier: tier,
    totalWithdrawn,
    withdrawableBalance,
    availableBalance: withdrawableBalance,
    totalTransactions: transactions.length,
    settlementAccount,
    withdrawalHistory: withdrawals.map((w) => ({
      id: String(w._id),
      reference: w.transactionReference || w.reference,
      transactionReference: w.transactionReference || w.reference,
      bankName: w.bankName,
      bankCode: w.bankCode || "",
      accountNumber: w.accountNumber,
      accountName: w.accountName,
      amount: Number(w.amount || 0),
      fee: Number(w.fee || 0),
      netAmount: Number(w.netAmount ?? w.amount ?? 0),
      status: w.status,
      failureReason: w.failureReason || null,
      dateTime: w.createdAt,
      createdAt: w.createdAt,
    })),
    transactions: transactions.map((tx) => ({
      id: String(tx._id),
      transactionRef: tx.transactionRef || tx.reference,
      studentName: tx.student?.fullName || "",
      matric: tx.matricNumber || tx.student?.matricNumber || "",
      courseCode: tx.courseCode || tx.manual?.courseCode || "",
      courseTitle: tx.manual?.courseTitle || "",
      amount: Number(tx.amount || 0),
      date: tx.paymentDate || tx.createdAt,
      keycode: tx.keycode || "",
    })),
  };
};

/**
 * GET /api/settlement/banks
 * Returns Nigerian banks dynamically from Paystack API (12-hour in-memory cache).
 */
const getBanks = async (req, res) => {
  try {
    const banks = await getPaystackBanksList();
    return res.status(200).json({
      success: true,
      banks: banks.map(({ name, code }) => ({ name, code })),
    });
  } catch (error) {
    console.error("Error fetching Nigerian banks from Paystack API:", error);
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message || "Unable to load Nigerian banks from API.",
    });
  }
};

/**
 * GET /api/settlement/lookup-account?accountNumber=...&bankCode=...
 * Instant read-only Paystack NIBSS account name lookup & profile name check.
 */
const lookupSettlementAccount = async (req, res) => {
  try {
    const accountNumber = normalizeAccountNumber(
      req.query.accountNumber || req.query.account_number
    );
    const bankCode = String(req.query.bankCode || req.query.bank_code || "").trim();

    if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
      return res.status(400).json({
        success: false,
        message: "A valid 10-digit accountNumber and bankCode are required.",
      });
    }

    const resolved = await resolveBankAccountViaPaystack({
      accountNumber,
      bankCode,
    });
    const nameCheck = verifyNameMatchesProfile(
      req.user.fullName,
      resolved.accountName
    );

    return res.status(200).json({
      success: true,
      accountName: resolved.accountName,
      accountNumber: resolved.accountNumber,
      nameMatchesProfile: nameCheck.isMatch,
    });
  } catch (error) {
    console.error("Paystack lookupSettlementAccount error:", error);
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message || "Unable to look up account name.",
    });
  }
};

/**
 * POST /api/settlement/resolve-account
 * Re-verifies account via Paystack GET /bank/resolve, enforces name match,
 * and saves verified settlementAccount onto the Course Rep's User document.
 */
const resolveSettlementAccount = async (req, res) => {
  try {
    const bankCode = String(req.body.bankCode || req.body.bank_code || "").trim();
    const accountNumber = normalizeAccountNumber(
      req.body.accountNumber || req.body.account_number
    );
    const requestedBankName = String(
      req.body.bankName || req.body.bank_name || ""
    ).trim();

    if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
      return res.status(400).json({
        success: false,
        message: "A valid bank code and 10-digit NUBAN account number are required.",
      });
    }

    const banks = await getPaystackBanksList();
    const matchedBank = banks.find(
      (b) =>
        b.code === bankCode ||
        (requestedBankName &&
          b.name.toLowerCase() === requestedBankName.toLowerCase())
    );
    const resolvedBankName = requestedBankName || matchedBank?.name || "Nigerian Bank";

    const resolved = await resolveBankAccountViaPaystack({
      accountNumber,
      bankCode,
    });

    const repUser = await User.findById(req.user._id);
    if (!repUser) {
      return res.status(404).json({
        success: false,
        message: "Representative account not found.",
      });
    }

    const nameCheck = verifyNameMatchesProfile(
      repUser.fullName,
      resolved.accountName
    );
    if (!nameCheck.isMatch) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_NAME_MISMATCH",
        message: `Account name "${resolved.accountName}" does not match your registered profile name "${repUser.fullName}". At least two matching name words are required to prevent third-party diversion.`,
        accountName: resolved.accountName,
        nameMatchesProfile: false,
      });
    }

    repUser.settlementAccount = {
      bankName: resolvedBankName,
      bankCode,
      accountNumber: resolved.accountNumber,
      accountName: resolved.accountName,
      isVerified: true,
      updatedAt: new Date(),
    };
    await repUser.save();

    try {
      await invalidateRepPortal(req.user._id);
    } catch (cacheErr) {
      console.error("Cache invalidation failed after settlement verification:", cacheErr.message);
    }

    return res.status(200).json({
      success: true,
      message: "Settlement bank account verified and saved successfully.",
      settlementAccount: repUser.settlementAccount,
    });
  } catch (error) {
    console.error("resolveSettlementAccount error:", error);
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message || "Unable to verify bank account.",
    });
  }
};

/**
 * GET /api/settlement/summary
 */
const getSettlementSummary = async (req, res) => {
  try {
    const summary = await buildSummaryData(req.user._id);
    return res.status(200).json({
      success: true,
      ...summary,
    });
  } catch (error) {
    console.error("getSettlementSummary error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load settlement summary.",
    });
  }
};

/**
 * POST /api/settlement/withdraw
 * Atomically verifies account status + password/PIN, locks concurrent payouts,
 * reserves balance, and executes Squad /payout/transfer.
 */
const withdrawFunds = async (req, res) => {
  const repId = req.user._id;
  let withdrawalLockToken = null;

  try {
    const requestedAmount = Number(req.body.amount);
    const credential = String(req.body.password ?? req.body.pin ?? "").trim();

    if (!Number.isFinite(requestedAmount) || requestedAmount < 1000) {
      return res.status(400).json({
        success: false,
        message: "Minimum withdrawal amount is ₦1,000.",
      });
    }

    if (!credential) {
      return res.status(400).json({
        success: false,
        message: "Your account PIN / password is required to authorize withdrawal.",
      });
    }

    const repWithSecret = await User.findById(repId).select(
      "pin password fullName settlementAccount withdrawalLockToken withdrawalLockExpiresAt"
    );
    if (!repWithSecret) {
      return res.status(404).json({
        success: false,
        message: "Representative account not found.",
      });
    }

    const storedHash = repWithSecret.pin || repWithSecret.password;
    const isPasswordValid = storedHash
      ? await bcrypt.compare(credential, storedHash)
      : false;
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Incorrect account PIN / password.",
      });
    }

    const account = repWithSecret.settlementAccount || {};
    if (
      !account.isVerified ||
      !/^\d{10}$/.test(String(account.accountNumber || "")) ||
      !account.bankCode ||
      !account.accountName
    ) {
      return res.status(400).json({
        success: false,
        code: "SETTLEMENT_ACCOUNT_REQUIRED",
        message: "Verify your bank settlement account before withdrawing funds.",
      });
    }

    withdrawalLockToken = crypto.randomBytes(16).toString("hex");
    const now = new Date();
    const lockedUser = await User.findOneAndUpdate(
      {
        _id: repId,
        $or: [
          { withdrawalLockExpiresAt: { $exists: false } },
          { withdrawalLockExpiresAt: null },
          { withdrawalLockExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          withdrawalLockToken,
          withdrawalLockExpiresAt: new Date(now.getTime() + 30000),
        },
      },
      { new: true }
    );

    if (!lockedUser) {
      return res.status(409).json({
        success: false,
        message: "Another withdrawal is already in progress. Please try again shortly.",
      });
    }

    let withdrawal;
    const transactionReference = `DMDAS-WD-${Date.now()}-${crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    try {
      const summary = await buildSummaryData(repId);
      if (requestedAmount > summary.withdrawableBalance) {
        return res.status(400).json({
          success: false,
          message: `Insufficient withdrawable balance (available: ₦${summary.withdrawableBalance.toLocaleString()}).`,
        });
      }

      const fee = 0;
      const netAmount = Number((requestedAmount - fee).toFixed(2));

      withdrawal = await Withdrawal.create({
        rep: repId,
        representative: repId,
        reference: transactionReference,
        transactionReference,
        amount: requestedAmount,
        fee,
        netAmount,
        bankName: account.bankName,
        bankCode: account.bankCode,
        accountNumber: account.accountNumber,
        accountName: account.accountName,
        status: "pending",
      });
    } finally {
      await User.updateOne(
        { _id: repId, withdrawalLockToken },
        {
          $unset: {
            withdrawalLockToken: 1,
            withdrawalLockExpiresAt: 1,
          },
        }
      ).catch((lockErr) => {
        console.error("Failed to release withdrawal lock:", lockErr.message);
      });
      withdrawalLockToken = null;
    }

    try {
      const squadBankCode = await resolveSquadTransferBankCode(
        account.bankCode,
        account.bankName
      );

      const transferPayload = {
        remark: `DMDAS Rep Payout - ${repWithSecret.fullName}`,
        bank_code: squadBankCode,
        account_number: account.accountNumber,
        account_name: account.accountName,
        amount: Math.round(requestedAmount * 100),
        currency_id: "NGN",
        transaction_reference: transactionReference,
      };

      const squadTransfer = await squadRequest("/payout/transfer", {
        method: "POST",
        body: transferPayload,
      });

      const transferData = squadTransfer.data || {};
      const rawStatus = String(
        transferData.status ||
        transferData.transaction_status ||
        transferData.response_description ||
        ""
      ).toLowerCase();

      const resolvedStatus = [
        "failed",
        "reversed",
        "declined",
        "rejected",
      ].includes(rawStatus)
        ? "failed"
        : ["pending", "processing", "queued"].includes(rawStatus)
          ? "processing"
          : "success";

      const updatedWithdrawal = await Withdrawal.findByIdAndUpdate(
        withdrawal._id,
        {
          $set: {
            status: resolvedStatus,
            gatewayResponse: squadTransfer,
            ...(resolvedStatus === "failed"
              ? {
                failureReason:
                  squadTransfer.message ||
                  transferData.response_description ||
                  "Squad payout transfer failed.",
              }
              : {}),
          },
        },
        { new: true }
      );

      await invalidateRepPortal(repId).catch(() => { });

      if (resolvedStatus === "failed") {
        return res.status(502).json({
          success: false,
          message:
            updatedWithdrawal.failureReason ||
            "Squad could not complete the payout. Your balance has been restored.",
          withdrawal: updatedWithdrawal,
        });
      }

      return res.status(resolvedStatus === "processing" ? 202 : 201).json({
        success: true,
        message:
          resolvedStatus === "processing"
            ? "Withdrawal submitted and is currently processing via Squad."
            : "Withdrawal transferred successfully via Squad!",
        id: String(updatedWithdrawal._id),
        reference: transactionReference,
        transactionReference,
        bankName: updatedWithdrawal.bankName,
        accountNumber: updatedWithdrawal.accountNumber,
        accountName: updatedWithdrawal.accountName,
        amount: updatedWithdrawal.amount,
        fee: updatedWithdrawal.fee,
        netAmount: updatedWithdrawal.netAmount,
        status: updatedWithdrawal.status,
        dateTime: updatedWithdrawal.createdAt,
        withdrawal: updatedWithdrawal,
      });
    } catch (transferError) {
      await Withdrawal.findByIdAndUpdate(withdrawal._id, {
        $set: {
          status: "failed",
          gatewayResponse: transferError.gatewayPayload || null,
          failureReason: transferError.message || "Squad payout transfer failed.",
        },
      });
      await invalidateRepPortal(repId).catch(() => { });

      return res.status(transferError.statusCode || 502).json({
        success: false,
        message:
          transferError.message ||
          "Squad transfer failed. Your available balance has been restored immediately.",
      });
    }
  } catch (error) {
    console.error("Squad withdrawFunds error:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Unable to process withdrawal right now.",
    });
  } finally {
    if (withdrawalLockToken) {
      await User.updateOne(
        { _id: repId, withdrawalLockToken },
        {
          $unset: {
            withdrawalLockToken: 1,
            withdrawalLockExpiresAt: 1,
          },
        }
      ).catch(() => { });
    }
  }
};

module.exports = {
  getBanks,
  lookupSettlementAccount,
  resolveSettlementAccount,
  getSettlementSummary,
  withdrawFunds,
};
