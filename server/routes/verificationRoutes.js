const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/auth");
const { uploadSingleImage } = require("../middleware/uploadMiddleware");
const {
  verifyMatric,
  sendSchoolEmailOtp,
  confirmSchoolEmailOtp,
  verifyIdCard,
  verifyFaceCapture,
} = require("../controllers/verificationController");

router.post("/verify/matric", verifyToken, verifyMatric);
router.post("/verify/school-email/send-otp", verifyToken, sendSchoolEmailOtp);
router.post(
  "/verify/school-email/confirm-otp",
  verifyToken,
  confirmSchoolEmailOtp
);
router.post(
  "/verify/id-card",
  verifyToken,
  uploadSingleImage("idCard"),
  verifyIdCard
);
router.post(
  "/verify/face-capture",
  verifyToken,
  uploadSingleImage("faceCapture"),
  verifyFaceCapture
);

module.exports = router;
