const express = require("express");
const router = express.Router();
const {
  verifyToken,
  isSuperRepOrAdmin,
} = require("../middleware/auth");
const {
  getRepRequests,
  reviewRepRequest,
} = require("../controllers/repRequestController");

router.get(
  "/super-rep/rep-requests",
  verifyToken,
  isSuperRepOrAdmin,
  getRepRequests
);
router.patch(
  "/super-rep/rep-requests/:userId",
  verifyToken,
  isSuperRepOrAdmin,
  reviewRepRequest
);

module.exports = router;
