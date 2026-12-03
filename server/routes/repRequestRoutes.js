const express = require("express");
const router = express.Router();
const {
  verifyToken,
  isStudent,
  isSuperRepOrAdmin,
} = require("../middleware/auth");
const {
  requestRepUpgrade,
  getRepRequests,
  reviewRepRequest,
} = require("../controllers/repRequestController");

router.post(
  "/student/request-rep-upgrade",
  verifyToken,
  isStudent,
  requestRepUpgrade
);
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
