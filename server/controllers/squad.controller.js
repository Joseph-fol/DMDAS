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
const { squadRequest } = require("../services/squadApi.service");
const { generateKeycode } = require("../utils/keycode");

const successfulStatuses = ["SUCCESS", "PAID"];

const generateTransactionRef = () =>
  `DMDAS${Date.now().toString(36)}${crypto.randomBytes(8).toString("hex")}`.toUpperCase();

const createHttpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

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
  metadata,
}) =>
  Transaction.findOne({ transactionRef }).then((pendingTransaction) => {
    if (!pendingTransaction) {
      throw createHttpError("Transaction not found.", 404);
    }

    if (Number(paidAmountKobo) !== Math.round(Number(pendingTransaction.amount) * 100)) {
      throw createHttpError("Payment amount does not match the transaction.", 400);
    }

    const metadataManualId = metadata?.manualId;
    if (
      metadataManualId &&
      String(metadataManualId) !== String(pendingTransaction.manualId)
    ) {
      throw createHttpError("Payment manual does not match the transaction.", 400);
    }

    const metadataStudentId = metadata?.studentId;
    if (
      metadataStudentId &&
      String(metadataStudentId) !== String(pendingTransaction.studentId)
    ) {
      throw createHttpError("Payment student does not match the transaction.", 400);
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
          channel: channel || "",
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        },
      },
      { new: true, runValidators: true },
    ).then((updatedTransaction) => {
      if (updatedTransaction) {
        return { transaction: updatedTransaction, fulfilledNow: true };
      }

      return Transaction.findOne({ transactionRef }).then((existingTransaction) => {
        if (!existingTransaction || existingTransaction.status !== "SUCCESS") {
          throw createHttpError("Unable to finalize this payment.", 409);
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
    return res.status(400).json({ message: "Student payment details are incomplete." });
  }

  return Manual.findById(manualId)
    .then((manual) => {
      if (!manual) {
        throw createHttpError("Manual not found.", 404);
      }

      const priceInNaira = Number(manual.price);
      const amountInKobo = Math.round(priceInNaira * 100);
      const courseCode = String(manual.courseCode || "").trim().toUpperCase();
      if (!Number.isFinite(priceInNaira) || priceInNaira <= 0 || !Number.isSafeInteger(amountInKobo)) {
        throw createHttpError("Manual has an invalid price.", 400);
      }
      if (!courseCode) {
        throw createHttpError("Manual has no valid course code.", 400);
      }

      return Transaction.findOne({
        student: req.user._id,
        manual: manual._id,
        status: "PENDING",
      })
        .then((pendingTransaction) => {
          if (pendingTransaction) {
            const checkoutUrl = pendingTransaction.gatewayResponse?.data?.checkout_url;
            if (checkoutUrl) {
              return res.status(200).json({
                success: true,
                data: {
                  checkout_url: checkoutUrl,
                  transaction_ref:
                    pendingTransaction.transactionRef || pendingTransaction.reference,
                },
              });
            }

            throw createHttpError(
              "A payment is already pending for this manual. Please contact support before starting another checkout.",
              409,
            );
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

          const transactionRef = generateTransactionRef();
          const metadata = {
            studentId: String(req.user._id),
            matricNumber: normalizedMatricNumber,
            courseId: courseCode,
            manualId: String(manual._id),
            repId: String(manual.addedBy),
          };
          const callbackUrl =
            process.env.SQUAD_CALLBACK_URL ||
            (process.env.FRONTEND_URL
              ? `${process.env.FRONTEND_URL.replace(/\/+$/, "")}/purchase-manual/checkout-success`
              : "");
          if (!callbackUrl || !process.env.SQUAD_WEBHOOK_URL) {
            throw createHttpError(
              "Squad callback and webhook URLs are not configured.",
              500,
            );
          }

          const payload = {
            amount: amountInKobo,
            email,
            currency: "NGN",
            initiate_type: "inline",
            transaction_ref: transactionRef,
            callback_url: callbackUrl,
            payment_channels: ["transfer", "card", "bank", "ussd"],
            pass_charge: true,
            metadata,
            // webhook_url: process.env.SQUAD_WEBHOOK_URL,
          };

          return squadRequest("/transaction/initiate", {
            method: "POST",
            body: payload,
          }).then((squadResponse) => {
            const responseData = squadResponse.data || {};
            if (!responseData.checkout_url) {
              throw createHttpError("Squad did not return a checkout URL.", 502);
            }

            const transactionFields = {
              studentId: req.user._id,
              student: req.user._id,
              matricNumber: normalizedMatricNumber,
              manualId: manual._id,
              manual: manual._id,
              repId: manual.addedBy || null,
              courseCode,
              amount: priceInNaira,
              transactionRef,
              reference: transactionRef,
              status: "PENDING",
              dispatchStatus: "UNCLAIMED",
              gatewayResponse: squadResponse,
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
                data: {
                  checkout_url: responseData.checkout_url,
                  transaction_ref: transactionRef,
                },
              });
            });
          });
        });
    })
    .catch((error) => {
      console.error("Squad transaction initialization failed:", error);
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
    req.params.transactionRef || req.query.transaction_ref || req.query.reference;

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

      return squadRequest(
        `/transaction/verify/${encodeURIComponent(transactionRef)}`,
      )
        .then((squadResponse) => {
          const paymentData = squadResponse.data || {};
          const transactionStatus = String(paymentData.transaction_status || "").toLowerCase();
          if (Number(squadResponse.status) !== 200) {
            throw createHttpError("Squad could not verify this transaction.", 502);
          }
          if (["failed", "abandoned"].includes(transactionStatus)) {
            return markTransactionFailed(transactionRef, squadResponse).then(() => {
              throw createHttpError("Transaction was not successful.", 400);
            });
          }
          if (["pending", "processing"].includes(transactionStatus)) {
            return {
              pending: true,
              message: "Squad is still processing this payment.",
            };
          }
          if (!["success", "processed"].includes(transactionStatus)) {
            throw createHttpError("Transaction was not successful.", 400);
          }

          return completeSuccessfulPayment({
            transactionRef,
            paidAmountKobo:
              paymentData.transaction_amount ?? paymentData.amount,
            gatewayResponse: squadResponse,
            channel: paymentData.transaction_type || paymentData.payment_channel,
            paymentDate: paymentData.created_at,
            metadata: paymentData.meta || paymentData.metadata,
          });
        });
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

      const { transaction, fulfilledNow } = verification;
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
        return res.status(200).json({
          success: true,
          ...formatPaymentResponse(fulfilledTransaction),
        });
      });
    })
    .catch((error) => {
      console.error("Squad transaction verification failed:", error);
      return res.status(error.statusCode || (error.code === 11000 ? 409 : 502)).json({
        message: error.message || "Unable to verify transaction.",
      });
    });
};

const handleSquadWebhook = (req, res) => {
  const signature = String(req.get("x-squad-encrypted-body") || "").toUpperCase();
  if (
    !process.env.SQUAD_SECRET_KEY ||
    !signature ||
    !req.body ||
    typeof req.body !== "object"
  ) {
    return res.sendStatus(401);
  }

  const expectedSignature = crypto
    .createHmac("sha512", process.env.SQUAD_SECRET_KEY)
    .update(JSON.stringify(req.body))
    .digest("hex")
    .toUpperCase();
  const providedBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return res.sendStatus(401);
  }

  const event = req.body || {};
  const paymentData = event.Body || event.body || {};
  const transactionRef =
    paymentData.transaction_ref || event.TransactionRef || event.transaction_ref;
  const paymentStatus = String(paymentData.transaction_status || "").toLowerCase();
  if (
    event.Event !== "charge_successful" ||
    paymentStatus !== "success"
  ) {
    if (
      transactionRef &&
      ["charge_failed", "charge_abandoned"].includes(event.Event) &&
      ["failed", "abandoned"].includes(paymentStatus)
    ) {
      return markTransactionFailed(transactionRef, event)
        .then(() => res.sendStatus(200))
        .catch((error) => {
          console.error("Squad failed-payment webhook processing failed:", error);
          return res.status(500).json({ message: "Unable to process Squad webhook." });
        });
    }

    return res.sendStatus(200);
  }

  if (!transactionRef) {
    return res.status(400).json({ message: "Webhook transaction reference is missing." });
  }

  return completeSuccessfulPayment({
    transactionRef,
    paidAmountKobo: paymentData.amount ?? paymentData.transaction_amount,
    gatewayResponse: event,
    channel: paymentData.transaction_type || paymentData.payment_channel,
    paymentDate: paymentData.created_at,
    metadata: paymentData.meta || paymentData.metadata,
  })
    .then(({ transaction, fulfilledNow }) => {
      const completion = fulfilledNow
        ? invalidatePaymentCaches(transaction)
          .then(() => populateFulfilledTransaction(transactionRef))
          .then((populatedTransaction) => {
            if (!populatedTransaction) {
              throw createHttpError("Transaction details are unavailable.", 500);
            }
            return sendFulfillmentEmail(populatedTransaction).catch((error) => {
              console.error("Failed to send payment confirmation email:", error.message);
            });
          })
        : Promise.resolve();

      return completion.then(() => res.sendStatus(200));
    })
    .catch((error) => {
      console.error("Squad webhook processing failed:", error);
      return res.status(error.statusCode || 500).json({
        message: error.message || "Unable to process Squad webhook.",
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
        .populate("manual", "courseCode courseTitle price")
        .lean()
        .then((transactions) => {
          const responsePayload = {
            manuals: transactions
              .filter((transaction) => transaction.manual)
              .map((transaction) => ({
                id: transaction._id.toString(),
                courseCode: transaction.manual.courseCode,
                courseTitle: transaction.manual.courseTitle,
                department: req.user.department,
                level: `${req.user.level}L`,
                price: `₦${Number(transaction.manual.price).toLocaleString("en-NG")}`,
                paymentStatus: "Paid",
                pickupStatus:
                  transaction.dispatchStatus === "CLAIMED"
                    ? "Collected"
                    : "Ready for pickup",
                keycode: transaction.keycode,
                createdAt: formatPurchaseDate(transaction.createdAt),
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
  handleSquadWebhook,
  getTransactionHistory,
  getPurchasedManuals,
};
