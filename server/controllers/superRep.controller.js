const mongoose = require("mongoose");
const User = require("../models/user.model");
const Manual = require("../models/manual.model");
const Transaction = require("../models/transaction.model");
const Dispute = require("../models/dispute.model");
const {
  invalidateManualCatalog,
  invalidateRepPortal,
} = require("../util/redis");

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDepartmentRegex(department) {
  const trimmed = String(department || "").trim();
  if (!trimmed) return null;
  return new RegExp(`^\\s*${escapeRegex(trimmed)}\\s*$`, "i");
}

function normalizeLevel(level) {
  const match = String(level || "").trim().match(/\d+/);
  return match ? match[0] : "";
}

function buildLevelRegex(level) {
  const normalized = normalizeLevel(level);
  if (!normalized) return null;
  return new RegExp(`^\\s*${normalized}\\s*(?:L(?:evel)?)?\\s*$`, "i");
}

function isSameLevel(levelA, levelB) {
  const normalizedA = normalizeLevel(levelA);
  const normalizedB = normalizeLevel(levelB);
  return Boolean(normalizedA && normalizedB && normalizedA === normalizedB);
}

function resolveScopedDepartment(req) {
  const isAdmin = req.user?.role === "admin";
  if (isAdmin && typeof req.query?.department === "string" && req.query.department.trim()) {
    return req.query.department.trim();
  }
  return String(req.user?.department || "").trim();
}

function resolveScopedLevel(req) {
  const isAdmin = req.user?.role === "admin";
  if (isAdmin && typeof req.query?.level === "string" && req.query.level.trim()) {
    return req.query.level.trim();
  }
  return String(req.user?.level || "").trim();
}

function isSameDepartment(deptA, deptB) {
  const normalizedA = String(deptA || "").trim().toLowerCase();
  const normalizedB = String(deptB || "").trim().toLowerCase();
  return Boolean(normalizedA && normalizedB && normalizedA === normalizedB);
}

function isTxCollected(tx) {
  return Boolean(
    tx?.isPhysicalCollected ||
      tx?.isRedeemed ||
      tx?.collectionStatus === "collected" ||
      tx?.dispatchStatus === "CLAIMED"
  );
}

async function getDepartmentRepIds(department, level) {
  const deptRegex = buildDepartmentRegex(department);
  const levelRegex = buildLevelRegex(level);
  const query = {
    ...(deptRegex ? { department: deptRegex } : {}),
    ...(levelRegex ? { level: levelRegex } : {}),
    role: { $in: ["rep", "superRep", "super_rep"] },
  };

  const reps = await User.find(query).select("_id fullName level department").lean();
  return reps;
}

async function getDepartmentManualDocs(department, level, repIds) {
  const deptRegex = buildDepartmentRegex(department);
  const levelRegex = buildLevelRegex(level);
  const conditions = [];
  if (repIds.length > 0) {
    conditions.push({ addedBy: { $in: repIds } });
  }
  if (deptRegex || levelRegex) {
    conditions.push({
      ...(deptRegex ? { department: deptRegex } : {}),
      ...(levelRegex ? { level: levelRegex } : {}),
    });
  }
  if (conditions.length === 0) {
    return [];
  }

  const manuals = await Manual.find({ $or: conditions })
    .populate(
      "addedBy",
      "fullName level department matricNumber email repApprovalStatus"
    )
    .sort({ createdAt: -1 })
    .lean();

  return manuals.filter((manual) => {
    const ownerDepartment = manual.addedBy?.department;
    const ownerLevel = manual.addedBy?.level;
    const manualDepartment = manual.department || ownerDepartment;
    const manualLevel = manual.level || ownerLevel;
    return (
      (!department ||
        (isSameDepartment(ownerDepartment, department) &&
          isSameDepartment(manualDepartment, department))) &&
      (!level ||
        (isSameLevel(ownerLevel, level) && isSameLevel(manualLevel, level)))
    );
  });
}

/**
 * GET /api/super-rep/overview
 */
const getDepartmentOverview = async (req, res) => {
  try {
    const department = resolveScopedDepartment(req);
    const level = resolveScopedLevel(req);
    const isAdmin = req.user?.role === "admin";

    if (!isAdmin && (!department || !level)) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile must specify a department and level.",
      });
    }

    const deptRegex = buildDepartmentRegex(department);
    const levelRegex = buildLevelRegex(level);
    const deptUserFilter = {
      ...(deptRegex ? { department: deptRegex } : {}),
      ...(levelRegex ? { level: levelRegex } : {}),
    };

    const [deptReps, upgradeRequestsCount, deptRepActors] = await Promise.all([
      User.find({ ...deptUserFilter, role: "rep" })
        .select(
          "fullName matricNumber level department verificationStatus faceCaptureUrl repApprovalStatus createdAt"
        )
        .sort({ createdAt: -1 })
        .lean(),
      User.countDocuments({ ...deptUserFilter, repUpgradeStatus: "pending" }),
      getDepartmentRepIds(department, level),
    ]);
    const repIds = deptRepActors.map((rep) => rep._id);
    const disputeScope = {
      ...(deptRegex ? { department: deptRegex } : {}),
      rep: { $in: repIds },
      status: "open",
    };
    const [openDisputes, openDisputesCount] = await Promise.all([
      Dispute.find(disputeScope)
        .populate("student", "fullName matricNumber")
        .populate("manual", "courseCode courseTitle")
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      Dispute.countDocuments(disputeScope),
    ]);

    const verifiedRepsCount = deptReps.filter(
      (rep) => rep.verificationStatus === "verified" && Boolean(rep.faceCaptureUrl)
    ).length;

    const pendingRepsList = deptReps.filter(
      (rep) => (rep.repApprovalStatus || "approved") === "pending"
    );
    const pendingRepsCount = pendingRepsList.length + upgradeRequestsCount;

    const deptManuals = await getDepartmentManualDocs(department, level, repIds);

    const activeManualsCount = deptManuals.filter(
      (manual) =>
        manual.isAvailable !== false &&
        manual.isPaused !== true &&
        manual.status !== "paused"
    ).length;

    const manualIds = deptManuals.map((manual) => manual._id);
    const paidTransactions =
      manualIds.length > 0
        ? await Transaction.find({
            manual: { $in: manualIds },
            $or: [{ status: { $in: ["SUCCESS", "PAID"] } }, { paymentStatus: "paid" }],
          })
            .select("manual status paymentStatus collectionStatus dispatchStatus isPhysicalCollected isRedeemed")
            .lean()
        : [];

    const statsByManualId = new Map();
    let totalCollectedItems = 0;

    for (const tx of paidTransactions) {
      const key = String(tx.manual);
      const current = statsByManualId.get(key) || { paidCount: 0, collectedCount: 0 };
      current.paidCount += 1;
      if (isTxCollected(tx)) {
        current.collectedCount += 1;
        totalCollectedItems += 1;
      }
      statsByManualId.set(key, current);
    }

    const totalPaidOrders = paidTransactions.length;
    const collectionRate =
      totalPaidOrders > 0
        ? Math.round((totalCollectedItems / totalPaidOrders) * 100)
        : 0;

    const courseProgress = deptManuals.map((manual) => {
      const counts = statsByManualId.get(String(manual._id)) || {
        paidCount: 0,
        collectedCount: 0,
      };
      const rate =
        counts.paidCount > 0
          ? Math.round((counts.collectedCount / counts.paidCount) * 100)
          : 0;
      const isPaused = manual.isPaused === true || manual.status === "paused";
      return {
        manualId: String(manual._id),
        courseCode: manual.courseCode,
        title: manual.courseTitle,
        repName: manual.addedBy?.fullName || "Course Rep",
        level: manual.level || manual.addedBy?.level || "",
        isPaused,
        paidCount: counts.paidCount,
        collectedCount: counts.collectedCount,
        collectionRate: rate,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Department overview fetched successfully.",
      data: {
        department: department || "ALL",
        level: level || "",
        verifiedRepsCount,
        pendingRepsCount,
        activeManualsCount,
        totalPaidOrders,
        totalCollectedItems,
        collectionRate,
        openDisputesCount,
        courseProgress,
        pendingReps: pendingRepsList.slice(0, 10).map((rep) => ({
          id: String(rep._id),
          fullName: rep.fullName,
          matricNumber: rep.matricNumber || "",
          level: rep.level || "",
          isVerified:
            rep.verificationStatus === "verified" && Boolean(rep.faceCaptureUrl),
          repApprovalStatus: rep.repApprovalStatus || "approved",
          createdAt: rep.createdAt,
        })),
        recentOpenDisputes: openDisputes.map((d) => ({
          id: String(d._id),
          reason: d.reason,
          status: d.status,
          studentName: d.student?.fullName || "Student",
          matricNumber: d.student?.matricNumber || "",
          courseCode: d.manual?.courseCode || "",
          createdAt: d.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("[SuperRep getDepartmentOverview]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load departmental overview.",
    });
  }
};

/**
 * GET /api/super-rep/reps
 */
const getDepartmentReps = async (req, res) => {
  try {
    const department = resolveScopedDepartment(req);
    const level = resolveScopedLevel(req);
    const isAdmin = req.user?.role === "admin";

    if (!isAdmin && (!department || !level)) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile must specify a department and level.",
      });
    }

    const deptRegex = buildDepartmentRegex(department);
    const levelRegex = buildLevelRegex(level);
    const reps = await User.find({
      ...(deptRegex ? { department: deptRegex } : {}),
      ...(levelRegex ? { level: levelRegex } : {}),
      role: "rep",
    })
      .select(
        "fullName email matricNumber department level phoneNumber verificationStatus faceCaptureUrl repApprovalStatus settlementAccount.accountNumber settlementAccount.isVerified createdAt updatedAt"
      )
      .sort({ createdAt: -1 })
      .lean();

    const repIds = reps.map((rep) => rep._id);
    const manualCounts =
      repIds.length > 0
        ? await Manual.aggregate([
            { $match: { addedBy: { $in: repIds } } },
            { $group: { _id: "$addedBy", total: { $sum: 1 } } },
          ])
        : [];

    const countMap = new Map(
      manualCounts.map((row) => [String(row._id), Number(row.total || 0)])
    );

    const formatted = reps.map((rep) => ({
      id: String(rep._id),
      fullName: rep.fullName,
      email: rep.email,
      matricNumber: rep.matricNumber || "",
      department: rep.department,
      level: rep.level || "",
      phoneNumber: rep.phoneNumber || "",
      faceCaptureUrl: rep.faceCaptureUrl || null,
      isVerified:
        rep.verificationStatus === "verified" && Boolean(rep.faceCaptureUrl),
      verificationStatus: rep.verificationStatus || "unverified",
      repApprovalStatus: rep.repApprovalStatus || "approved",
      bankLinked: Boolean(rep.settlementAccount?.accountNumber),
      bankVerified: Boolean(rep.settlementAccount?.isVerified),
      manualsCount: countMap.get(String(rep._id)) || 0,
      createdAt: rep.createdAt,
    }));

    return res.status(200).json({
      success: true,
      message: "Department Course Reps loaded successfully.",
      data: formatted,
    });
  } catch (error) {
    console.error("[SuperRep getDepartmentReps]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load Course Representatives.",
    });
  }
};

/**
 * PATCH /api/super-rep/reps/:repId/status
 */
const updateRepStatus = async (req, res) => {
  try {
    const { repId } = req.params;
    const nextStatus = String(req.body?.repApprovalStatus || "")
      .trim()
      .toLowerCase();

    if (!mongoose.isValidObjectId(repId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Course Rep identifier.",
      });
    }

    if (!["approved", "suspended", "pending"].includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        message: 'repApprovalStatus must be "approved", "suspended", or "pending".',
      });
    }

    const repUser = await User.findById(repId).select(
      "-pin -withdrawalLockToken -withdrawalLockExpiresAt"
    );

    if (!repUser || repUser.role !== "rep") {
      return res.status(404).json({
        success: false,
        message: "Course Representative account not found.",
      });
    }

    if (
      req.user.role !== "admin" &&
      (!isSameDepartment(req.user.department, repUser.department) ||
        !isSameLevel(req.user.level, repUser.level))
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only manage Course Reps within your department and level.",
      });
    }

    repUser.repApprovalStatus = nextStatus;
    repUser.approvedBy = req.user._id;
    await repUser.save();

    return res.status(200).json({
      success: true,
      message: `Course Rep status updated to ${nextStatus}.`,
      data: {
        id: String(repUser._id),
        fullName: repUser.fullName,
        matricNumber: repUser.matricNumber || "",
        department: repUser.department,
        level: repUser.level || "",
        repApprovalStatus: repUser.repApprovalStatus,
      },
    });
  } catch (error) {
    console.error("[SuperRep updateRepStatus]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update Course Rep status.",
    });
  }
};

/**
 * GET /api/super-rep/manuals
 */
const getDepartmentManuals = async (req, res) => {
  try {
    const department = resolveScopedDepartment(req);
    const level = resolveScopedLevel(req);
    const isAdmin = req.user?.role === "admin";

    if (!isAdmin && (!department || !level)) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile must specify a department and level.",
      });
    }

    const statusFilter =
      typeof req.query?.status === "string"
        ? req.query.status.trim().toLowerCase()
        : "";

    const repActors = await getDepartmentRepIds(department, level);
    const repIds = repActors.map((rep) => rep._id);
    const deptManuals = await getDepartmentManualDocs(department, level, repIds);

    const manualIds = deptManuals.map((m) => m._id);
    const paidTxs =
      manualIds.length > 0
        ? await Transaction.find({
            manual: { $in: manualIds },
            $or: [{ status: { $in: ["SUCCESS", "PAID"] } }, { paymentStatus: "paid" }],
          })
            .select("manual status paymentStatus collectionStatus dispatchStatus isPhysicalCollected isRedeemed")
            .lean()
        : [];

    const txCounts = new Map();
    for (const tx of paidTxs) {
      const key = String(tx.manual);
      const curr = txCounts.get(key) || { paidCount: 0, collectedCount: 0 };
      curr.paidCount += 1;
      if (isTxCollected(tx)) curr.collectedCount += 1;
      txCounts.set(key, curr);
    }

    let formatted = deptManuals.map((manual) => {
      const resolvedLevel = manual.level || manual.addedBy?.level || "";
      const paused = manual.isPaused === true || manual.status === "paused";
      const counts = txCounts.get(String(manual._id)) || {
        paidCount: 0,
        collectedCount: 0,
      };
      return {
        id: String(manual._id),
        courseCode: manual.courseCode,
        courseTitle: manual.courseTitle,
        price: Number(manual.price || 0),
        semester: manual.semester,
        department: manual.department || manual.addedBy?.department || department,
        level: resolvedLevel,
        printedStock: Number(manual.printedStock || 0),
        claimedCount: counts.collectedCount || Number(manual.claimedCount || 0),
        paidCount: counts.paidCount,
        isAvailable: manual.isAvailable !== false && !paused,
        isPaused: paused,
        status: paused ? "paused" : "active",
        moderationReason: manual.moderationReason || "",
        moderatedAt: manual.moderatedAt || null,
        repName: manual.addedBy?.fullName || "Course Rep",
        repMatric: manual.addedBy?.matricNumber || "",
        repId: manual.addedBy?._id ? String(manual.addedBy._id) : "",
        createdAt: manual.createdAt,
      };
    });

    if (statusFilter === "paused") {
      formatted = formatted.filter((m) => m.isPaused);
    } else if (statusFilter === "active") {
      formatted = formatted.filter((m) => !m.isPaused);
    }

    return res.status(200).json({
      success: true,
      message: "Department manuals loaded successfully.",
      data: formatted,
    });
  } catch (error) {
    console.error("[SuperRep getDepartmentManuals]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load departmental manuals.",
    });
  }
};

/**
 * PATCH /api/super-rep/manuals/:manualId/moderation
 */
const moderateManual = async (req, res) => {
  try {
    const { manualId } = req.params;
    if (!mongoose.isValidObjectId(manualId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid manual ID.",
      });
    }

    const manual = await Manual.findById(manualId).populate(
      "addedBy",
      "department level fullName"
    );

    if (!manual) {
      return res.status(404).json({
        success: false,
        message: "Course manual not found.",
      });
    }

    const manualDepartment =
      manual.department || manual.addedBy?.department || "";
    const manualLevel = manual.level || manual.addedBy?.level || "";

    if (
      req.user.role !== "admin" &&
      (!isSameDepartment(req.user.department, manualDepartment) ||
        !isSameDepartment(req.user.department, manual.addedBy?.department) ||
        !isSameLevel(req.user.level, manual.addedBy?.level) ||
        !isSameLevel(req.user.level, manualLevel))
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only moderate manuals in your department and level.",
      });
    }

    const rawAction =
      typeof req.body?.action === "string"
        ? req.body.action.trim().toLowerCase()
        : "";
    const rawStatus =
      typeof req.body?.status === "string"
        ? req.body.status.trim().toLowerCase()
        : "";
    const moderationReason =
      typeof req.body?.moderationReason === "string"
        ? req.body.moderationReason.trim()
        : "";

    let shouldPause;
    if (rawAction === "pause" || rawStatus === "paused" || req.body?.isPaused === true) {
      shouldPause = true;
    } else if (
      rawAction === "restore" ||
      rawAction === "activate" ||
      rawStatus === "active" ||
      req.body?.isPaused === false
    ) {
      shouldPause = false;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Provide moderation status ("paused" or "active").',
      });
    }

    if (shouldPause && !moderationReason) {
      return res.status(400).json({
        success: false,
        message: "A moderation reason is required when pausing a manual listing.",
      });
    }

    manual.isPaused = shouldPause;
    manual.status = shouldPause ? "paused" : "active";
    manual.isAvailable = !shouldPause;
    manual.moderationReason = shouldPause
      ? moderationReason
      : moderationReason || "";
    manual.moderatedAt = new Date();
    manual.moderatedBy = req.user._id;
    await manual.save();

    await Promise.all([
      invalidateManualCatalog(),
      manual.addedBy?._id
        ? invalidateRepPortal(manual.addedBy._id)
        : Promise.resolve(),
    ]);

    return res.status(200).json({
      success: true,
      message: shouldPause
        ? `Manual ${manual.courseCode} has been paused from student checkout.`
        : `Manual ${manual.courseCode} has been restored to active listings.`,
      data: {
        id: String(manual._id),
        courseCode: manual.courseCode,
        status: manual.status,
        isPaused: manual.isPaused,
        isAvailable: manual.isAvailable,
        moderationReason: manual.moderationReason,
        moderatedAt: manual.moderatedAt,
      },
    });
  } catch (error) {
    console.error("[SuperRep moderateManual]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update manual moderation status.",
    });
  }
};

/**
 * GET /api/super-rep/audit
 */
const getHandoverAudit = async (req, res) => {
  try {
    const department = resolveScopedDepartment(req);
    const level = resolveScopedLevel(req);
    const isAdmin = req.user?.role === "admin";

    if (!isAdmin && (!department || !level)) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile must specify a department and level.",
      });
    }

    const courseCodeFilter = String(req.query?.courseCode || "")
      .trim()
      .toUpperCase();
    const matricFilter = String(req.query?.matricNumber || "")
      .trim()
      .toUpperCase();
    const keycodeFilter = String(req.query?.keycode || "")
      .trim()
      .toUpperCase();
    const collectionFilter = String(req.query?.collectionStatus || "all")
      .trim()
      .toLowerCase();

    const repActors = await getDepartmentRepIds(department, level);
    const repIds = repActors.map((rep) => rep._id);
    const deptManuals = await getDepartmentManualDocs(department, level, repIds);
    const manualIds = deptManuals.map((m) => m._id);

    if (manualIds.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No departmental transactions found yet.",
        data: [],
      });
    }

    const txQuery = {
      manual: { $in: manualIds },
      $or: [{ status: { $in: ["SUCCESS", "PAID"] } }, { paymentStatus: "paid" }],
    };

    if (courseCodeFilter && courseCodeFilter !== "ALL") {
      txQuery.courseCode = { $regex: escapeRegex(courseCodeFilter), $options: "i" };
    }
    if (matricFilter) {
      txQuery.matricNumber = { $regex: escapeRegex(matricFilter), $options: "i" };
    }
    if (keycodeFilter) {
      txQuery.keycode = { $regex: escapeRegex(keycodeFilter), $options: "i" };
    }

    const transactions = await Transaction.find(txQuery)
      .populate(
        "student",
        "fullName matricNumber verificationStatus faceCaptureUrl level department"
      )
      .populate({
        path: "manual",
        select: "courseCode courseTitle level addedBy",
        populate: { path: "addedBy", select: "fullName" },
      })
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean();

    let records = transactions.map((tx) => {
      const collected = isTxCollected(tx);
      return {
        id: String(tx._id),
        studentId: tx.student?._id
          ? String(tx.student._id)
          : String(tx.studentId || tx.student || ""),
        transactionRef: tx.transactionRef || tx.reference,
        fullName: tx.student?.fullName || "Unknown Student",
        matricNumber: tx.student?.matricNumber || tx.matricNumber || "",
        isVerified: Boolean(
          tx.student?.verificationStatus === "verified" &&
            tx.student?.faceCaptureUrl
        ),
        courseCode: tx.courseCode || tx.manual?.courseCode || "",
        courseTitle: tx.manual?.courseTitle || "",
        level: tx.student?.level || tx.manual?.level || "",
        repName: tx.manual?.addedBy?.fullName || "Course Rep",
        amountPaid: Number(tx.amount || 0),
        keycode: tx.keycode || "",
        paidAt: tx.paymentDate || tx.date || tx.createdAt,
        isCollected: collected,
        collectedAt: tx.collectedAt || null,
      };
    });

    if (collectionFilter === "collected") {
      records = records.filter((item) => item.isCollected);
    } else if (collectionFilter === "pending") {
      records = records.filter((item) => !item.isCollected);
    }

    return res.status(200).json({
      success: true,
      message: "Department handover audit loaded successfully.",
      data: records,
    });
  } catch (error) {
    console.error("[SuperRep getHandoverAudit]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load handover audit ledger.",
    });
  }
};

/**
 * GET /api/super-rep/disputes
 */
const getDepartmentDisputes = async (req, res) => {
  try {
    const department = resolveScopedDepartment(req);
    const level = resolveScopedLevel(req);
    const isAdmin = req.user?.role === "admin";

    if (!isAdmin && (!department || !level)) {
      return res.status(400).json({
        success: false,
        message: "Your Super Rep profile must specify a department and level.",
      });
    }

    const statusFilter =
      typeof req.query?.status === "string"
        ? req.query.status.trim().toLowerCase()
        : "";
    const deptRegex = buildDepartmentRegex(department);
    const repActors = await getDepartmentRepIds(department, level);

    const query = {
      ...(deptRegex ? { department: deptRegex } : {}),
      rep: { $in: repActors.map((rep) => rep._id) },
    };
    if (["open", "resolved", "escalated"].includes(statusFilter)) {
      query.status = statusFilter;
    }

    const disputes = await Dispute.find(query)
      .populate(
        "student",
        "fullName email matricNumber level verificationStatus faceCaptureUrl"
      )
      .populate("rep", "fullName email matricNumber level")
      .populate("manual", "courseCode courseTitle price")
      .populate(
        "transaction",
        "transactionRef reference amount keycode status paymentStatus collectionStatus dispatchStatus isPhysicalCollected paymentDate collectedAt"
      )
      .sort({ createdAt: -1 })
      .lean();

    const formatted = disputes.map((d) => ({
      id: String(d._id),
      department: d.department,
      reason: d.reason,
      status: d.status,
      resolutionNote: d.resolutionNote || "",
      resolvedAt: d.resolvedAt || null,
      createdAt: d.createdAt,
      student: {
        id: d.student?._id ? String(d.student._id) : "",
        fullName: d.student?.fullName || "Student",
        matricNumber: d.student?.matricNumber || "",
        email: d.student?.email || "",
        level: d.student?.level || "",
        isVerified: Boolean(
          d.student?.verificationStatus === "verified" &&
            d.student?.faceCaptureUrl
        ),
      },
      rep: {
        id: d.rep?._id ? String(d.rep._id) : "",
        fullName: d.rep?.fullName || "Course Rep",
        matricNumber: d.rep?.matricNumber || "",
        email: d.rep?.email || "",
      },
      manual: {
        id: d.manual?._id ? String(d.manual._id) : "",
        courseCode: d.manual?.courseCode || "",
        courseTitle: d.manual?.courseTitle || "",
        price: Number(d.manual?.price || 0),
      },
      transaction: d.transaction
        ? {
            id: String(d.transaction._id),
            reference: d.transaction.transactionRef || d.transaction.reference,
            amount: Number(d.transaction.amount || 0),
            keycode: d.transaction.keycode || "",
            paidAt: d.transaction.paymentDate || null,
            isCollected: isTxCollected(d.transaction),
            collectedAt: d.transaction.collectedAt || null,
          }
        : null,
    }));

    return res.status(200).json({
      success: true,
      message: "Department disputes loaded successfully.",
      data: formatted,
    });
  } catch (error) {
    console.error("[SuperRep getDepartmentDisputes]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load departmental disputes.",
    });
  }
};

/**
 * PATCH /api/super-rep/disputes/:id
 */
const resolveDepartmentDispute = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid dispute identifier.",
      });
    }

    const nextStatus = String(req.body?.status || "")
      .trim()
      .toLowerCase();
    const resolutionNote =
      typeof req.body?.resolutionNote === "string"
        ? req.body.resolutionNote.trim()
        : "";

    if (!["resolved", "escalated", "open"].includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be "resolved", "escalated", or "open".',
      });
    }

    if (nextStatus !== "open" && !resolutionNote) {
      return res.status(400).json({
        success: false,
        message: "A resolution or escalation note is required.",
      });
    }

    const dispute = await Dispute.findById(id).populate("rep", "department level");
    if (!dispute) {
      return res.status(404).json({
        success: false,
        message: "Dispute record not found.",
      });
    }

    if (
      req.user.role !== "admin" &&
      (!isSameDepartment(req.user.department, dispute.department) ||
        !isSameDepartment(req.user.department, dispute.rep?.department) ||
        !isSameLevel(req.user.level, dispute.rep?.level))
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only manage disputes within your department and level.",
      });
    }

    dispute.status = nextStatus;
    dispute.resolutionNote = resolutionNote;
    dispute.resolvedBy = nextStatus === "open" ? null : req.user._id;
    dispute.resolvedAt = nextStatus === "open" ? null : new Date();
    await dispute.save();

    return res.status(200).json({
      success: true,
      message:
        nextStatus === "escalated"
          ? "Dispute escalated to Admin."
          : `Dispute marked as ${nextStatus}.`,
      data: {
        id: String(dispute._id),
        status: dispute.status,
        resolutionNote: dispute.resolutionNote,
        resolvedAt: dispute.resolvedAt,
      },
    });
  } catch (error) {
    console.error("[SuperRep resolveDepartmentDispute]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update dispute status.",
    });
  }
};

module.exports = {
  getDepartmentOverview,
  getDepartmentReps,
  updateRepStatus,
  getDepartmentManuals,
  moderateManual,
  getHandoverAudit,
  getDepartmentDisputes,
  resolveDepartmentDispute,
};
