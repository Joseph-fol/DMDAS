const Transaction = require("../models/transaction.model");
const Manual = require("../models/manual.model");
const { invalidateRepPortal } = require("../util/redis");
const {
  isOrderPaid,
  isOrderCollected,
  resolveManualOwnerId,
} = require("../utils/keycode");

function hasElevatedOrderAccess(role) {
  return role === "admin" || role === "super_rep" || role === "superRep";
}

function formatKeycodeOrderResponse(order) {
  const effectivePaid = isOrderPaid(order)
    ? "paid"
    : order.status === "FAILED" || order.paymentStatus === "failed"
    ? "failed"
    : "pending";
  const effectiveCollected = isOrderCollected(order) ? "collected" : "uncollected";

  return {
    orderId: order._id,
    keycode: order.keycode,
    paymentStatus: effectivePaid,
    collectionStatus: effectiveCollected,
    collectedAt: order.collectedAt || null,
    handedOverBy: order.handedOverBy || null,
    manual: {
      title: order.manual?.courseTitle || order.manual?.title || "",
      courseCode: order.courseCode || order.manual?.courseCode || "",
      price: Number(order.manual?.price ?? order.amount ?? 0),
    },
    student: {
      fullName: order.student?.fullName || "",
      matricNumber: order.student?.matricNumber || order.matricNumber || "",
      email: order.student?.email || "",
      department: order.student?.department || "",
      level: order.student?.level || "",
      faceCaptureUrl: order.student?.faceCaptureUrl ?? null,
      verificationStatus: order.student?.verificationStatus || "unverified",
    },
  };
}

/**
 * GET /api/orders/lookup-keycode/:keycode
 * Looks up a paid manual order by QR / alphanumeric keycode and returns the
 * student's verified faceCaptureUrl for visual identity confirmation prior to handover.
 */
const lookupKeycodeOrder = async (req, res) => {
  try {
    const normalizedCode = String(req.params.keycode || "")
      .trim()
      .toUpperCase();

    if (!normalizedCode) {
      return res.status(400).json({
        success: false,
        message: "Keycode parameter is required.",
      });
    }

    const order = await Transaction.findOne({ keycode: normalizedCode })
      .populate(
        "student",
        "fullName matricNumber email department level faceCaptureUrl verificationStatus"
      )
      .populate("manual", "courseTitle title courseCode price addedBy createdBy")
      .lean();

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "No order found for this keycode.",
      });
    }

    const ownerId =
      resolveManualOwnerId(order.manual) ||
      (order.repId ? order.repId.toString() : null);

    if (
      !hasElevatedOrderAccess(req.user.role) &&
      (!ownerId || ownerId !== req.user._id.toString())
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This order belongs to another Course Rep.",
      });
    }

    if (!isOrderPaid(order)) {
      return res.status(400).json({
        success: false,
        message: "This order has not been paid yet.",
      });
    }

    return res.status(200).json(formatKeycodeOrderResponse(order));
  } catch (error) {
    console.error("lookupKeycodeOrder error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to look up order keycode right now.",
    });
  }
};

/**
 * PATCH /api/orders/redeem-keycode/:keycode
 * Atomically marks a paid, uncollected manual order as collected using
 * MongoDB findOneAndUpdate so concurrent scans cannot double-redeem.
 */
const redeemKeycodeOrder = async (req, res) => {
  try {
    const normalizedCode = String(req.params.keycode || "")
      .trim()
      .toUpperCase();

    if (!normalizedCode) {
      return res.status(400).json({
        success: false,
        message: "Keycode parameter is required.",
      });
    }

    const existingOrder = await Transaction.findOne({ keycode: normalizedCode })
      .populate("manual", "courseTitle title courseCode price addedBy createdBy")
      .lean();

    if (!existingOrder) {
      return res.status(404).json({
        success: false,
        message: "No order found for this keycode.",
      });
    }

    const ownerId =
      resolveManualOwnerId(existingOrder.manual) ||
      (existingOrder.repId ? existingOrder.repId.toString() : null);

    if (
      !hasElevatedOrderAccess(req.user.role) &&
      (!ownerId || ownerId !== req.user._id.toString())
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This order belongs to another Course Rep.",
      });
    }

    if (!isOrderPaid(existingOrder)) {
      return res.status(400).json({
        success: false,
        message: "Cannot hand over an unpaid manual order.",
      });
    }

    const updatedOrder = await Transaction.findOneAndUpdate(
      {
        keycode: normalizedCode,
        $or: [
          { paymentStatus: "paid" },
          { status: { $in: ["SUCCESS", "PAID"] } },
        ],
        collectionStatus: { $ne: "collected" },
        dispatchStatus: { $ne: "CLAIMED" },
        isPhysicalCollected: { $ne: true },
      },
      {
        $set: {
          paymentStatus: "paid",
          collectionStatus: "collected",
          dispatchStatus: "CLAIMED",
          isRedeemed: true,
          isPhysicalCollected: true,
          collectedAt: new Date(),
          handedOverBy: req.user._id,
        },
      },
      { returnDocument: "after" }
    )
      .populate(
        "student",
        "fullName matricNumber email department level faceCaptureUrl verificationStatus"
      )
      .populate("manual", "courseTitle title courseCode price addedBy createdBy")
      .lean();

    if (!updatedOrder) {
      const latestOrder = await Transaction.findOne({
        keycode: normalizedCode,
      }).lean();

      if (latestOrder && isOrderCollected(latestOrder)) {
        return res.status(409).json({
          message: "This manual has already been collected.",
          collectedAt: latestOrder.collectedAt || null,
        });
      }

      return res.status(400).json({
        success: false,
        message: "Order is not eligible for physical handover.",
      });
    }

    if (updatedOrder.manual?._id) {
      await Manual.updateOne(
        { _id: updatedOrder.manual._id },
        { $inc: { claimedCount: 1 } }
      );
    }

    if (ownerId) {
      try {
        await invalidateRepPortal(ownerId);
      } catch (cacheErr) {
        console.error("Failed to invalidate rep portal cache after handover:", cacheErr.message);
      }
    }

    return res.status(200).json({
      message: "Physical handover confirmed.",
      order: formatKeycodeOrderResponse(updatedOrder),
    });
  } catch (error) {
    console.error("redeemKeycodeOrder error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to confirm physical handover right now.",
    });
  }
};

module.exports = {
  lookupKeycodeOrder,
  redeemKeycodeOrder,
};
