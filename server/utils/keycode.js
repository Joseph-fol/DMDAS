const crypto = require("crypto");

/**
 * Generates a short pickup keycode in DM-XXXX format (e.g., DM-1234).
 */
function generateKeycode(digits = 4) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits);
  return `DM-${crypto.randomInt(min, max)}`;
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
