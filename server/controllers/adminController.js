const crypto = require("crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const SuperRepInvite = require("../models/SuperRepInvite");
const { getOrCreateSystemConfig } = require("../models/SystemConfig");
const { getRepTier } = require("../util/tier");
const { uploadBufferToCloudinary } = require("../utils/cloudinaryUpload");
const { sendSuperRepInviteEmail } = require("../utils/mailer");
const { formatSafeUser } = require("./verificationController");

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * POST /api/admin/invite-super-rep
 * Creates a 48-hour Super Rep onboarding invite and sends a link via Gmail SMTP.
 */
const inviteSuperRep = async (req, res) => {
  try {
    const fullName =
      typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const department =
      typeof req.body?.department === "string"
        ? req.body.department.trim()
        : "";
    const institution =
      typeof req.body?.institution === "string" && req.body.institution.trim()
        ? req.body.institution.trim()
        : "LAUTECH";

    if (!fullName || !email || !department) {
      return res.status(400).json({
        success: false,
        message: "Full name, email, and department are required.",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    const existingUser = await User.findOne({ email }).select("_id role");
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const invite = await SuperRepInvite.create({
      email,
      fullName,
      department,
      institution,
      token,
      expiresAt,
      used: false,
      invitedBy: req.user._id,
    });

    const frontendBase = (process.env.FRONTEND_URL || "http://localhost:3000").replace(
      /\/+$/,
      ""
    );
    const inviteUrl = `${frontendBase}/super-rep-invite?token=${token}`;

    await sendSuperRepInviteEmail({
      email,
      fullName,
      department,
      institution,
      inviteUrl,
    });

    return res.status(201).json({
      success: true,
      message: `Super Rep invitation sent to ${email}.`,
      invite: {
        id: invite._id,
        fullName: invite.fullName,
        email: invite.email,
        department: invite.department,
        institution: invite.institution,
        expiresAt: invite.expiresAt,
      },
    });
  } catch (error) {
    console.error("inviteSuperRep error:", error);
    return res.status(500).json({
      success: false,
      message:
        error?.message && error.message.includes("RESEND_API_KEY")
          ? "Email delivery service is not configured yet on the server."
          : "Unable to send Super Rep invite.",
    });
  }
};

/**
 * GET /api/auth/super-rep-invite/:token
 * Validates an invite token before onboarding.
 */
const validateSuperRepInvite = async (req, res) => {
  try {
    const token =
      typeof req.params?.token === "string" ? req.params.token.trim() : "";

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Invitation token is required.",
      });
    }

    const invite = await SuperRepInvite.findOne({ token }).lean();
    if (!invite) {
      return res.status(404).json({
        success: false,
        message: "Invitation link is invalid.",
      });
    }

    if (invite.used) {
      return res.status(410).json({
        success: false,
        message: "This invitation has already been used.",
      });
    }

    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      return res.status(410).json({
        success: false,
        message: "This invitation link has expired.",
      });
    }

    return res.status(200).json({
      success: true,
      invite: {
        fullName: invite.fullName,
        email: invite.email,
        department: invite.department,
        institution: invite.institution,
        expiresAt: invite.expiresAt,
      },
    });
  } catch (error) {
    console.error("validateSuperRepInvite error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to validate invitation token.",
    });
  }
};

/**
 * POST /api/auth/super-rep-invite/complete
 * Completes Super Rep onboarding with password + live face capture image,
 * creating the user directly as verified `super_rep`.
 */
const completeSuperRepInvite = async (req, res) => {
  try {
    const token =
      typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const rawSecret =
      typeof req.body?.password === "string"
        ? req.body.password
        : typeof req.body?.pin === "string"
        ? req.body.pin
        : "";

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Invitation token is required.",
      });
    }

    if (!rawSecret || rawSecret.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password or security PIN must be at least 6 characters.",
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "A live face capture image is required to complete onboarding.",
      });
    }

    const invite = await SuperRepInvite.findOne({ token });
    if (!invite) {
      return res.status(404).json({
        success: false,
        message: "Invitation token is invalid.",
      });
    }

    if (invite.used) {
      return res.status(410).json({
        success: false,
        message: "This invitation has already been used.",
      });
    }

    if (invite.expiresAt.getTime() < Date.now()) {
      return res.status(410).json({
        success: false,
        message: "This invitation link has expired.",
      });
    }

    const existingUser = await User.findOne({ email: invite.email }).select(
      "_id"
    );
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this invited email already exists.",
      });
    }

    const faceCaptureUrl = await uploadBufferToCloudinary(
      req.file.buffer,
      "dmdas/face-captures"
    );

    const hashedSecret = await bcrypt.hash(rawSecret, 10);
    const optionalMatric =
      typeof req.body?.matricNumber === "string" && req.body.matricNumber.trim()
        ? req.body.matricNumber.trim().toUpperCase()
        : undefined;
    const optionalPhone =
      typeof req.body?.phoneNumber === "string" && req.body.phoneNumber.trim()
        ? req.body.phoneNumber.trim()
        : null;
    const optionalLevel =
      typeof req.body?.level === "string" &&
      ["100", "200", "300", "400", "500"].includes(req.body.level.trim())
        ? req.body.level.trim()
        : undefined;

    const user = await User.create({
      fullName: invite.fullName,
      email: invite.email,
      ...(optionalMatric ? { matricNumber: optionalMatric } : {}),
      insitution: invite.institution || "LAUTECH",
      department: invite.department,
      phoneNumber: optionalPhone,
      ...(optionalLevel ? { level: optionalLevel } : {}),
      pin: hashedSecret,
      role: "super_rep",
      verificationMethod: null,
      verificationStatus: "verified",
      faceCaptureUrl,
      approvedBy: invite.invitedBy,
      subscriptionTier: getRepTier(),
    });

    invite.used = true;
    await invite.save();

    const authToken = jwt.sign(
      {
        id: user._id,
        email: user.email,
        role: user.role,
        ...(user.matricNumber ? { matricNumber: user.matricNumber } : {}),
      },
      process.env.jwtSecretKey,
      { expiresIn: "30m" }
    );

    return res.status(201).json({
      success: true,
      message: "Super Rep account activated successfully.",
      token: authToken,
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("completeSuperRepInvite error:", error);
    return res.status(500).json({
      success: false,
      message: error?.message || "Unable to complete Super Rep onboarding.",
    });
  }
};

/**
 * GET /api/config/matric-years
 */
const getMatricYearsConfig = async (_req, res) => {
  try {
    const config = await getOrCreateSystemConfig();
    return res.status(200).json({
      success: true,
      config: {
        minMatricYear: config.minMatricYear,
        maxMatricYear: config.maxMatricYear,
        updatedBy: config.updatedBy,
        updatedAt: config.updatedAt,
      },
    });
  } catch (error) {
    console.error("getMatricYearsConfig error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load matric year configuration.",
    });
  }
};

/**
 * PATCH /api/config/matric-years
 */
const updateMatricYearsConfig = async (req, res) => {
  try {
    const config = await getOrCreateSystemConfig();

    const nextMin =
      req.body?.minMatricYear !== undefined
        ? Number(req.body.minMatricYear)
        : config.minMatricYear;
    const nextMax =
      req.body?.maxMatricYear !== undefined
        ? Number(req.body.maxMatricYear)
        : config.maxMatricYear;

    if (
      !Number.isInteger(nextMin) ||
      !Number.isInteger(nextMax) ||
      nextMin < 1990 ||
      nextMax > 2100 ||
      nextMin > nextMax
    ) {
      return res.status(400).json({
        success: false,
        message:
          "minMatricYear and maxMatricYear must be valid integer years with minMatricYear <= maxMatricYear.",
      });
    }

    config.minMatricYear = nextMin;
    config.maxMatricYear = nextMax;
    config.updatedBy = req.user._id;
    await config.save();

    return res.status(200).json({
      success: true,
      message: "Matriculation year bounds updated successfully.",
      config: {
        minMatricYear: config.minMatricYear,
        maxMatricYear: config.maxMatricYear,
        updatedBy: config.updatedBy,
        updatedAt: config.updatedAt,
      },
    });
  } catch (error) {
    console.error("updateMatricYearsConfig error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update matric year configuration.",
    });
  }
};

module.exports = {
  inviteSuperRep,
  validateSuperRepInvite,
  completeSuperRepInvite,
  getMatricYearsConfig,
  updateMatricYearsConfig,
};
