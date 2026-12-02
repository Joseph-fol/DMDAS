const express = require("express");
const router = express.Router();
const { verifyToken, isAdmin } = require("../middleware/auth");
const { uploadSingleImage } = require("../middleware/uploadMiddleware");
const {
  inviteSuperRep,
  validateSuperRepInvite,
  completeSuperRepInvite,
} = require("../controllers/adminController");

router.post("/admin/invite-super-rep", verifyToken, isAdmin, inviteSuperRep);
router.get("/auth/super-rep-invite/:token", validateSuperRepInvite);
router.post(
  "/auth/super-rep-invite/complete",
  uploadSingleImage("faceCapture"),
  completeSuperRepInvite
);

module.exports = router;
