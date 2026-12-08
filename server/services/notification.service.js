const Notification = require("../models/notification.model");

const createRepActivityNotification = async ({
  repId,
  title,
  message,
  type,
}) => {
  if (!repId) return;

  try {
    await Notification.create({
      user: repId,
      title,
      message,
      type,
    });
  } catch (error) {
    console.error(`Unable to create rep ${type} notification:`, error);
  }
};

const notifyRepOfPayment = (transaction) =>
  createRepActivityNotification({
    repId: transaction.repId,
    title: "Payment confirmed",
    message: `A student purchased ${transaction.courseCode} and a keycode is ready for pickup.`,
    type: "payment_confirmed",
  });

const notifyRepOfCollection = (transaction, repId) =>
  createRepActivityNotification({
    repId,
    title: "Manual collected",
    message: `The manual for ${transaction.courseCode} has been collected.`,
    type: "manual_collected",
  });

module.exports = {
  notifyRepOfPayment,
  notifyRepOfCollection,
};
