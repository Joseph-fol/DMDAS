const express = require("express");
const router = express.Router();
const { verifyToken, isStudent } = require("../middleware/auth");
const {
  searchManual,
  getDepartmentLevelManuals,
} = require("../controllers/user.controller");
const {
  initializeTransaction,
  verifyPayment,
  getTransactionHistory,
  getPurchasedManuals,
  handleInterswitchWebhook,
} = require("../controllers/interswitch.controller");
const squadController = require("../controllers/squad.controller");

const idempotency = require("../middleware/idempotency");

const { paymentLimiter } = require("../middleware/ratelimiter")
// Primary active Squad payment routes
router.post("/payments/squad/initiate", paymentLimiter, verifyToken, isStudent, idempotency(), squadController.initializeTransaction);
router.get("/payments/squad/verify/:transactionRef", verifyToken, squadController.verifyPayment);
router.post("/payments/squad/webhook", squadController.handleSquadWebhook);
router.post("/webhooks/squad", squadController.handleSquadWebhook);

// Preserved Interswitch fallback routes & shared student endpoints
router.post("/payments/initiate", paymentLimiter, verifyToken, isStudent, idempotency(), initializeTransaction);
router.get("/payments/verify/:transactionRef", verifyToken, verifyPayment);
router.post("/student/initializeTransaction", paymentLimiter, verifyToken, idempotency(), initializeTransaction);
router.get("/student/verifyPayment", verifyToken, verifyPayment);
router.post("/transaction/initiate", paymentLimiter, verifyToken, isStudent, idempotency(), initializeTransaction);
router.get("/transaction/verify/:transactionRef", verifyToken, verifyPayment);
router.get("/student/transactionHistory", verifyToken, getTransactionHistory);
router.get("/student/purchasedManuals", verifyToken, isStudent, getPurchasedManuals);
router.post("/searchManuals", verifyToken, isStudent, searchManual);
router.get("/student/availableManuals", verifyToken, isStudent, getDepartmentLevelManuals);
router.post("/webhooks/interswitch", handleInterswitchWebhook);

module.exports = router;