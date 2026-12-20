const User = require("../models/user.model");
const RepInvite = require("../models/repInvite.model");
const Transaction = require("../models/transaction.model");
const Notification = require("../models/notification.model");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { sendPinResetEmail } = require("../services/resetPin.service");
const { sendWelcomeEmail } = require("../services/welcomeEmail.service");
const { getJson, setJson } = require("../util/redis");
const { getRepTier } = require("../util/tier");

require("dotenv").config();
const jwtSecretKey = process.env.jwtSecretKey;
const PIN_RESET_OTP_TTL_SECONDS = 600; // 10 minutes in seconds
const getPinResetOtpKey = (otp) => `pin-reset:otp:${otp}`;
const isSixDigitPin = (pin) => typeof pin === "string" && /^\d{6}$/.test(pin);
const TOUR_ROLES = new Set(["student", "rep", "super_rep"]);

const buildAuthUserPayload = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.fullName,
  fullName: user.fullName,
  matricNumber: user.matricNumber ?? null,
  email: user.email,
  schoolEmail: user.schoolEmail ?? null,
  level: user.level,
  department: user.department,
  faculty: user.faculty ?? "",
  role: user.role,
  completedTours: {
    student: Boolean(user.completedTours?.student),
    rep: Boolean(user.completedTours?.rep),
    super_rep: Boolean(user.completedTours?.super_rep),
  },
  repApprovalStatus: user.repApprovalStatus || "approved",
  phoneNumber: user.phoneNumber,
  verificationMethod: user.verificationMethod ?? null,
  verificationStatus: user.verificationStatus || "unverified",
  isVerified:
    user.verificationStatus === "verified" && Boolean(user.faceCaptureUrl),
  idCardUrl: user.idCardUrl ?? null,
  faceCaptureUrl: user.faceCaptureUrl ?? null,
  termsAccepted: Boolean(user.termsAccepted),
  termsAcceptedAt: user.termsAcceptedAt ?? null,
  termsVersion: user.termsVersion || "2026-12-03",
  repUpgradeStatus: user.repUpgradeStatus || "none",
  repRequestDetails: user.repRequestDetails || {
    courseCodes: [],
    level: "",
    reason: "",
  },
  settlementAccount: {
    bankName: user.settlementAccount?.bankName ?? null,
    bankCode: user.settlementAccount?.bankCode ?? null,
    accountNumber: user.settlementAccount?.accountNumber ?? null,
    accountName: user.settlementAccount?.accountName ?? null,
    isVerified: Boolean(user.settlementAccount?.isVerified),
    updatedAt: user.settlementAccount?.updatedAt ?? null,
  },
});

const userSignup = async (req, res) => {
  const COMMON_WEAK_PASSWORDS = new Set([
  "123456",
  "1234567",
  "12345678",
  "123456789",
  "1234567890",
  "password",
  "password123",
  "qwerty",
  "qwerty123",
  "111111",
  "000000",
  "abc123",
  "letmein",
  "welcome",
  "admin123",
]);

  if (req.body?.repInviteToken) {
    req.body.token = req.body.repInviteToken;
    return acceptRepInvite(req, res);
  }

  const {
    fullName,
    email,
    matricNumber,
    department,
    phoneNumber,
    level,
    pin,
    acceptedTerms,
  } = req.body;

  if (!fullName || !email || !matricNumber || !department || !phoneNumber || !level || !pin) {
    return res.status(400).json({ message: "All input fields are required" });
  }
  if (!isSixDigitPin(pin)) {
    return res.status(400).json({ message: "PIN must be exactly 6 digits" });
  }
  if (acceptedTerms !== true) {
    return res.status(400).json({
      message:
        "You must read and agree to the DMDAS Terms & Conditions and Privacy Policy to create an account.",
    });
  }

  if(COMMON_WEAK_PASSWORDS.has(pin)){
    return res.status(403).json({
      status: false,
      message: "This password is too common and cannot be used. Please choose a stronger password.",
    })
  }

  if(matricNumber && pin.includes(matricNumber)){
    return res.status(403).json({
      status: false,
      message: "Password cannot contain your matric number",
    })
  }

  try {
    const userExists = await User.findOne({ email: req.body.email });
    if (userExists) {
      console.log("User already exists");
      return res.status(409).json({ message: "User already exists", email: userExists.email });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPin = await bcrypt.hash(pin, salt);
    const sanitizedLevel = level.match(/\d+/)?.[0] || level;

    const newUserInformation = new User({
      fullName,
      email,
      matricNumber,
      department,
      phoneNumber,
      level: sanitizedLevel,
      pin: hashedPin,
      role: "student",
      subscriptionTier: getRepTier(),
      termsAccepted: true,
      termsAcceptedAt: new Date(),
      termsVersion: "2026-12-03",
    });

    await newUserInformation.save();
    await Notification.create({
      user: newUserInformation._id,
      title: "Welcome to DMDAS",
      message: "Your account is ready for use.",
      type: "welcome",
    });
    console.log("User details successfully saved");

    try {
      await sendWelcomeEmail(newUserInformation.email, newUserInformation.fullName);
      console.log(`Welcome email sent to ${newUserInformation.email}`);
    } catch (emailError) {
      console.error("Failed to send welcome email:", emailError.message);
    }

    const token = jwt.sign(
      {
        id: newUserInformation._id,
        matricNumber,
        role: newUserInformation.role,
      },
      jwtSecretKey,
      { expiresIn: "30m" },
    );
    const safeUser = buildAuthUserPayload(newUserInformation);
    return res.status(201).json({
      status: "Successful",
      message: "User details successfully saved",
      ...safeUser,
      user: safeUser,
      token,
    });
  } catch (error) {
    console.error("Error during signup:", error.message);
    return res.status(500).json({ message: "Signup failed", error: error.message });
  }
};

const userSignin = async (req, res) => {
  const { pin, matricNumber } = req.body;

  if (typeof matricNumber !== "string" || typeof pin !== "string") {
    return res.status(400).json({
      message: "Matric number and pin must be strings",
    });
  }

  if (!pin || !matricNumber) {
    return res.status(400).json({ message: "Matric number and pin are required" });
  }
  if (!isSixDigitPin(pin)) {
    return res.status(400).json({ message: "PIN must be exactly 6 digits" });
  }

  try {
    const foundUser = await User.findOne({ matricNumber });
    if (!foundUser) {
      console.log("Invalid matric number");
      return res.status(401).json({ message: "Invalid Matric Number or pin" });
    }

    const isMatch = await bcrypt.compare(pin, foundUser.pin);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid Matric Number or pin" });
    }

    const token = jwt.sign(
      {
        id: foundUser._id,
        matricNumber: foundUser.matricNumber,
        role: foundUser.role,
      },
      `${jwtSecretKey}`,
      { expiresIn: "30m" },
    );
    const safeUser = buildAuthUserPayload(foundUser);
    console.log("User successfully sign in");
    return res.status(200).json({
      message: "User successfully signin",
      ...safeUser,
      user: safeUser,
      subscriptionTier: getRepTier(),
      token,
    });
  } catch (error) {
    console.log("Error during signin", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const updateProfileSettings = async (req, res) => {
  const userId = req.user._id;
  const { email, department, phoneNumber, level } = req.body;

  if (!email || !department || !phoneNumber || !level) {
    return res.status(400).json({ message: "All input fields are required" });
  }

  try {
    const userDetail = await User.findById(userId);
    if (!userDetail) {
      return res.status(404).json({ message: "User not found" });
    }

    // Full name and matric number are immutable after registration
    userDetail.email = String(email).trim().toLowerCase();
    userDetail.department = String(department).trim();
    userDetail.phoneNumber = String(phoneNumber).trim();
    userDetail.level = String(level).trim();

    await userDetail.save();
    return res.status(200).json({
      message: "User details successfully updated",
      user: buildAuthUserPayload(userDetail),
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const requestPinReset = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ message: "Email is required." });
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found with the provided email." });
    }

    const generatedOTP = Math.floor(100000 + Math.random() * 900000).toString();
    const otpStored = await setJson(
      getPinResetOtpKey(generatedOTP),
      { email: user.email },
      PIN_RESET_OTP_TTL_SECONDS
    );
    if (!otpStored) {
      return res.status(503).json({
        message: "PIN reset is temporarily unavailable. Please try again later.",
      });
    }

    await sendPinResetEmail(user.email, user.fullName, generatedOTP);
    console.log(`OTP sent to ${user.email}`);

    res.status(200).json({ message: "If an account with this email exists, a PIN reset code has been sent." });

  } catch (error) {
    console.error("Error during requestPinReset:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const requestPinResetByEmail = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ message: "Email is required." });
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      console.log(`PIN reset request for non-existent email: ${email}`);
      return res.status(200).json({
        message: "If an account with this email exists, a PIN reset code has been sent.",
      });
    }

    const generatedOTP = Math.floor(100000 + Math.random() * 900000).toString();
    const otpStored = await setJson(
      getPinResetOtpKey(generatedOTP),
      { email: user.email },
      PIN_RESET_OTP_TTL_SECONDS
    );
    if (!otpStored) {
      return res.status(503).json({
        message: "PIN reset is temporarily unavailable. Please try again later.",
      });
    }

    await sendPinResetEmail(user.email, user.fullName, generatedOTP);
    console.log(`PIN reset OTP sent to ${user.email}`);
    res.status(200).json({ message: "A PIN reset code has been sent to your registered email address." });
  } catch (error) {
    console.error("Error during requestPinResetByEmail:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const resetPinWithOTP = async (req, res) => {
  const { otp, newPin, confirmPin } = req.body;

  if (
    typeof otp !== "string" ||
    typeof newPin !== "string" ||
    typeof confirmPin !== "string"
  ) {
    return res.status(400).json({
      message: "OTP and PIN values must be strings.",
    });
  }

  if (!otp || !newPin || !confirmPin) {
    return res.status(400).json({ message: "All fields of the inputs are required." });
  }
  if (!isSixDigitPin(newPin) || !isSixDigitPin(confirmPin)) {
    return res.status(400).json({ message: "PIN must be exactly 6 digits." });
  }

  if (newPin !== confirmPin) {
    return res.status(400).json({ message: "New PIN and confirm PIN do not match." });
  }

  try {
    const cachedOtp = await getJson(getPinResetOtpKey(otp));
    const user = cachedOtp ? await User.findOne({ email: cachedOtp.email }) : null;

    if (!user) {
      return res.status(400).json({ message: "Invalid or expired OTP." });
    }

    const salt = await bcrypt.genSalt(10);
    user.pin = await bcrypt.hash(newPin, salt);

    await user.save();
    res.status(200).json({
      message: "Your PIN has been successfully reset.",
    });

  } catch (error) {
    console.error("Error during resetPinWithOTP:", error);
    if (res.headersSent) {
      return;
    }

    res.status(500).json({ message: "Internal Server Error" });
  }
};

const resetPasswordSetting = async (req, res) => {
  const matricNumber = req.user.matricNumber;
  const { currentPin, newPin, confirmNewPin } = req.body;

  if (!currentPin || !newPin || !confirmNewPin) {
    return res.status(400).json({ message: "All input fields are required" });
  }
  if (!isSixDigitPin(currentPin) || !isSixDigitPin(newPin) || !isSixDigitPin(confirmNewPin)) {
    return res.status(400).json({ message: "PIN must be exactly 6 digits" });
  }

  if (newPin !== confirmNewPin) {
    return res.status(400).json({ message: "New PIN and confirm PIN do not match." });
  }

  try {
    const userDetails = await User.findOne({ matricNumber });

    const isMatch = await bcrypt.compare(currentPin, userDetails.pin);
    if (!isMatch) {
      console.log("Current pin does not match the original pin");
      return res.status(404).json({
        status: false,
        message: "Current pin does not correlate with the original pin",
      });
    }

    const salt = await bcrypt.genSalt(10);
    userDetails.pin = await bcrypt.hash(newPin, salt);

    await userDetails.save();
    res.status(200).json({ message: "PIN has been reset successfully." });
  } catch (error) {
    console.log("Error during resetPasswordSetting", error);
    res.status(500).json({
      message: "Internal Server Error",
      details: "Failed to retrieve user pin",
    });
  }
};

const getUserProfile = async (req, res) => {
  try {
    const paidTransactions = await Transaction.find({
      student: req.user._id,
      status: { $in: ["SUCCESS", "PAID"] },
    })
      .select("amount")
      .lean();

    const totalSpent = paidTransactions.reduce(
      (total, transaction) => total + Number(transaction.amount || 0),
      0,
    );

    const safeUser = buildAuthUserPayload(req.user);

    res.status(200).json({
      ...req.user.toObject(),
      ...safeUser,
      user: safeUser,
      subscriptionTier: getRepTier(),
      purchasedManuals: paidTransactions.length,
      totalSpent: `₦${totalSpent.toLocaleString("en-NG")}`,
      keycodesIssued: paidTransactions.length,
    });
  } catch (error) {
    console.error("Error fetching user profile:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const completeTour = async (req, res) => {
  const { role } = req.body || {};
  if (!TOUR_ROLES.has(role)) {
    return res.status(400).json({ success: false, message: "Invalid tour role" });
  }

  try {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { [`completedTours.${role}`]: true } },
    );
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Error completing user tour:", error);
    return res.status(500).json({ success: false, message: "Failed to complete tour" });
  }
};

const hashRepInviteToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const createInviteError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const normalizeInvitePhone = (phoneNumber) => {
  const digits = String(phoneNumber || "").replace(/\D/g, "");
  if (digits.startsWith("234")) {
    return `0${digits.slice(3).replace(/^0/, "")}`;
  }
  return digits;
};

const verifyRepInviteToken = async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const rawToken = String(req.params.token || "");
    if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
      return res.status(200).json({ valid: false });
    }

    const tokenHash = hashRepInviteToken(rawToken);
    const now = new Date();
    const invite = await RepInvite.findOne({
      tokenHash,
      status: "pending",
      expiresAt: { $gt: now },
    }).lean();

    if (!invite) {
      await RepInvite.updateOne(
        { tokenHash, status: "pending", expiresAt: { $lte: now } },
        { $set: { status: "expired", rawToken: null } },
      );
      return res.status(200).json({
        valid: false,
        message: "This invitation link has expired or has already been used.",
      });
    }

    const [emailUser, matricUser] = await Promise.all([
      User.findOne({ email: invite.email }).select("_id").lean(),
      User.findOne({ matricNumber: invite.matricNumber }).select("_id").lean(),
    ]);

    return res.status(200).json({
      valid: true,
      fullName: invite.fullName,
      matricNumber: invite.matricNumber,
      email: invite.email,
      department: invite.department,
      level: invite.level,
      accountExists: Boolean(emailUser || matricUser),
    });
  } catch (error) {
    console.error("[Auth verifyRepInviteToken]", error);
    return res.status(500).json({
      valid: false,
      message: "Unable to verify this invitation right now.",
    });
  }
};

const acceptRepInvite = async (req, res) => {
  const rawToken = String(req.body?.token || "");
  if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
    return res.status(400).json({ message: "A valid invitation token is required." });
  }

  const pin = String(req.body?.pin || "");
  const phoneNumber = normalizeInvitePhone(req.body?.phoneNumber);
  let session;
  let acceptedUser;
  let createdAccount = false;

  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      acceptedUser = undefined;
      createdAccount = false;
      const now = new Date();
      const invite = await RepInvite.findOneAndUpdate(
        {
          tokenHash: hashRepInviteToken(rawToken),
          status: "pending",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "accepted",
            acceptedAt: now,
            rawToken: null,
          },
        },
        { new: true, session },
      );

      if (!invite) {
        throw createInviteError(
          410,
          "This invitation link has expired or has already been used.",
        );
      }

      const emailUser = await User.findOne({ email: invite.email }).session(
        session,
      );
      const matricUser = await User.findOne({
        matricNumber: invite.matricNumber,
      }).session(session);

      if (
        emailUser &&
        matricUser &&
        String(emailUser._id) !== String(matricUser._id)
      ) {
        throw createInviteError(
          409,
          "The invited email and matric number belong to different accounts. Contact your Super Rep.",
        );
      }

      const existingUser = emailUser || matricUser;
      if (existingUser) {
        if (!req.user) {
          throw createInviteError(
            401,
            "Sign in to your existing DMDAS account before accepting this invitation.",
          );
        }
        if (String(req.user._id) !== String(existingUser._id)) {
          throw createInviteError(
            403,
            "Sign in with the account matching this invitation.",
          );
        }
        if (["admin", "super_rep", "superRep"].includes(existingUser.role)) {
          throw createInviteError(
            409,
            "This account cannot be changed to a Course Rep account.",
          );
        }
        if (
          existingUser.role === "rep" &&
          existingUser.repApprovalStatus === "suspended"
        ) {
          throw createInviteError(
            403,
            "This Course Rep account is suspended by an Admin and cannot be reactivated with an invitation.",
          );
        }

        existingUser.role = "rep";
        existingUser.repApprovalStatus = "approved";
        existingUser.isRepApproved = true;
        existingUser.repUpgradeStatus = "approved";
        existingUser.department = invite.department;
        existingUser.level = invite.level;
        existingUser.approvedBy = invite.invitedBy;
        await existingUser.save({ session });
        acceptedUser = existingUser;
      } else {
        if (req.user) {
          throw createInviteError(
            409,
            "This invitation does not match the signed-in account.",
          );
        }
        if (req.body?.acceptedTerms !== true) {
          throw createInviteError(
            400,
            "You must accept the Terms & Conditions and Privacy Policy.",
          );
        }
        if (!/^\d{6}$/.test(pin)) {
          throw createInviteError(400, "PIN must be exactly 6 digits.");
        }
        if (!/^0\d{10}$/.test(phoneNumber)) {
          throw createInviteError(
            400,
            "Enter a valid Nigerian phone number (e.g., 08123456789).",
          );
        }
        const hashedPin = await bcrypt.hash(pin, await bcrypt.genSalt(10));
        acceptedUser = new User({
          fullName: invite.fullName,
          email: invite.email,
          matricNumber: invite.matricNumber,
          department: invite.department,
          level: invite.level,
          phoneNumber,
          pin: hashedPin,
          role: "rep",
          repApprovalStatus: "approved",
          isRepApproved: true,
          repUpgradeStatus: "approved",
          approvedBy: invite.invitedBy,
          termsAccepted: true,
          termsAcceptedAt: now,
          termsVersion: "2026-12-03",
          subscriptionTier: getRepTier(),
        });
        await acceptedUser.save({ session });
        createdAccount = true;
      }

      invite.acceptedBy = acceptedUser._id;
      await invite.save({ session });
      await Notification.create(
        [
          {
            user: invite.invitedBy,
            title: "Course Rep invitation accepted",
            message: `${invite.fullName} (${invite.matricNumber}) accepted your Course Rep invitation.`,
            type: "rep_invite_accepted",
          },
        ],
        { session },
      );
    });

    const token = jwt.sign(
      {
        id: acceptedUser._id,
        matricNumber: acceptedUser.matricNumber,
        role: acceptedUser.role,
      },
      jwtSecretKey,
      { expiresIn: "30m" },
    );
    const safeUser = buildAuthUserPayload(acceptedUser);
    return res.status(createdAccount ? 201 : 200).json({
      success: true,
      message: "Course Rep invitation accepted.",
      ...safeUser,
      user: safeUser,
      token,
    });
  } catch (error) {
    console.error("[Auth acceptRepInvite]", error);
    const statusCode =
      error.statusCode || (error.code === 11000 ? 409 : 500);
    return res.status(statusCode).json({
      success: false,
      message:
        error.statusCode || error.code === 11000
          ? error.message
          : "Unable to accept this invitation.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

module.exports = {
  userSignup,
  userSignin,
  updateProfileSettings,
  requestPinReset,
  requestPinResetByEmail,
  resetPinWithOTP,
  resetPasswordSetting,
  getUserProfile,
  completeTour,
  verifyRepInviteToken,
  acceptRepInvite,
};
