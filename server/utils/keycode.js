const crypto = require("crypto");

/**
 * Generates an uppercase alphanumeric pickup keycode (e.g., DMDAS-A1B2C3).
 */
function generateKeycode() {
  return `DMDAS-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

function isOrderPaid(order) {
  if (!order) return false;
  return (
    order.paymentStatus === "paid" ||
    order.status === "SUCCESS" ||
    order.status === "PAID"
  );
}

function isOrderCollected(order) {
  if (!order) return false;
  return (
    order.collectionStatus === "collected" ||
    order.dispatchStatus === "CLAIMED" ||
    order.isPhysicalCollected === true
  );
}

function resolveManualOwnerId(manual) {
  if (!manual) return null;
  const owner = manual.createdBy || manual.addedBy;
  if (!owner) return null;
  if (typeof owner === "object" && owner._id) {
    return owner._id.toString();
  }
  return owner.toString();
}

module.exports = {
  generateKeycode,
  isOrderPaid,
  isOrderCollected,
  resolveManualOwnerId,
};
