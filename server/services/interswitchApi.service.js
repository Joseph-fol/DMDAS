const crypto = require("crypto");

const DEFAULT_PASSPORT_URL =
  "https://passport-sandbox.interswitchng.com/passport/oauth/token";
const DEFAULT_CHECKOUT_BASE_URL = "https://sandbox.interswitchng.com";
const DEFAULT_PAYOUT_BASE_URL =
  "https://payouts-sandbox.interswitchng.com/api/v1/payouts";

const TOKEN_EXPIRY_BUFFER_MS = 60 * 1000;

let cachedAccessToken = null;
let tokenExpiresAt = 0;
let inFlightTokenPromise = null;

const createServiceError = (message, statusCode = 502, extra = {}) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  Object.assign(error, extra);
  return error;
};

const getPassportUrl = () =>
  (process.env.INTERSWITCH_PASSPORT_URL || DEFAULT_PASSPORT_URL).replace(
    /\/+$/,
    "",
  );

const getCheckoutBaseUrl = () =>
  (
    process.env.INTERSWITCH_CHECKOUT_BASE_URL || DEFAULT_CHECKOUT_BASE_URL
  ).replace(/\/+$/, "");

const getPayoutBaseUrl = () =>
  (process.env.INTERSWITCH_PAYOUT_BASE_URL || DEFAULT_PAYOUT_BASE_URL).replace(
    /\/+$/,
    "",
  );

const parseJsonResponse = (response) =>
  response.text().then((rawText) => {
    if (!rawText) return {};
    try {
      return JSON.parse(rawText);
    } catch {
      return { rawText };
    }
  });

const generateInterswitchReference = (prefix = "ISW") =>
  `DMDAS_${prefix}_${Date.now().toString(36)}_${crypto
    .randomBytes(6)
    .toString("hex")}`.toUpperCase();

/**
 * Fetches and caches an OAuth2 Bearer access token from Interswitch Passport.
 */
const getInterswitchAccessToken = ({ forceRefresh = false } = {}) => {
  if (
    !forceRefresh &&
    cachedAccessToken &&
    Date.now() < tokenExpiresAt
  ) {
    return Promise.resolve(cachedAccessToken);
  }

  if (!forceRefresh && inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  const clientId = String(process.env.INTERSWITCH_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.INTERSWITCH_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    return Promise.reject(
      createServiceError("Interswitch client credentials are not configured.", 500),
    );
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const passportUrl = getPassportUrl();
  const separator = passportUrl.includes("?") ? "&" : "?";
  const scope = String(process.env.INTERSWITCH_PASSPORT_SCOPE || "profile").trim();
  const tokenParams = new URLSearchParams({
    grant_type: "client_credentials",
    ...(scope ? { scope } : {}),
  });

  inFlightTokenPromise = fetch(`${passportUrl}${separator}${tokenParams.toString()}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: tokenParams.toString(),
  })
    .then((response) =>
      parseJsonResponse(response).then((payload) => {
        if (!response.ok || !payload?.access_token) {
          throw createServiceError(
            payload?.error_description ||
              payload?.message ||
              "Unable to authenticate with Interswitch Passport.",
            response.status >= 400 ? response.status : 502,
            { gatewayResponse: payload },
          );
        }

        const expiresInSeconds = Number(payload.expires_in || 3600);
        const expiresInMs = Math.max(expiresInSeconds * 1000, 1000);
        const bufferMs = Math.min(
          TOKEN_EXPIRY_BUFFER_MS,
          Math.floor(expiresInMs * 0.1),
        );

        cachedAccessToken = payload.access_token;
        tokenExpiresAt = Date.now() + expiresInMs - bufferMs;
        return cachedAccessToken;
      }),
    )
    .finally(() => {
      inFlightTokenPromise = null;
    });

  return inFlightTokenPromise;
};

/**
 * Queries Interswitch Web Checkout transaction status and validates ResponseCode === "00" and Amount.
 */
const verifyWebCheckoutTransaction = ({ transactionRef, amountInKobo }) => {
  const merchantCode = String(process.env.INTERSWITCH_MERCHANT_CODE || "").trim();
  if (!merchantCode) {
    return Promise.reject(
      createServiceError("Interswitch merchant code is not configured.", 500),
    );
  }

  if (!transactionRef || !Number.isFinite(Number(amountInKobo))) {
    return Promise.reject(
      createServiceError("Transaction reference and kobo amount are required.", 400),
    );
  }

  const query = new URLSearchParams({
    merchantcode: merchantCode,
    transactionreference: String(transactionRef),
    amount: String(Math.round(Number(amountInKobo))),
  });

  return fetch(
    `${getCheckoutBaseUrl()}/collections/api/v1/gettransaction.json?${query.toString()}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    },
  ).then((response) =>
    parseJsonResponse(response).then((payload) => {
      if (!response.ok) {
        throw createServiceError(
          payload?.ResponseDescription ||
            payload?.message ||
            "Interswitch could not verify this transaction.",
          response.status >= 400 ? response.status : 502,
          { gatewayResponse: payload },
        );
      }

      const responseCode = String(payload?.ResponseCode || "").trim();
      const returnedAmount = Number(payload?.Amount);
      const expectedAmount = Math.round(Number(amountInKobo));

      if (responseCode !== "00") {
        const isPending = ["Z0", "Z6", "09", "T0"].includes(
          responseCode.toUpperCase(),
        );
        throw createServiceError(
          payload?.ResponseDescription ||
            (isPending
              ? "Interswitch is still processing this payment."
              : "Transaction was not successful."),
          isPending ? 202 : 400,
          {
            gatewayResponse: payload,
            responseCode,
            isPending,
          },
        );
      }

      if (returnedAmount !== expectedAmount) {
        throw createServiceError(
          "Payment amount does not match the transaction.",
          400,
          {
            gatewayResponse: payload,
            responseCode,
          },
        );
      }

      return payload;
    }),
  );
};

const payoutRequest = (pathSuffix, body) =>
  getInterswitchAccessToken().then((accessToken) =>
    fetch(`${getPayoutBaseUrl()}${pathSuffix}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    }).then((response) =>
      parseJsonResponse(response).then((payload) => {
        if (!response.ok) {
          throw createServiceError(
            payload?.responseDescription ||
              payload?.message ||
              payload?.description ||
              "Interswitch payout API request failed.",
            response.status >= 400 ? response.status : 502,
            { gatewayResponse: payload },
          );
        }

        return {
          ...payload,
          httpStatus: response.status,
        };
      }),
    ),
  );

/**
 * Resolves a Nigerian bank account holder name via Interswitch Payouts customer-lookup.
 */
const lookupBankAccount = ({ accountNumber, bankCode, transactionReference }) => {
  const normalizedAccountNumber = String(accountNumber || "").replace(/\D/g, "");
  const normalizedBankCode = String(bankCode || "").trim();

  if (!/^\d{10}$/.test(normalizedAccountNumber) || !normalizedBankCode) {
    return Promise.reject(
      createServiceError(
        "A valid 10-digit account number and bank code are required.",
        400,
      ),
    );
  }

  return payoutRequest("/customer-lookup", {
    payoutChannel: "BANK_TRANSFER",
    transactionReference:
      transactionReference || generateInterswitchReference("LKP"),
    recipient: {
      recipientAccount: normalizedAccountNumber,
      recipientBank: normalizedBankCode,
      currencyCode: "NGN",
    },
  }).then((payload) => {
    const responseCode = String(
      payload?.responseCode ?? payload?.data?.responseCode ?? "",
    ).trim();
    if (
      payload?.success === false ||
      (responseCode && !["00", "000", "200"].includes(responseCode))
    ) {
      throw createServiceError(
        payload?.responseDescription ||
          payload?.message ||
          "Could not validate the bank account name.",
        422,
        { gatewayResponse: payload },
      );
    }

    const accountName = String(
      payload?.accountName ||
        payload?.recipientName ||
        payload?.customerName ||
        payload?.account_name ||
        payload?.data?.accountName ||
        payload?.data?.recipientName ||
        payload?.data?.customerName ||
        payload?.data?.account_name ||
        payload?.recipient?.accountName ||
        payload?.recipient?.recipientName ||
        "",
    ).trim();

    if (!accountName) {
      throw createServiceError(
        "Could not validate the bank account name.",
        422,
        { gatewayResponse: payload },
      );
    }

    return {
      accountName,
      accountNumber: normalizedAccountNumber,
      bankCode: normalizedBankCode,
      raw: payload,
    };
  });
};

/**
 * Executes a single-call NGN bank transfer via Interswitch Payouts API (amount in kobo).
 */
const initiateBankTransfer = ({
  transactionReference,
  amountInKobo,
  amountInNaira,
  accountNumber,
  bankCode,
  narration = "DMDAS Rep Payout",
}) => {
  const walletId = String(process.env.INTERSWITCH_WALLET_ID || "").trim();
  const walletPin = String(process.env.INTERSWITCH_WALLET_PIN || "").trim();
  if (!walletId || !walletPin) {
    return Promise.reject(
      createServiceError("Interswitch payout wallet credentials are not configured.", 500),
    );
  }

  const normalizedAccountNumber = String(accountNumber || "").replace(/\D/g, "");
  const normalizedBankCode = String(bankCode || "").trim();
  const resolvedAmountKobo =
    amountInKobo !== undefined && amountInKobo !== null
      ? Math.round(Number(amountInKobo))
      : Math.round(Number(amountInNaira) * 100);

  if (
    !transactionReference ||
    !Number.isSafeInteger(resolvedAmountKobo) ||
    resolvedAmountKobo <= 0 ||
    !/^\d{10}$/.test(normalizedAccountNumber) ||
    !normalizedBankCode
  ) {
    return Promise.reject(
      createServiceError("Invalid bank transfer parameters.", 400),
    );
  }

  return payoutRequest("", {
    transactionReference,
    singleCall: true,
    payoutChannel: "BANK_TRANSFER",
    currencyCode: "NGN",
    amount: resolvedAmountKobo,
    narration,
    walletDetails: {
      walletId,
      pin: walletPin,
    },
    recipient: {
      recipientAccount: normalizedAccountNumber,
      recipientBank: normalizedBankCode,
      currencyCode: "NGN",
    },
  });
};

module.exports = {
  getInterswitchAccessToken,
  verifyWebCheckoutTransaction,
  lookupBankAccount,
  initiateBankTransfer,
};
