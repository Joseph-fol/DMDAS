const express = require("express");
const router = express.Router();
const { verifyToken, isRep } = require("../middleware/auth");
const {
  getBanks,
  resolveSettlementAccount,
  getSettlementSummary,
  withdrawFunds,
} = require("../controllers/settlement.controller");

router.get("/banks", verifyToken, isRep, getBanks);
router.post("/resolve-account", verifyToken, isRep, resolveSettlementAccount);
router.get("/summary", verifyToken, isRep, getSettlementSummary);
router.post("/withdraw", verifyToken, isRep, withdrawFunds);

module.exports = router;
