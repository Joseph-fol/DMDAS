const crypto = require("crypto");
const User = require("../models/user.model");
const { getOrCreateSystemConfig } = require("../models/SystemConfig");
const { uploadBufferToCloudinary } = require("../utils/cloudinaryUpload");
const { sendSchoolEmailOtpEmail } = require("../utils/mailer");

const INSTITUTIONAL_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.edu(?:\.[a-z]{2,})?$/i;
const OTP_TTL_MS = 10 * 60 * 1000;

function formatSafeUser(user) {
  return {
    id: user._id,
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    matricNumber: user.matricNumber || null,
    schoolEmail: user.schoolEmail || null,
    department: user.department,
    level: user.level,
    phoneNumber: user.phoneNumber,
    role: user.role,
    verificationMethod: user.verificationMethod ?? null,
    verificationStatus: user.verificationStatus || "unverified",
    isVerified:
      user.verificationStatus === "verified" && Boolean(user.faceCaptureUrl),
    idCardUrl: user.idCardUrl ?? null,
    faceCaptureUrl: user.faceCaptureUrl ?? null,
    faceConsentAcceptedAt: user.faceConsentAcceptedAt ?? null,
    repUpgradeStatus: user.repUpgradeStatus || "none",
    repRequestDetails: user.repRequestDetails || {
      courseCodes: [],
      level: "",
      reason: "",
    },
  };
}

/**
 * POST /api/verify/matric
 * Step 1 (Option 1): Verify student via leading 4-digit matriculation year.
 */
const verifyMatric = async (req, res) => {
  try {
    const rawMatric =
      req.body && typeof req.body.matricNumber === "string"
        ? req.body.matricNumber.trim().toUpperCase()
        : "";

    if (!rawMatric || !/^[A-Za-z0-9/_-]+$/.test(rawMatric)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid matriculation number.",
      });
    }

    const yearMatch = rawMatric.match(/^(\d{4})/);
    if (!yearMatch) {
      return res.status(400).json({
        success: false,
        message:
          "Matric number must start with a 4-digit admission year (e.g., 2022001234).",
      });
    }

    const matricYear = Number(yearMatch[1]);
    const config = await getOrCreateSystemConfig();

    if (
      matricYear < config.minMatricYear ||
      matricYear > config.maxMatricYear
    ) {
      return res.status(400).json({
        success: false,
        message: `Matric year ${matricYear} is outside the accepted verification range (${config.minMatricYear}–${config.maxMatricYear}).`,
      });
    }

    const existingOwner = await User.findOne({
      matricNumber: rawMatric,
      _id: { $ne: req.user._id },
    }).select("_id");

    if (existingOwner) {
      return res.status(409).json({
        success: false,
        message: "This matriculation number is already linked to another account.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    user.matricNumber = rawMatric;
    user.verificationMethod = "matric";
    if (user.verificationStatus === "rejected") {
      user.verificationStatus = "unverified";
    }
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Matric number validated. Proceed to live webcam face capture to complete verification.",
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("verifyMatric error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify matric number right now.",
    });
  }
};

/**
 * POST /api/verify/school-email/send-otp
 * Step 1 (Option 2a): Send a 6-digit OTP to an institutional email address.
 */
const sendSchoolEmailOtp = async (req, res) => {
  try {
    const rawEmail =
      req.body && typeof req.body.schoolEmail === "string"
        ? req.body.schoolEmail.trim().toLowerCase()
        : "";

    if (!rawEmail || !INSTITUTIONAL_EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid institutional email address (e.g., name@student.lautech.edu.ng).",
      });
    }

    const existingOwner = await User.findOne({
      schoolEmail: rawEmail,
      _id: { $ne: req.user._id },
    }).select("_id");

    if (existingOwner) {
      return res.status(409).json({
        success: false,
        message: "This institutional email is already linked to another account.",
      });
    }

    const user = await User.findById(req.user._id).select(
      "+emailOtp +emailOtpExpires"
    );
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    user.schoolEmail = rawEmail;
    user.emailOtp = otp;
    user.emailOtpExpires = new Date(Date.now() + OTP_TTL_MS);
    await user.save();

    await sendSchoolEmailOtpEmail(rawEmail, user.fullName, otp);

    return res.status(200).json({
      success: true,
      message: `A 6-digit verification code has been sent to ${rawEmail}.`,
    });
  } catch (error) {
    console.error("sendSchoolEmailOtp error:", error);
    return res.status(500).json({
      success: false,
      message:
        error?.message && error.message.includes("RESEND_API_KEY")
          ? "Email delivery service is not configured yet on the server."
          : "Unable to send verification OTP right now.",
    });
  }
};

/**
 * POST /api/verify/school-email/confirm-otp
 * Step 1 (Option 2b): Confirm the 6-digit OTP sent to the student's school email.
 */
const confirmSchoolEmailOtp = async (req, res) => {
  try {
    const otpInput =
      req.body && typeof req.body.otp !== "undefined"
        ? String(req.body.otp).trim()
        : "";
    const schoolEmailInput =
      req.body && typeof req.body.schoolEmail === "string"
        ? req.body.schoolEmail.trim().toLowerCase()
        : "";

    if (!/^\d{6}$/.test(otpInput)) {
      return res.status(400).json({
        success: false,
        message: "OTP must be a valid 6-digit code.",
      });
    }

    const user = await User.findById(req.user._id).select(
      "+emailOtp +emailOtpExpires"
    );
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    if (
      schoolEmailInput &&
      user.schoolEmail &&
      schoolEmailInput !== user.schoolEmail
    ) {
      return res.status(400).json({
        success: false,
        message: "The email entered does not match the OTP recipient email.",
      });
    }

    if (!user.emailOtp || !user.emailOtpExpires) {
      return res.status(400).json({
        success: false,
        message: "No active verification OTP found. Please request a new code.",
      });
    }

    if (user.emailOtpExpires.getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        message: "This OTP has expired. Please request a new verification code.",
      });
    }

    if (String(user.emailOtp) !== otpInput) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP code. Please check your inbox and try again.",
      });
    }

    user.verificationMethod = "school_email";
    user.emailOtp = null;
    user.emailOtpExpires = null;
    if (user.verificationStatus === "rejected") {
      user.verificationStatus = "unverified";
    }
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Institutional email verified. Proceed to live webcam face capture to finish.",
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("confirmSchoolEmailOtp error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to confirm verification OTP right now.",
    });
  }
};

/**
 * POST /api/verify/id-card
 * Step 1 (Option 3): Stream uploaded Student ID Card buffer directly to Cloudinary.
 */
const verifyIdCard = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "Please upload a clear Student ID Card image file.",
      });
    }

    const idCardUrl = await uploadBufferToCloudinary(
      req.file.buffer,
      "dmdas/id-cards"
    );

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    user.idCardUrl = idCardUrl;
    user.verificationMethod = "id_card";
    if (user.verificationStatus === "rejected") {
      user.verificationStatus = "unverified";
    }
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Student ID Card uploaded. Proceed to live webcam face capture to submit for review.",
      idCardUrl,
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("verifyIdCard error:", error);
    return res.status(500).json({
      success: false,
      message: error?.message || "Failed to upload Student ID Card.",
    });
  }
};

/**
 * POST /api/verify/face-capture
 * Mandatory Step 2 across all 3 options: Upload live webcam snapshot to Cloudinary
 * and transition account verificationStatus.
 */
const verifyFaceCapture = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "A live webcam face capture image is required.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    if (
      !user.verificationMethod ||
      !["matric", "school_email", "id_card"].includes(user.verificationMethod)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please complete Step 1 (Matric, Institutional Email, or ID Card) before face capture.",
      });
    }

    const consentAcceptedRaw = req.body?.ndpaConsentAccepted;
    if (consentAcceptedRaw === false || consentAcceptedRaw === "false") {
      return res.status(400).json({
        success: false,
        message: "Explicit NDPA facial verification consent is required before submitting.",
      });
    }

    const faceCaptureUrl = await uploadBufferToCloudinary(
      req.file.buffer,
      "dmdas/face-captures"
    );

    user.faceCaptureUrl = faceCaptureUrl;
    if (consentAcceptedRaw === true || consentAcceptedRaw === "true") {
      user.faceConsentAcceptedAt = new Date();
    }
    user.verificationStatus =
      user.verificationMethod === "id_card" ? "pending_review" : "verified";
    await user.save();

    return res.status(200).json({
      success: true,
      message:
        user.verificationStatus === "verified"
          ? "Account verified successfully."
          : "ID Card and face capture submitted for Super Rep review.",
      verificationStatus: user.verificationStatus,
      faceCaptureUrl,
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("verifyFaceCapture error:", error);
    return res.status(500).json({
      success: false,
      message: error?.message || "Failed to upload live face capture.",
    });
  }
};

module.exports = {
  verifyMatric,
  sendSchoolEmailOtp,
  confirmSchoolEmailOtp,
  verifyIdCard,
  verifyFaceCapture,
  formatSafeUser,
};
