const User = require("../models/user.model");
const { lookupBankAccount } = require("../services/interswitchApi.service");
const { invalidateRepPortal } = require("../util/redis");
const { getRepTier } = require("../util/tier");

const BANKS_API_URL = process.env.NIGERIAN_BANKS_API_URL || "https://nigerianbanks.xyz";
const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

let cachedBanks = [];
let cacheExpiresAt = 0;

const normalizeAccountNumber = (accountNumber) =>
  String(accountNumber || "").replace(/\D/g, "");

const normalizeBankCode = (bank) => {
  const cbnCode = String(bank.code || bank.bankCode || "").trim();
  if (cbnCode) return cbnCode;

  return String(bank.nipCode || bank.nip_code || "").trim();
};

const fetchAllBanks = () => {
  if (cachedBanks.length > 0 && Date.now() < cacheExpiresAt) {
    return Promise.resolve(cachedBanks);
  }

  return fetch(BANKS_API_URL)
    .then((response) => {
      if (!response.ok) {
        const error = new Error("Unable to retrieve bank list from provider.");
        error.statusCode = 502;
        throw error;
      }
      return response.json();
    })
    
    .then((data) => {
      const list = Array.isArray(data) ? data : data.data || [];

      const formatted = list
        .map((item) => ({
          name: String(item.name || item.bank_name || "").trim(),
          code: normalizeBankCode(item),
          cbnCode: String(item.code || "").trim(),
          logo: item.logo || null,
        }))
        .filter((bank) => bank.name && bank.code)
        .sort((a, b) => a.name.localeCompare(b.name));

      if (formatted.length === 0) {
        const error = new Error("No banks returned from bank list API.");
        error.statusCode = 502;
        throw error;
      }

      cachedBanks = formatted;
      cacheExpiresAt = Date.now() + CACHE_TTL_MS;
      return cachedBanks;
    });
};

const findBank = (banksList, bankCode, bankName) => {
  const normalizedCode = String(bankCode || "").trim();
  const normalizedName = String(bankName || "").trim().toLowerCase();

  return banksList.find(
    (bank) =>
      (normalizedCode &&
        (bank.code === normalizedCode || bank.cbnCode === normalizedCode)) ||
      (normalizedName && bank.name.toLowerCase() === normalizedName),
  );
};

const getBankDetails = (req, res) =>
  fetchAllBanks()
    .then((banks) =>
      res.status(200).json({
        banks,
        bankCodes: banks.map((bank) => bank.code),
      }),
    )
    .catch((error) => {
      console.error("Error fetching dynamic bank list:", error);
      return res
        .status(error.statusCode || 502)
        .json({ message: error.message || "Failed to load banks." });
    });

const resolveAccountDetail = (req, res) => {
  const { accountNumber, bankName, bankCode } = req.body;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

  if (!/^\d{10}$/.test(normalizedAccountNumber) || (!bankName && !bankCode)) {
    return res.status(400).json({
      message: "A valid 10-digit account number and bank are required.",
    });
  }

  return fetchAllBanks()
    .then((banks) => {
      const bank = findBank(banks, bankCode, bankName);
      if (!bank) {
        const error = new Error("The selected bank is not supported.");
        error.statusCode = 404;
        throw error;
      }

      return lookupBankAccount({
        accountNumber: normalizedAccountNumber,
        bankCode: bank.code,
      }).then((account) =>
        res.status(200).json({
          accountName: account.accountName,
          accountNumber: account.accountNumber || normalizedAccountNumber,
          bankName: bank.name,
          bankCode: bank.code,
        }),
      );
    })
    .catch((error) => {
      console.error("Error resolving account details:", error);
      return res.status(error.statusCode || 502).json({ message: error.message });
    });
};

const saveAccountDetail = (req, res) => {
  const { accountNumber, bankName, bankCode } = req.body;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

  if (!/^\d{10}$/.test(normalizedAccountNumber) || (!bankName && !bankCode)) {
    return res.status(400).json({
      message: "A valid 10-digit account number and bank are required.",
    });
  }

  return Promise.all([User.findById(req.user._id), fetchAllBanks()])
    .then(([user, banks]) => {
      if (!user) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }

      const bank = findBank(banks, bankCode, bankName);
      if (!bank) {
        const error = new Error("The selected bank is not supported.");
        error.statusCode = 404;
        throw error;
      }

      return lookupBankAccount({
        accountNumber: normalizedAccountNumber,
        bankCode: bank.code,
      }).then((resolvedAccount) => {
        user.settlementAccount = {
          accountNumber: resolvedAccount.accountNumber || normalizedAccountNumber,
          accountName: resolvedAccount.accountName,
          bankName: bank.name,
          bankCode: bank.code,
        };
        user.subscriptionTier = getRepTier();

        return user.save().then(() =>
          invalidateRepPortal(req.user._id).then(() =>
            res.status(200).json({
              message: "Account details saved successfully.",
              accountDetails: user.settlementAccount,
            }),
          ),
        );
      });
    })
    .catch((error) => {
      console.error("Error saving account details:", error);
      return res.status(error.statusCode || 502).json({ message: error.message });
    });
};

const editBankDetails = saveAccountDetail;

const validateToken = (req, res) => {
  if (!req.body.token) {
    return res.status(400).json({ message: "Input field is required" });
  }

  return res.status(200).json({ message: "Token is valid." });
};

const deleteUserAccount = () => Promise.resolve();

module.exports = {
  getBankDetails,
  resolveAccountDetail,
  saveAccountDetail,
  editBankDetails,
  validateToken,
  deleteUserAccount,
};