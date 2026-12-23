const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/auth");
const { getBankDetails } = require("../controllers/account.controller");
const { uploadProfilePicture } = require("../controllers/uploadProfilePicture");
const { gmailService } = require("../controllers/contactwebsite");
const { getPublicStats } = require("../controllers/publicStats.controller");

router.get("/banks", getBankDetails);
router.get("/public/stats", getPublicStats);
router.post("/avatar/upload", verifyToken, uploadProfilePicture)
router.post("/sendFeedback", gmailService);

module.exports = router;
