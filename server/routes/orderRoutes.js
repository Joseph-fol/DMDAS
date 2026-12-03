const express = require("express");
const router = express.Router();
const { authMiddleware, isRep } = require("../middleware/auth");
const {
  lookupKeycodeOrder,
  redeemKeycodeOrder,
} = require("../controllers/orderKeycodeController");

router.get(
  "/orders/lookup-keycode/:keycode",
  authMiddleware,
  isRep,
  lookupKeycodeOrder
);
router.patch(
  "/orders/redeem-keycode/:keycode",
  authMiddleware,
  isRep,
  redeemKeycodeOrder
);

module.exports = router;
