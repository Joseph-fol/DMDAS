const express = require("express");
const router = express.Router();
const { verifyToken, optionalVerifyToken } = require("../middleware/auth");
const {
  userSignup,
  userSignin,
  requestPinReset,
  requestPinResetByEmail,
  resetPinWithOTP,
  resetPasswordSetting,
  updateProfileSettings,
  getUserProfile,
  completeTour,
  verifyRepInviteToken,
  acceptRepInvite,
} = require("../controllers/user.controller");

const { authLimiter, emailLimiter, pinResetLimiter } = require("../middleware/ratelimiter")
const {
  validateSignup,
  signinValidation,
  requestPinValidation,
  resetPinValidation,
  updatePinValidation,
  updateProfileValidation,
  checkErrors,
} = require("../validators/validateMiddleware");
const {
  getNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
} = require("../controllers/notification.controller");

router.get("/auth/rep-invite/:token", authLimiter, verifyRepInviteToken);
router.post(
  "/auth/rep-invite/accept",
  authLimiter,
  optionalVerifyToken,
  acceptRepInvite,
);
router.post("/auth/register", authLimiter, validateSignup, checkErrors, userSignup);
router.post("/signup", authLimiter, validateSignup, checkErrors, userSignup);
router.post("/signin", authLimiter, signinValidation, checkErrors, userSignin);
router.post("/requestPin", emailLimiter, requestPinValidation, checkErrors, requestPinReset);
router.post("/requestPinByEmail", emailLimiter, requestPinValidation, checkErrors, requestPinResetByEmail);
router.post("/resetPin", pinResetLimiter, resetPinValidation, checkErrors, resetPinWithOTP);
router.get("/profile", verifyToken, getUserProfile);
router.get("/auth/me", verifyToken, getUserProfile);
router.get("/student/profile", verifyToken, getUserProfile);
router.patch("/users/me/complete-tour", verifyToken, completeTour);
router.get("/notifications", verifyToken, getNotifications);
router.get("/notifications/unread-count", verifyToken, getUnreadNotificationCount);
router.patch("/notifications/read", verifyToken, markNotificationsRead);
router.put("/updatePinSetting", verifyToken, updatePinValidation, checkErrors, resetPasswordSetting);
router.put("/updateProfileSetting", verifyToken, updateProfileValidation, checkErrors, updateProfileSettings);

module.exports = router;
