const User = require("../models/user.model");
const { formatSafeUser } = require("./verificationController");

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeCourseCodes(courseCodes) {
  const list = Array.isArray(courseCodes)
    ? courseCodes
    : typeof courseCodes === "string"
    ? courseCodes.split(",")
    : [];

  return Array.from(
    new Set(
      list
        .map((code) => String(code || "").trim().toUpperCase())
        .filter(Boolean)
    )
  );
}

/**
 * POST /api/student/request-rep-upgrade
 * Allows only verified students (with completed live face capture) to submit
 * a Course Representative upgrade application.
 */
const requestRepUpgrade = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Student account not found.",
      });
    }

    if (user.verificationStatus !== "verified" || !user.faceCaptureUrl) {
      return res.status(403).json({
        success: false,
        message:
          "Only verified students with a completed live face capture can apply to become a Course Rep.",
      });
    }

    if (user.repUpgradeStatus === "pending") {
      return res.status(409).json({
        success: false,
        message: "You already have a pending Course Rep upgrade request.",
      });
    }

    const courseCodes = normalizeCourseCodes(req.body?.courseCodes);
    const level =
      typeof req.body?.level === "string" && req.body.level.trim()
        ? req.body.level.trim()
        : user.level || "";
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

    if (courseCodes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please specify at least one course code you represent.",
      });
    }

    if (!level) {
      return res.status(400).json({
        success: false,
        message: "Academic level is required.",
      });
    }

    if (reason.length < 10) {
      return res.status(400).json({
        success: false,
        message: "Please provide a brief reason (at least 10 characters).",
      });
    }

    user.repRequestDetails = {
      courseCodes,
      level,
      reason,
    };
    user.repUpgradeStatus = "pending";
    user.approvedBy = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Course Rep upgrade request submitted for Super Rep approval.",
      repUpgradeStatus: user.repUpgradeStatus,
      user: formatSafeUser(user),
    });
  } catch (error) {
    console.error("requestRepUpgrade error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit Course Rep upgrade request.",
    });
  }
};

/**
 * GET /api/super-rep/rep-requests
 * Lists pending Course Rep upgrade requests and pending ID card verifications
 * scoped to the Super Rep's department (or filtered for Admins).
 */
const getRepRequests = async (req, res) => {
  try {
    const isAdminUser = req.user.role === "admin";
    const scopedDepartment = isAdminUser
      ? typeof req.query.department === "string"
        ? req.query.department.trim()
        : ""
      : String(req.user.department || "").trim();

    if (!isAdminUser && !scopedDepartment) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile does not specify a department.",
      });
    }

    const departmentFilter = scopedDepartment
      ? {
          department: {
            $regex: `^${escapeRegex(scopedDepartment)}$`,
            $options: "i",
          },
        }
      : {};

    const projection =
      "fullName email matricNumber schoolEmail department level phoneNumber role verificationMethod verificationStatus idCardUrl faceCaptureUrl repUpgradeStatus repRequestDetails createdAt updatedAt";

    const [repRequests, idCardVerifications] = await Promise.all([
      User.find({
        ...departmentFilter,
        repUpgradeStatus: "pending",
      })
        .select(projection)
        .sort({ updatedAt: -1 })
        .lean(),
      User.find({
        ...departmentFilter,
        verificationStatus: "pending_review",
      })
        .select(projection)
        .sort({ updatedAt: -1 })
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      department: scopedDepartment || "ALL",
      repRequests,
      idCardVerifications,
    });
  } catch (error) {
    console.error("getRepRequests error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load pending Course Rep requests.",
    });
  }
};

/**
 * PATCH /api/super-rep/rep-requests/:userId
 * Approves or rejects a student's pending Course Rep upgrade (or pending ID Card verification).
 */
const reviewRepRequest = async (req, res) => {
  try {
    const { userId } = req.params;
    const action =
      typeof req.body?.action === "string"
        ? req.body.action.trim().toLowerCase()
        : "";
    const reviewType =
      typeof req.body?.type === "string"
        ? req.body.type.trim().toLowerCase()
        : "";

    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be either "approve" or "reject".',
      });
    }

    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: "Student account not found.",
      });
    }

    if (req.user.role !== "admin") {
      const reviewerDept = String(req.user.department || "").trim().toLowerCase();
      const studentDept = String(targetUser.department || "").trim().toLowerCase();
      if (!reviewerDept || reviewerDept !== studentDept) {
        return res.status(403).json({
          success: false,
          message: "You can only review requests from your own department.",
        });
      }
    }

    const isIdCardReview =
      reviewType === "id_card" ||
      (targetUser.repUpgradeStatus !== "pending" &&
        targetUser.verificationStatus === "pending_review");

    if (isIdCardReview) {
      targetUser.verificationStatus =
        action === "approve" ? "verified" : "rejected";
      targetUser.approvedBy = req.user._id;
      await targetUser.save();

      return res.status(200).json({
        success: true,
        message:
          action === "approve"
            ? "Student ID Card verification approved."
            : "Student ID Card verification rejected.",
        user: formatSafeUser(targetUser),
      });
    }

    if (targetUser.repUpgradeStatus !== "pending") {
      return res.status(400).json({
        success: false,
        message: "This user does not have a pending Course Rep upgrade request.",
      });
    }

    if (action === "approve") {
      targetUser.role = "rep";
      targetUser.repUpgradeStatus = "approved";
      targetUser.approvedBy = req.user._id;
    } else {
      targetUser.repUpgradeStatus = "rejected";
      targetUser.approvedBy = req.user._id;
    }

    await targetUser.save();

    return res.status(200).json({
      success: true,
      message:
        action === "approve"
          ? "Course Rep upgrade request approved."
          : "Course Rep upgrade request rejected.",
      user: formatSafeUser(targetUser),
    });
  } catch (error) {
    console.error("reviewRepRequest error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to process review decision.",
    });
  }
};

module.exports = {
  requestRepUpgrade,
  getRepRequests,
  reviewRepRequest,
};
