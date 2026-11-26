const User = require("../models/user.model");
const { squadRequest } = require("../services/squadApi.service");
const { invalidateRepPortal } = require("../util/redis");
const { getRepTier } = require("../util/tier");

const banks = [
  { name: "Sterling Bank", code: "000001" },
  { name: "Keystone Bank", code: "000002" },
  { name: "FCMB", code: "000003" },
  { name: "United Bank for Africa", code: "000004" },
  { name: "JAIZ Bank", code: "000006" },
  { name: "Fidelity Bank", code: "000007" },
  { name: "Polaris Bank", code: "000008" },
  { name: "Citibank", code: "000009" },
  { name: "Ecobank", code: "000010" },
  { name: "Unity Bank", code: "000011" },
  { name: "Stanbic IBTC Bank", code: "000012" },
  { name: "GTBank", code: "000013" },
  { name: "Access Bank", code: "000014" },
  { name: "Zenith Bank", code: "000015" },
  { name: "First Bank of Nigeria", code: "000016" },
  { name: "OPay", code: "100004" },
  { name: "PalmPay", code: "100033" },
];

const normalizeAccountNumber = (accountNumber) =>
  String(accountNumber || "").replace(/\D/g, "");

const findBank = (bankCode, bankName) => {
  const normalizedCode = String(bankCode || "").trim();
  const normalizedName = String(bankName || "").trim().toLowerCase();

  return banks.find(
    (bank) =>
      (normalizedCode && bank.code === normalizedCode) ||
      (normalizedName && bank.name.toLowerCase() === normalizedName),
  );
};

const lookupBankAccount = ({ accountNumber, bankCode }) =>
  squadRequest("/payout/account/lookup", {
    method: "POST",
    body: { account_number: accountNumber, bank_code: bankCode },
  }).then((response) => {
    const account = response.data || {};
    if (!account.account_name) {
      const error = new Error("Squad could not validate the bank account.");
      error.statusCode = 422;
      throw error;
    }

    return account;
  });

const getBankDetails = (req, res) =>
  Promise.resolve(
    res.json({
      banks,
      bankCodes: banks.map((bank) => bank.code),
    }),
  );

const resolveAccountDetail = (req, res) => {
  const { accountNumber, bankName, bankCode } = req.body;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

  if (!/^\d{10}$/.test(normalizedAccountNumber) || (!bankName && !bankCode)) {
    return res.status(400).json({
      message: "A valid 10-digit account number and bank are required.",
    });
  }

  const bank = findBank(bankCode, bankName);
  if (!bank) {
    return res.status(404).json({ message: "The selected bank is not supported." });
  }

  return lookupBankAccount({
    accountNumber: normalizedAccountNumber,
    bankCode: bank.code,
  })
    .then((account) =>
      res.status(200).json({
        accountName: account.account_name,
        accountNumber: account.account_number || normalizedAccountNumber,
        bankName: bank.name,
        bankCode: bank.code,
      }),
    )
    .catch((error) => {
      console.error("Error resolving account details with Squad:", error);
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

  const bank = findBank(bankCode, bankName);
  if (!bank) {
    return res.status(404).json({ message: "The selected bank is not supported." });
  }

  return User.findById(req.user._id)
    .then((user) => {
      if (!user) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }

      return lookupBankAccount({
        accountNumber: normalizedAccountNumber,
        bankCode: bank.code,
      }).then((resolvedAccount) => {
        user.settlementAccount = {
          accountNumber: resolvedAccount.account_number || normalizedAccountNumber,
          accountName: resolvedAccount.account_name,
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
