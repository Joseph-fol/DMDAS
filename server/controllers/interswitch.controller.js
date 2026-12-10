const crypto = require("crypto");
const mongoose = require("mongoose");
const Transaction = require("../models/transaction.model");
const Manual = require("../models/manual.model");
const {
  getJson,
  setJson,
  invalidateManualCatalog,
  invalidateTransactionHistory,
  getTransactionHistoryVersion,
  invalidatePurchasedManuals,
  invalidateRepPortal,
} = require("../util/redis");
const { sendManualPurchaseConsentEmail } = require("../services/consentEmail.service");
const { sendPaymentConfirmationEmail } = require("../services/paymentConfirmationEmail.service");
const { notifyRepOfPayment } = require("../services/notification.service");
const { verifyWebCheckoutTransaction } = require("../services/interswitchApi.service");
const { generateKeycode } = require("../utils/keycode");

const successfulStatuses = ["SUCCESS", "PAID"];

const generateTransactionRef = () =>
  `DMDAS-${Date.now().toString(36)}${crypto.randomBytes(8).toString("hex")}`.toUpperCase();

const createHttpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getCheckoutConfig = () => {
  const merchantCode = String(process.env.INTERSWITCH_MERCHANT_CODE || "").trim();
  const payItemId = String(process.env.INTERSWITCH_PAY_ITEM_ID || "").trim();
  const redirectUrl = String(
    process.env.INTERSWITCH_REDIRECT_URL ||
    (process.env.FRONTEND_URL
      ? `${process.env.FRONTEND_URL.replace(/\/+$/, "")}/purchase-manual/checkout-success`
      : ""),
  ).trim();

  if (!merchantCode || !payItemId) {
    throw createHttpError("Interswitch checkout credentials are not configured.", 500);
  }

  if (!redirectUrl) {
    throw createHttpError("Interswitch redirect URL is not configured.", 500);
  }

  return { merchantCode, payItemId, redirectUrl };
};

const buildCheckoutPayload = ({ merchantCode, payItemId, txnRef, amountInKobo, redirectUrl }) => ({
  merchant_code: merchantCode,
  pay_item_id: payItemId,
  txn_ref: txnRef,
  amount: amountInKobo,
  currency: 566,
  site_redirect_url: redirectUrl,
});

const invalidatePaymentCaches = (transaction) => {
  const invalidate = (name, operation) =>
    Promise.resolve()
      .then(operation)
      .catch((error) => {
        console.error(`Unable to invalidate ${name} cache after payment:`, error);
      });

  return Promise.all([
    invalidate("student transaction history", () =>
      invalidateTransactionHistory(transaction.studentId || transaction.student),
    ),
    invalidate("student purchased manuals", () =>
      invalidatePurchasedManuals(transaction.studentId || transaction.student),
    ),
    invalidate("manual catalog", invalidateManualCatalog),
    transaction.repId
      ? invalidate("representative portal", () => invalidateRepPortal(transaction.repId))
      : Promise.resolve(),
  ]);
};

const populateFulfilledTransaction = (transactionRef) =>
  Transaction.findOne({ transactionRef })
    .populate("student", "fullName email")
    .populate({
      path: "manual",
      select: "courseTitle courseCode addedBy",
      populate: { path: "addedBy", select: "fullName" },
    });

const sendFulfillmentEmail = (transaction) => {
  const manual = transaction.manual;
  if (!manual || !transaction.student?.email) {
    return Promise.reject(
      new Error("Cannot send payment confirmation: student or manual details are missing."),
    );
  }

  const paymentDate = transaction.paymentDate || transaction.date || new Date();
  return sendPaymentConfirmationEmail({
    email: transaction.student.email,
    fullName: transaction.student.fullName,
    courseCode: transaction.courseCode,
    courseTitle: manual.courseTitle,
    repName: manual.addedBy?.fullName || "Course Representative",
    keycode: transaction.keycode,
    amount: transaction.amount,
    paymentDate,
  });
};

const completeSuccessfulPayment = ({
  transactionRef,
  paidAmountKobo,
  gatewayResponse,
  channel,
  paymentDate,
}) =>
  Transaction.findOne({ transactionRef }).then((pendingTransaction) => {
    if (!pendingTransaction) {
      throw createHttpError("Transaction not found.", 404);
    }

    if (Number(paidAmountKobo) !== Math.round(Number(pendingTransaction.amount) * 100)) {
      throw createHttpError("Payment amount does not match the transaction.", 400);
    }

    return Transaction.findOneAndUpdate(
      { transactionRef, status: { $ne: "SUCCESS" } },
      {
        $set: {
          status: "SUCCESS",
          paymentStatus: "paid",
          gatewayResponse,
          keycode: pendingTransaction.keycode || generateKeycode(),
          claimToken:
            pendingTransaction.claimToken || crypto.randomBytes(16).toString("hex"),
          dispatchStatus: "UNCLAIMED",
          collectionStatus: pendingTransaction.collectionStatus || "uncollected",
          isRedeemed: false,
          isPhysicalCollected: false,
          channel: channel || "Interswitch",
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        },
      },
      { new: true, runValidators: true },
    ).then((updatedTransaction) => {
      if (updatedTransaction) {
        return notifyRepOfPayment(updatedTransaction).then(() => ({
          transaction: updatedTransaction,
          fulfilledNow: true,
        }));
      }

      return Transaction.findOne({ transactionRef }).then((existingTransaction) => {
        if (!existingTransaction || existingTransaction.status !== "SUCCESS") {
          throw createHttpError("Unable to finalize this payment.", 409);
        }

        if (!existingTransaction.keycode || existingTransaction.paymentStatus !== "paid") {
          existingTransaction.keycode =
            existingTransaction.keycode || generateKeycode();
          existingTransaction.paymentStatus = "paid";
          existingTransaction.collectionStatus =
            existingTransaction.collectionStatus ||
            (existingTransaction.isPhysicalCollected ? "collected" : "uncollected");
          return existingTransaction
            .save()
            .then((saved) => ({ transaction: saved, fulfilledNow: false }));
        }

        return { transaction: existingTransaction, fulfilledNow: false };
      });
    });
  });

const markTransactionFailed = (transactionRef, gatewayResponse) =>
  Transaction.findOneAndUpdate(
    { transactionRef, status: { $in: ["PENDING", "FAILED"] } },
    { $set: { status: "FAILED", gatewayResponse } },
    { new: true, runValidators: true },
  );

const formatPaymentResponse = (transaction) => {
  const manual = transaction.manual;
  const paymentDate = transaction.paymentDate || transaction.date || new Date();

  return {
    status: "Verified",
    message: "Payment successfully processed!",
    transaction: {
      transactionRef: transaction.transactionRef,
      channel: transaction.channel,
      keycode: transaction.keycode,
      dateOfPayment: paymentDate.toISOString().slice(0, 10),
      timeOfPayment: paymentDate.toISOString().slice(11, 19),
      pickupStatus: transaction.dispatchStatus,
      amountPaid: transaction.amount,
      courseCode: transaction.courseCode,
      courseTitle: manual?.courseTitle,
      repName: manual?.addedBy?.fullName || "Course Representative",
    },
  };
};

const fulfillTransaction = ({ transactionRef, transaction, fulfilledNow }) => {
  const completion = fulfilledNow
    ? invalidatePaymentCaches(transaction)
      .then(() => populateFulfilledTransaction(transactionRef))
      .then((populatedTransaction) => {
        if (!populatedTransaction) {
          throw createHttpError("Transaction details are unavailable.", 500);
        }

        return sendFulfillmentEmail(populatedTransaction)
          .then(() => populatedTransaction)
          .catch((error) => {
            console.error("Failed to send payment confirmation email:", error.message);
            return populatedTransaction;
          });
      })
    : populateFulfilledTransaction(transactionRef);

  return completion.then((fulfilledTransaction) => {
    if (!fulfilledTransaction) {
      throw createHttpError("Transaction details are unavailable.", 500);
    }

    return fulfilledTransaction;
  });
};

const verifyWithGatewayAndFulfill = (transaction) => {
  const transactionRef = transaction.transactionRef;
  const amountInKobo = Math.round(Number(transaction.amount) * 100);

  return verifyWebCheckoutTransaction({ transactionRef, amountInKobo })
    .then((gatewayResponse) =>
      completeSuccessfulPayment({
        transactionRef,
        paidAmountKobo: gatewayResponse.Amount,
        gatewayResponse,
        channel:
          gatewayResponse.Channel ||
          gatewayResponse.PaymentMethod ||
          "Interswitch",
        paymentDate: gatewayResponse.TransactionDate || new Date(),
      }),
    )
    .catch((error) => {
      if (error.isPending) {
        return {
          pending: true,
          message: error.message || "Interswitch is still processing this payment.",
        };
      }

      if (error.gatewayResponse) {
        return markTransactionFailed(transactionRef, error.gatewayResponse).then(() => {
          throw error;
        });
      }

      throw error;
    });
};

const initializeTransaction = (req, res) => {
  const { email, fullName, matricNumber } = req.user;
  const { manualId } = req.body;
  const normalizedMatricNumber = String(matricNumber || "").trim().toUpperCase();

  if (!manualId) {
    return res.status(400).json({ message: "ManualId is required." });
  }

  if (!mongoose.isValidObjectId(manualId)) {
    return res.status(400).json({ message: "Invalid manualId." });
  }

  if (!email || !normalizedMatricNumber) {
    return res.status(400).json({ message: "Buyer payment details are incomplete." });
  }

  return Manual.findById(manualId)
    .then((manual) => {
      if (!manual) {
        throw createHttpError("Manual not found.", 404);
      }
      if (String(manual.addedBy?._id || manual.addedBy) === String(req.user._id)) {
        throw createHttpError(
          "You cannot purchase a manual that you listed yourself.",
          400,
        );
      }
      if (manual.isPaused === true || manual.status === "paused" || manual.isAvailable === false) {
        throw createHttpError(
          "This manual is currently paused or unavailable for purchase.",
          400,
        );
      }

      const priceInNaira = Number(manual.price);
      const amountInKobo = Math.round(priceInNaira * 100);
      const courseCode = String(manual.courseCode || "").trim().toUpperCase();
      if (
        !Number.isFinite(priceInNaira) ||
        priceInNaira <= 0 ||
        !Number.isSafeInteger(amountInKobo)
      ) {
        throw createHttpError("Manual has an invalid price.", 400);
      }
      if (!courseCode) {
        throw createHttpError("Manual has no valid course code.", 400);
      }

      const checkoutConfig = getCheckoutConfig();

      return Transaction.findOne({
        student: req.user._id,
        manual: manual._id,
        status: "PENDING",
      })
        .then((pendingTransaction) => {
          if (pendingTransaction) {
            const pendingRef =
              pendingTransaction.transactionRef || pendingTransaction.reference;
            const pendingAmountKobo = Math.round(
              Number(pendingTransaction.amount) * 100,
            );
            const checkoutPayload = buildCheckoutPayload({
              merchantCode: checkoutConfig.merchantCode,
              payItemId: checkoutConfig.payItemId,
              txnRef: pendingRef,
              amountInKobo: pendingAmountKobo,
              redirectUrl: checkoutConfig.redirectUrl,
            });

            return res.status(200).json({
              success: true,
              ...checkoutPayload,
              data: checkoutPayload,
            });
          }

          return Transaction.findOne({
            student: req.user._id,
            manual: manual._id,
            status: { $in: successfulStatuses },
          });
        })
        .then((existingPurchase) => {
          if (res.headersSent) return null;
          if (existingPurchase) {
            throw createHttpError(
              "You have already paid for this manual. Open your purchased manuals to view the pickup details.",
              409,
            );
          }

          const txnRef = generateTransactionRef();
          const checkoutPayload = buildCheckoutPayload({
            merchantCode: checkoutConfig.merchantCode,
            payItemId: checkoutConfig.payItemId,
            txnRef,
            amountInKobo,
            redirectUrl: checkoutConfig.redirectUrl,
          });

          const transactionFields = {
            studentId: req.user._id,
            student: req.user._id,
            matricNumber: normalizedMatricNumber,
            manualId: manual._id,
            manual: manual._id,
            repId: manual.addedBy || null,
            courseCode,
            amount: priceInNaira,
            transactionRef: txnRef,
            reference: txnRef,
            status: "PENDING",
            dispatchStatus: "UNCLAIMED",
            gatewayResponse: { checkoutConfig: checkoutPayload },
          };

          return Transaction.findOneAndUpdate(
            {
              student: req.user._id,
              manual: manual._id,
              status: "PENDING",
            },
            { $set: transactionFields },
            { new: true, runValidators: true, upsert: true, setDefaultsOnInsert: true },
          ).then(() => {
            sendManualPurchaseConsentEmail(
              email,
              fullName,
              courseCode,
              manual.courseTitle,
              priceInNaira,
            )
              .then(() => console.log(`Manual purchase consent email sent to ${email}`))
              .catch((error) =>
                console.error("Failed to send manual purchase consent email:", error.message),
              );

            return res.status(200).json({
              success: true,
              ...checkoutPayload,
              data: checkoutPayload,
            });
          });
        });
    })
    .catch((error) => {
      console.error("Interswitch transaction initialization failed:", error);
      return res.status(error.statusCode || (error.code === 11000 ? 409 : 502)).json({
        message:
          error.code === 11000
            ? "A payment is already pending for this manual. Complete it or contact support."
            : error.message || "Payment initialization failed.",
      });
    });
};

const verifyPayment = (req, res) => {
  const transactionRef =
    req.params.transactionRef ||
    req.query.txnref ||
    req.query.txn_ref ||
    req.query.transactionRef ||
    req.query.transaction_ref ||
    req.query.reference;

  if (!transactionRef) {
    return res.status(400).json({ message: "Missing transaction reference." });
  }

  return Transaction.findOne({ transactionRef })
    .then((transaction) => {
      if (!transaction) {
        throw createHttpError("Transaction not found.", 404);
      }
      if (String(transaction.studentId) !== String(req.user._id)) {
        throw createHttpError("Transaction not found.", 404);
      }
      if (transaction.status === "SUCCESS") {
        return {
          transaction,
          fulfilledNow: false,
        };
      }

      return verifyWithGatewayAndFulfill(transaction);
    })
    .then((verification) => {
      if (verification.pending) {
        return res.status(202).json({
          success: true,
          status: "Pending",
          message: verification.message,
          transactionRef,
        });
      }

      return fulfillTransaction({
        transactionRef,
        transaction: verification.transaction,
        fulfilledNow: verification.fulfilledNow,
      }).then((fulfilledTransaction) =>
        res.status(200).json({
          success: true,
          ...formatPaymentResponse(fulfilledTransaction),
        }),
      );
    })
    .catch((error) => {
      console.error("Interswitch transaction verification failed:", error);
      return res.status(error.statusCode || (error.code === 11000 ? 409 : 502)).json({
        message: error.message || "Unable to verify transaction.",
      });
    });
};

const verifyWebhookSignature = (req) => {
  const webhookSecret = String(process.env.INTERSWITCH_WEBHOOK_SECRET || "").trim();
  if (!webhookSecret) return true;

  const signature = String(
    req.get("x-interswitch-signature") || req.get("X-Interswitch-Signature") || "",
  ).trim();
  if (!signature || !req.body || typeof req.body !== "object") {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha512", webhookSecret)
    .update(JSON.stringify(req.body))
    .digest("hex");

  const providedLower = signature.toLowerCase();
  const providedBuffer = Buffer.from(providedLower, "utf8");
  const expectedBuffer = Buffer.from(expectedHex.toLowerCase(), "utf8");

  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  );
};

const handleInterswitchWebhook = (req, res) => {
  if (!verifyWebhookSignature(req)) {
    return res.sendStatus(401);
  }

  const event = req.body || {};
  const payloadData = event.data || event.Body || event.body || event;
  const transactionRef = String(
    payloadData.merchantReference ||
    payloadData.transactionReference ||
    payloadData.txnRef ||
    payloadData.txn_ref ||
    payloadData.transaction_ref ||
    event.merchantReference ||
    event.transactionReference ||
    event.txnRef ||
    event.txn_ref ||
    "",
  ).trim();

  if (!transactionRef) {
    return res.status(400).json({ message: "Webhook transaction reference is missing." });
  }

  return Transaction.findOne({ transactionRef })
    .then((transaction) => {
      if (!transaction) {
        throw createHttpError("Transaction not found.", 404);
      }

      if (transaction.status === "SUCCESS") {
        return res.sendStatus(200);
      }

      return verifyWithGatewayAndFulfill(transaction).then((verification) => {
        if (verification.pending) {
          return res.sendStatus(200);
        }

        return fulfillTransaction({
          transactionRef,
          transaction: verification.transaction,
          fulfilledNow: verification.fulfilledNow,
        }).then(() => res.sendStatus(200));
      });
    })
    .catch((error) => {
      if (error.statusCode === 400 && error.gatewayResponse) {
        return res.sendStatus(200);
      }
      console.error("Interswitch webhook processing failed:", error);
      return res.status(error.statusCode || 500).json({
        message: error.message || "Unable to process Interswitch webhook.",
      });
    });
};

const getTransactionHistory = (req, res) => {
  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Number.isInteger(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), 50)
    : 10;
  const requestedStatus = String(req.query.status || "").toUpperCase();
  const status = ["SUCCESS", "FAILED", "PAID"].includes(requestedStatus)
    ? requestedStatus
    : null;

  return getTransactionHistoryVersion(req.user._id)
    .then((version) => {
      const cacheKey = `transactions:history:${req.user._id}:${version}:${page}:${limit}:${status || "ALL"}`;
      return getJson(cacheKey).then((cachedResponse) => {
        if (cachedResponse) {
          return res.status(200).json(cachedResponse);
        }

        const query = {
          student: req.user._id,
          status:
            status === "SUCCESS" || status === "PAID"
              ? { $in: ["SUCCESS", "PAID"] }
              : status || { $in: ["SUCCESS", "PAID", "FAILED"] },
        };
        return Promise.all([
          Transaction.countDocuments(query),
          Transaction.find(query)
            .sort({ paymentDate: -1, date: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate({
              path: "manual",
              select: "courseTitle addedBy",
              populate: { path: "addedBy", select: "fullName" },
            }),
        ]).then(([total, transactions]) => {
          const responsePayload = {
            transactions: transactions.map((transaction) => {
              const paymentDate = transaction.paymentDate || transaction.date;
              return {
                transactionRef: transaction.transactionRef || transaction.reference,
                channel: transaction.channel,
                keycode: transaction.keycode,
                dateOfPayment: paymentDate.toISOString().slice(0, 10),
                timeOfPayment: paymentDate.toISOString().slice(11, 19),
                pickupStatus: transaction.dispatchStatus,
                amountPaid: transaction.amount,
                courseCode: transaction.courseCode,
                courseTitle: transaction.manual?.courseTitle,
                repName: transaction.manual?.addedBy?.fullName,
              };
            }),
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.ceil(total / limit),
            },
          };

          return setJson(cacheKey, responsePayload).then(() =>
            res.status(200).json(responsePayload),
          );
        });
      });
    })
    .catch((error) => {
      console.error("Error fetching transaction history:", error);
      return res.status(500).json({ message: "Unable to fetch transaction history." });
    });
};

const formatPurchaseDate = (date) => {
  if (!date) return null;
  const purchaseDate = new Date(date);
  if (Number.isNaN(purchaseDate.getTime())) return null;
  return `${purchaseDate.toISOString().slice(0, 10)} · ${purchaseDate.toISOString().slice(11, 16)}`;
};

const getPurchasedManuals = (req, res) => {
  const cacheKey = `purchased:manual:${req.user._id}`;
  return getJson(cacheKey)
    .then((cachedResponse) => {
      if (cachedResponse) {
        return res.status(200).json(cachedResponse);
      }

      return Transaction.find({
        student: req.user._id,
        status: { $in: successfulStatuses },
      })
        .sort({ paymentDate: -1, createdAt: -1 })
        .populate({
          path: "manual",
          select: "courseCode courseTitle price addedBy",
          populate: {
            path: "addedBy",
            select: "department level",
          },
        })
        .lean()
        .then((transactions) => {
          const responsePayload = {
            manuals: transactions
              .filter((transaction) => transaction.manual)
              .map((transaction) => ({
                id: transaction._id.toString(),
                courseCode: transaction.manual.courseCode,
                courseTitle: transaction.manual.courseTitle,
                department:
                  transaction.manual.addedBy?.department || req.user.department,
                level:
                  transaction.manual.addedBy?.level || req.user.level,
                price: `₦${Number(transaction.amount).toLocaleString("en-NG")}`,
                paymentStatus: "Paid",
                pickupStatus:
                  transaction.dispatchStatus === "CLAIMED"
                    ? "Collected"
                    : "Pending Collection",
                keycode: transaction.keycode,
                createdAt: formatPurchaseDate(
                  transaction.paymentDate || transaction.createdAt,
                ),
                collectedAt: formatPurchaseDate(transaction.collectedAt),
                studentName: transaction.studentName || req.user.fullName,
                matricNumber: transaction.matricNumber || req.user.matricNumber,
                transactionRef: transaction.transactionRef || transaction.reference,
              })),
          };

          return setJson(cacheKey, responsePayload).then(() =>
            res.status(200).json(responsePayload),
          );
        });
    })
    .catch((error) => {
      console.error("Error fetching purchased manuals:", error);
      return res.status(500).json({ message: "Unable to fetch purchased manuals." });
    });
};

module.exports = {
  initializeTransaction,
  verifyPayment,
  handleInterswitchWebhook,
  getTransactionHistory,
  getPurchasedManuals,
};
