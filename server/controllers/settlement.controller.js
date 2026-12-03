const crypto = require("crypto");
const bcrypt = require("bcrypt");
const User = require("../models/user.model");
const Manual = require("../models/manual.model");
const Transaction = require("../models/transaction.model");
const Withdrawal = require("../models/withdrawal.model");
const { getRepTier } = require("../util/tier");
const { invalidateRepPortal } = require("../util/redis");
const { squadRequest } = require("../services/squadApi.service");

// Official Squad / NIBSS NIP bank codes for Nigerian commercial & microfinance banks
const SQUAD_NIGERIAN_BANKS = [
  { name: "Access Bank", code: "000014" },
  { name: "Ecobank Nigeria", code: "000010" },
  { name: "FCMB", code: "000003" },
  { name: "Fidelity Bank", code: "000007" },
  { name: "First Bank of Nigeria", code: "000016" },
  { name: "GTBank (Guaranty Trust Bank)", code: "000013" },
  { name: "Kuda Microfinance Bank", code: "090267" },
  { name: "Moniepoint Microfinance Bank", code: "090405" },
  { name: "OPay Digital Services", code: "100004" },
  { name: "PalmPay", code: "100033" },
  { name: "Polaris Bank", code: "000008" },
  { name: "Providus Bank", code: "000023" },
  { name: "Stanbic IBTC Bank", code: "000012" },
  { name: "Sterling Bank", code: "000001" },
  { name: "UBA (United Bank for Africa)", code: "000004" },
  { name: "Union Bank of Nigeria", code: "000018" },
  { name: "Wema Bank", code: "000017" },
  { name: "Zenith Bank", code: "000015" },
];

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
 */
const getBanks = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      banks: SQUAD_NIGERIAN_BANKS,
    });
  } catch (error) {
    console.error("Error returning Squad Nigerian banks:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load banks list.",
    });
  }
};

/**
 * POST /api/settlement/resolve-account
 * Calls Squad NIP payout account lookup, confirms >= 2 name tokens match rep's fullName,
 * and saves verified settlementAccount on the User document.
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

    const matchedBank = SQUAD_NIGERIAN_BANKS.find(
      (b) =>
        b.code === bankCode ||
        (requestedBankName &&
          b.name.toLowerCase() === requestedBankName.toLowerCase())
    );
    const resolvedBankName = requestedBankName || matchedBank?.name || "Nigerian Bank";

    const squadResponse = await squadRequest("/payout/account/lookup", {
      method: "POST",
      body: {
        bank_code: bankCode,
        account_number: accountNumber,
      },
    });

    const lookupData = squadResponse.data || {};
    const resolvedAccountName = String(
      lookupData.account_name || lookupData.accountName || ""
    ).trim();

    if (!resolvedAccountName) {
      return res.status(422).json({
        success: false,
        message: "Squad could not resolve an account holder name for those details.",
      });
    }

    const repUser = await User.findById(req.user._id);
    if (!repUser) {
      return res.status(404).json({
        success: false,
        message: "Representative account not found.",
      });
    }

    const nameCheck = verifyNameMatchesProfile(repUser.fullName, resolvedAccountName);
    if (!nameCheck.isMatch) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_NAME_MISMATCH",
        message: `Account name "${resolvedAccountName}" does not match your registered profile name "${repUser.fullName}". At least two matching name words are required to prevent third-party diversion.`,
        resolvedAccountName,
      });
    }

    const verifiedSettlementAccount = {
      bankName: resolvedBankName,
      bankCode,
      accountNumber,
      accountName: resolvedAccountName,
      isVerified: true,
      updatedAt: new Date(),
    };

    repUser.settlementAccount = verifiedSettlementAccount;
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
    console.error("Squad resolveSettlementAccount error:", error);
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message || "Unable to verify bank account with Squad.",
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
      const transferPayload = {
        remark: `DMDAS Rep Payout - ${repWithSecret.fullName}`,
        bank_code: account.bankCode,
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

      await invalidateRepPortal(repId).catch(() => {});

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
      await invalidateRepPortal(repId).catch(() => {});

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
      ).catch(() => {});
    }
  }
};

module.exports = {
  getBanks,
  resolveSettlementAccount,
  getSettlementSummary,
  withdrawFunds,
};
