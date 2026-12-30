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
const { squadRequest } = require("../services/squadApi.service");
const { generateKeycode } = require("../utils/keycode");

const successfulStatuses = ["SUCCESS", "PAID"];

const generateSquadTransactionRef = () =>
  `DMDAS-SQ-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

const createHttpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const resolveClientBaseUrl = (req) => {
  const raw =
    process.env.CLIENT_URL ||
    process.env.FRONTEND_URL ||
    req.get("origin") ||
    "";
  return String(raw).trim().replace(/\/+$/, "");
};

const invalidatePaymentCaches = async (transaction) => {
  const safeRun = async (name, fn) => {
    try {
      await fn();
    } catch (error) {
      console.error(`Unable to invalidate ${name} cache after payment:`, error);
    }
  };

  await Promise.all([
    safeRun("student transaction history", () =>
      invalidateTransactionHistory(transaction.studentId || transaction.student)
    ),
    safeRun("student purchased manuals", () =>
      invalidatePurchasedManuals(transaction.studentId || transaction.student)
    ),
    safeRun("manual catalog", invalidateManualCatalog),
    transaction.repId
      ? safeRun("representative portal", () => invalidateRepPortal(transaction.repId))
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

const sendFulfillmentEmail = async (transaction) => {
  const manual = transaction.manual;
  if (!manual || !transaction.student?.email) {
    return;
  }

  const paymentDate = transaction.paymentDate || transaction.date || new Date();
  await sendPaymentConfirmationEmail({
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

const completeSuccessfulPayment = async ({
  transactionRef,
  paidAmountKobo,
  gatewayResponse,
  channel,
  paymentDate,
  metadata,
}) => {
  const pendingTransaction = await Transaction.findOne({ transactionRef });
  if (!pendingTransaction) {
    throw createHttpError("Transaction not found.", 404);
  }

  const expectedKobo = Math.round(Number(pendingTransaction.amount) * 100);
  if (Number(paidAmountKobo) !== expectedKobo) {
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

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidateKeycode =
      pendingTransaction.keycode || generateKeycode(attempt < 5 ? 4 : 5);
    try {
      const updatedTransaction = await Transaction.findOneAndUpdate(
        { transactionRef, status: { $ne: "SUCCESS" } },
        {
          $set: {
            status: "SUCCESS",
            paymentStatus: "paid",
            gatewayResponse,
            keycode: candidateKeycode,
            claimToken:
              pendingTransaction.claimToken ||
              crypto.randomBytes(16).toString("hex"),
            dispatchStatus: pendingTransaction.dispatchStatus || "UNCLAIMED",
            collectionStatus:
              pendingTransaction.collectionStatus || "uncollected",
            isRedeemed: Boolean(pendingTransaction.isRedeemed),
            isPhysicalCollected: Boolean(pendingTransaction.isPhysicalCollected),
            channel: channel || "Squad",
            paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          },
        },
        { new: true, runValidators: true }
      );

      if (updatedTransaction) {
        const qty = Math.max(1, Number(updatedTransaction.quantity || 1));
        await Manual.updateOne(
          { _id: updatedTransaction.manual },
          { $inc: { salesCount: qty } }
        );
        await notifyRepOfPayment(updatedTransaction);
        return { transaction: updatedTransaction, fulfilledNow: true };
      }
      break;
    } catch (err) {
      if (
        err?.code === 11000 &&
        err?.keyPattern?.keycode &&
        !pendingTransaction.keycode &&
        attempt < 5
      ) {
        continue;
      }
      throw err;
    }
  }

  const existingTransaction = await Transaction.findOne({ transactionRef });
  if (!existingTransaction || existingTransaction.status !== "SUCCESS") {
    throw createHttpError("Unable to finalize this payment.", 409);
  }

  return { transaction: existingTransaction, fulfilledNow: false };
};

const markTransactionFailed = async (transactionRef, gatewayResponse) =>
  Transaction.findOneAndUpdate(
    { transactionRef, status: { $in: ["PENDING", "FAILED"] } },
    {
      $set: {
        status: "FAILED",
        paymentStatus: "failed",
        gatewayResponse,
      },
    },
    { new: true, runValidators: true }
  );

const formatPaymentResponse = (transaction) => {
  const manual = transaction.manual;
  const paymentDate = transaction.paymentDate || transaction.date || new Date();

  return {
    status: "Verified",
    message: "Payment successfully processed!",
    keycode: transaction.keycode,
    transactionRef: transaction.transactionRef,
    transaction: {
      transactionRef: transaction.transactionRef,
      channel: transaction.channel,
      keycode: transaction.keycode,
      dateOfPayment: paymentDate.toISOString().slice(0, 10),
      timeOfPayment: paymentDate.toISOString().slice(11, 19),
      pickupStatus: transaction.dispatchStatus,
      collectionStatus: transaction.collectionStatus || "uncollected",
      amountPaid: transaction.amount,
      courseCode: transaction.courseCode,
      courseTitle: manual?.courseTitle,
      repName: manual?.addedBy?.fullName || "Course Representative",
    },
  };
};

/**
 * POST /api/payments/squad/initiate
 */
const initializeTransaction = async (req, res) => {
  let lockedTransaction = null;

  try {
    const { email, fullName, matricNumber } = req.user;
    const { manualId, quantity: rawQuantity = 1 } = req.body;
    const normalizedMatricNumber = String(matricNumber || "").trim().toUpperCase();
    const quantity =
      Number.isInteger(Number(rawQuantity)) && Number(rawQuantity) >= 1
        ? Number(rawQuantity)
        : 1;

    if (!manualId) {
      return res.status(400).json({ message: "ManualId is required." });
    }
    if (!mongoose.isValidObjectId(manualId)) {
      return res.status(400).json({ message: "Invalid manualId." });
    }
    if (!email || !normalizedMatricNumber) {
      return res.status(400).json({ message: "Buyer payment details are incomplete." });
    }

    const manual = await Manual.findById(manualId);
    if (!manual) {
      throw createHttpError("Manual not found.", 404);
    }

    const manualOwner = manual.rep || manual.addedBy;
    if (String(manualOwner?._id || manualOwner || "") === String(req.user._id)) {
      throw createHttpError(
        "You cannot purchase a manual that you listed yourself.",
        400
      );
    }
    if (manual.isPaused === true || manual.status === "paused") {
      throw createHttpError("This manual has been paused by departmental oversight.", 400);
    }
    if (manual.isAvailable === false) {
      throw createHttpError("This manual is currently unavailable for purchase.", 400);
    }
    if (
      typeof manual.printedStock === "number" &&
      manual.printedStock > 0 &&
      manual.printedStock - Number(manual.claimedCount || 0) < quantity
    ) {
      throw createHttpError("This manual is currently out of stock.", 400);
    }

    const unitPriceInNaira = Number(manual.price);
    const totalAmount = Number((unitPriceInNaira * quantity).toFixed(2));
    const amountInKobo = Math.round(totalAmount * 100);
    const courseCode = String(manual.courseCode || "").trim().toUpperCase();

    if (
      !Number.isFinite(unitPriceInNaira) ||
      unitPriceInNaira <= 0 ||
      !Number.isSafeInteger(amountInKobo) ||
      amountInKobo <= 0
    ) {
      throw createHttpError("Manual has an invalid price.", 400);
    }
    if (!courseCode) {
      throw createHttpError("Manual has no valid course code.", 400);
    }

    const clientBaseUrl = resolveClientBaseUrl(req);
    const callbackUrl = (
      process.env.SQUAD_CALLBACK_URL ||
      (clientBaseUrl ? `${clientBaseUrl}/purchase-manual/checkout-success` : "")
    ).trim();

    if (!callbackUrl) {
      throw createHttpError(
        "Squad callback URL is not configured (set CLIENT_URL or SQUAD_CALLBACK_URL).",
        500
      );
    }

    // 1. Check existing paid or pending transaction first (fast path)
    const existing = await Transaction.findOne({
      student: req.user._id,
      manual: manual._id,
      status: { $in: [...successfulStatuses, "PENDING"] },
    }).lean();

    if (existing) {
      if (successfulStatuses.includes(existing.status)) {
        throw createHttpError(
          "You have already paid for this manual. Open your purchased manuals to view the pickup details.",
          409
        );
      }

      const existingCheckoutUrl = existing.gatewayResponse?.data?.checkout_url;
      const existingRef = existing.transactionRef || existing.reference;

      if (existingCheckoutUrl && existingRef) {
        return res.status(200).json({
          success: true,
          checkoutUrl: existingCheckoutUrl,
          transactionRef: existingRef,
          data: {
            checkout_url: existingCheckoutUrl,
            transaction_ref: existingRef,
          },
        });
      }

      // Another device grabbed the lock moments ago and is still calling Squad
      throw createHttpError(
        "A payment session is already being initialized on another device. Please try again in a few seconds.",
        409
      );
    }

    // 2. Acquire the DB-level lock BEFORE calling Squad
    const transactionRef = generateSquadTransactionRef();
    try {
      lockedTransaction = await Transaction.create({
        studentId: req.user._id,
        student: req.user._id,
        matricNumber: normalizedMatricNumber,
        manualId: manual._id,
        manual: manual._id,
        repId: manualOwner || null,
        courseCode,
        amount: totalAmount,
        quantity,
        transactionRef,
        reference: transactionRef,
        status: "PENDING",
        paymentStatus: "pending",
        dispatchStatus: "UNCLAIMED",
        collectionStatus: "uncollected",
        gatewayResponse: null,
      });
    } catch (lockError) {
      if (lockError.code === 11000) {
        // Two devices raced into Transaction.create at the exact same millisecond
        const winner = await Transaction.findOne({
          student: req.user._id,
          manual: manual._id,
          status: { $in: [...successfulStatuses, "PENDING"] },
        }).lean();

        if (winner && successfulStatuses.includes(winner.status)) {
          return res.status(409).json({
            success: false,
            message:
              "You have already paid for this manual. Open your purchased manuals to view the pickup details.",
          });
        }

        const winnerCheckoutUrl = winner?.gatewayResponse?.data?.checkout_url;
        const winnerRef = winner?.transactionRef || winner?.reference;

        if (winnerCheckoutUrl && winnerRef) {
          return res.status(200).json({
            success: true,
            checkoutUrl: winnerCheckoutUrl,
            transactionRef: winnerRef,
            data: {
              checkout_url: winnerCheckoutUrl,
              transaction_ref: winnerRef,
            },
          });
        }

        return res.status(409).json({
          success: false,
          message:
            "A payment is already being initialized for this manual on another device. Please try again shortly.",
        });
      }
      throw lockError;
    }

    // 3. Only the SINGLE winning request reaches Squad
    const metadata = {
      manualId: String(manual._id),
      studentId: String(req.user._id),
      quantity,
      matricNumber: normalizedMatricNumber,
      courseId: courseCode,
      repId: String(manualOwner),
    };

    const payload = {
      email,
      amount: amountInKobo,
      currency: "NGN",
      initiate_type: "inline",
      transaction_ref: transactionRef,
      customer_name: fullName,
      callback_url: callbackUrl,
      payment_channels: ["card", "bank", "ussd", "transfer"],
      pass_charge: true,
      metadata,
    };

    const squadResponse = await squadRequest("/transaction/initiate", {
      method: "POST",
      body: payload,
    });

    const responseData = squadResponse.data || {};
    const checkoutUrl = responseData.checkout_url;
    if (!checkoutUrl) {
      throw createHttpError("Squad did not return a checkout URL.", 502);
    }

    // 4. Update ONLY this locked document by _id (never overwrite another ref)
    await Transaction.findByIdAndUpdate(
      lockedTransaction._id,
      { $set: { gatewayResponse: squadResponse } },
      { new: true }
    );

    sendManualPurchaseConsentEmail(
      email,
      fullName,
      courseCode,
      manual.courseTitle,
      totalAmount
    )
      .then(() => console.log(`Manual purchase consent email sent to ${email}`))
      .catch((emailErr) =>
        console.error("Failed to send manual purchase consent email:", emailErr.message)
      );

    return res.status(200).json({
      success: true,
      checkoutUrl,
      transactionRef,
      data: {
        checkout_url: checkoutUrl,
        transaction_ref: transactionRef,
      },
    });
  } catch (error) {
    // Release the lock if Squad failed BEFORE returning a checkout URL
    if (lockedTransaction?._id && !lockedTransaction.gatewayResponse) {
      try {
        await Transaction.deleteOne({
          _id: lockedTransaction._id,
          status: "PENDING",
          gatewayResponse: null,
        });
      } catch (cleanupErr) {
        console.error("Failed to release locked transaction:", cleanupErr.message);
      }
    }

    console.error("Squad transaction initialization failed:", error);
    return res
      .status(error.statusCode || (error.code === 11000 ? 409 : 502))
      .json({
        success: false,
        message:
          error.code === 11000
            ? "A payment is already pending for this manual. Complete it or contact support."
            : error.message || "Payment initialization failed.",
      });
  }
};

/**
 * GET /api/payments/squad/verify/:transactionRef
 */
const verifyPayment = async (req, res) => {
  try {
    const transactionRef =
      req.params.transactionRef ||
      req.query.transaction_ref ||
      req.query.reference;

    if (!transactionRef) {
      return res.status(400).json({ message: "Missing transaction reference." });
    }

    const transaction = await Transaction.findOne({ transactionRef });
    if (!transaction || String(transaction.studentId) !== String(req.user._id)) {
      throw createHttpError("Transaction not found.", 404);
    }

    let verification;
    if (transaction.status === "SUCCESS") {
      verification = { transaction, fulfilledNow: false };
    } else {
      const squadResponse = await squadRequest(
        `/transaction/verify/${encodeURIComponent(transactionRef)}`
      );
      const paymentData = squadResponse.data || {};
      const transactionStatus = String(
        paymentData.transaction_status || ""
      ).toLowerCase();

      if (Number(squadResponse.status) !== 200) {
        throw createHttpError("Squad could not verify this transaction.", 502);
      }

      if (["failed", "abandoned"].includes(transactionStatus)) {
        await markTransactionFailed(transactionRef, squadResponse);
        throw createHttpError("Transaction was not successful.", 400);
      }

      if (["pending", "processing"].includes(transactionStatus)) {
        return res.status(202).json({
          success: true,
          status: "Pending",
          message: "Squad is still processing this payment.",
          transactionRef,
        });
      }

      if (!["success", "processed"].includes(transactionStatus)) {
        throw createHttpError("Transaction was not successful.", 400);
      }

      verification = await completeSuccessfulPayment({
        transactionRef,
        paidAmountKobo: paymentData.transaction_amount ?? paymentData.amount,
        gatewayResponse: squadResponse,
        channel: paymentData.transaction_type || paymentData.payment_channel || "Squad",
        paymentDate: paymentData.created_at,
        metadata: paymentData.meta || paymentData.metadata,
      });
    }

    if (verification.fulfilledNow) {
      await invalidatePaymentCaches(verification.transaction);
    }

    const fulfilledTransaction = await populateFulfilledTransaction(transactionRef);
    if (!fulfilledTransaction) {
      throw createHttpError("Transaction details are unavailable.", 500);
    }

    if (verification.fulfilledNow) {
      sendFulfillmentEmail(fulfilledTransaction).catch((emailErr) => {
        console.error("Failed to send payment confirmation email:", emailErr.message);
      });
    }

    return res.status(200).json({
      success: true,
      ...formatPaymentResponse(fulfilledTransaction),
    });
  } catch (error) {
    console.error("Squad transaction verification failed:", error);
    return res
      .status(error.statusCode || (error.code === 11000 ? 409 : 502))
      .json({
        success: false,
        message: error.message || "Unable to verify transaction.",
      });
  }
};

/**
 * POST /api/payments/squad/webhook
 */
const handleSquadWebhook = async (req, res) => {
  try {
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

    if (event.Event !== "charge_successful" || paymentStatus !== "success") {
      if (
        transactionRef &&
        ["charge_failed", "charge_abandoned"].includes(event.Event) &&
        ["failed", "abandoned"].includes(paymentStatus)
      ) {
        await markTransactionFailed(transactionRef, event);
      }
      return res.sendStatus(200);
    }

    if (!transactionRef) {
      return res.status(400).json({ message: "Webhook transaction reference is missing." });
    }

    const { transaction, fulfilledNow } = await completeSuccessfulPayment({
      transactionRef,
      paidAmountKobo: paymentData.amount ?? paymentData.transaction_amount,
      gatewayResponse: event,
      channel: paymentData.transaction_type || paymentData.payment_channel || "Squad",
      paymentDate: paymentData.created_at,
      metadata: paymentData.meta || paymentData.metadata,
    });

    if (fulfilledNow) {
      await invalidatePaymentCaches(transaction);
      const populatedTransaction = await populateFulfilledTransaction(transactionRef);
      if (populatedTransaction) {
        sendFulfillmentEmail(populatedTransaction).catch((emailErr) => {
          console.error("Failed to send payment confirmation email:", emailErr.message);
        });
      }
    }

    return res.sendStatus(200);
  } catch (error) {
    console.error("Squad webhook processing failed:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Unable to process Squad webhook.",
    });
  }
};

const getTransactionHistory = async (req, res) => {
  try {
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

    const version = await getTransactionHistoryVersion(req.user._id);
    const cacheKey = `transactions:history:${req.user._id}:${version}:${page}:${limit}:${status || "ALL"}`;
    const cachedResponse = await getJson(cacheKey);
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

    const [total, transactions] = await Promise.all([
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
    ]);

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
          collectionStatus: transaction.collectionStatus || "uncollected",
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

    await setJson(cacheKey, responsePayload);
    return res.status(200).json(responsePayload);
  } catch (error) {
    console.error("Error fetching transaction history:", error);
    return res.status(500).json({ message: "Unable to fetch transaction history." });
  }
};

const formatPurchaseDate = (date) => {
  if (!date) return null;
  const purchaseDate = new Date(date);
  if (Number.isNaN(purchaseDate.getTime())) return null;
  return `${purchaseDate.toISOString().slice(0, 10)} · ${purchaseDate.toISOString().slice(11, 16)}`;
};

const getPurchasedManuals = async (req, res) => {
  try {
    const cacheKey = `purchased:manual:${req.user._id}`;
    const cachedResponse = await getJson(cacheKey);
    if (cachedResponse) {
      return res.status(200).json(cachedResponse);
    }

    const transactions = await Transaction.find({
      student: req.user._id,
      status: { $in: successfulStatuses },
    })
      .sort({ paymentDate: -1, createdAt: -1 })
      .populate("manual", "courseCode courseTitle price")
      .lean();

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
            transaction.collectionStatus === "collected" ||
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

    await setJson(cacheKey, responsePayload);
    return res.status(200).json(responsePayload);
  } catch (error) {
    console.error("Error fetching purchased manuals:", error);
    return res.status(500).json({ message: "Unable to fetch purchased manuals." });
  }
};

module.exports = {
  initializeTransaction,
  verifyPayment,
  handleSquadWebhook,
  getTransactionHistory,
  getPurchasedManuals,
};
