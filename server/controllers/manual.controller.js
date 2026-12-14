const User = require("../models/user.model");
const Transaction = require("../models/transaction.model");
const AddManual = require("../models/manual.model");
const Notification = require("../models/notification.model");
const { notifyRepOfCollection } = require("../services/notification.service");
const {
  getJson,
  setJson,
  deleteKey,
  getManualCatalogVersion,
  getRepPortalVersion,
  invalidateManualCatalog,
  invalidateRepPortal,
} = require("../util/redis");

const addManual = async (req, res) => {
  const { courseCode, courseTitle, price, printedStock, semester } = req.body;
  const repId = req.user._id;
  const repRoles = ["rep", "super_rep", "superRep"];

  try {
    const repUser = await User.findById(repId)
      .select("role department level repApprovalStatus settlementAccount")
      .lean();

    if (
      repRoles.includes(repUser?.role) &&
      repUser?.repApprovalStatus === "suspended"
    ) {
      return res.status(403).json({
        success: false,
        message: "Your representative privileges are currently suspended by departmental oversight.",
      });
    }

    if (
      repRoles.includes(repUser?.role) &&
      (!repUser?.settlementAccount?.isVerified ||
        !repUser?.settlementAccount?.accountNumber)
    ) {
      return res.status(403).json({
        success: false,
        code: "SETTLEMENT_ACCOUNT_REQUIRED",
        message:
          "Please verify your bank settlement account in the Settlement & Payout tab before adding a manual.",
      });
    }

    if (
      !courseCode ||
      !courseTitle ||
      price === undefined ||
      price === null ||
      printedStock === undefined ||
      printedStock === null ||
      !["Harmattan", "Rain"].includes(semester)
    ) {
      return res.status(400).json({ message: "All manual fields are required." });
    }

    const newManual = await AddManual.create({
      courseCode,
      courseTitle,
      price,
      printedStock,
      semester,
      department: repUser?.department || req.user.department || "",
      level: repUser?.level || req.user.level || "",
      status: "active",
      isPaused: false,
      addedBy: repId,
    });

    try {
      const students = await User.find({
        role: "student",
        department: req.user.department,
        level: req.user.level,
      })
        .select("_id")
        .lean();

      if (students.length > 0) {
        await Notification.insertMany(
          students.map((student) => ({
            user: student._id,
            title: "New course manual available",
            message: `${req.user.fullName} added course manual and it is available`,
            type: "manual_available",
          })),
        );
      }
    } catch (notificationError) {
      console.error("Error notifying students about new manual:", notificationError);
    }

    await invalidateManualCatalog();
    await invalidateRepPortal(repId);

    return res.status(201).json({
      message: "Manual successfully added.",
      manual: newManual,
    });
  } catch (error) {
    console.error("Error adding manual:", error);
    if (error.code === 11000) {
      return res.status(409).json({ message: `A manual with course code '${courseCode}' already exists.` });
    }
    return res.status(500).json({
      message: "Error adding manual",
      error: error.message,
    });
  }
};

const editManual = async (req, res) => {
  const { id } = req.params;
  const repId = req.user._id;
  const { courseCode, courseTitle, price, printedStock, isAvailable } = req.body;

  const isStatusUpdate =
    typeof isAvailable === "boolean" &&
    courseCode === undefined &&
    courseTitle === undefined &&
    price === undefined &&
    printedStock === undefined;

  if (
    !isStatusUpdate &&
    (!courseCode ||
      !courseTitle ||
      price === undefined ||
      price === null ||
      printedStock === undefined ||
      printedStock === null)
  ) {
    return res.status(400).json({ message: "All manual fields are required." });
  }

  try {
    const manual = await AddManual.findById(id);
    if (!manual) {
      return res.status(404).json({ message: "Manual not found" });
    }

    if (manual.addedBy.toString() !== repId.toString()) {
      return res.status(403).json({
        message: "Access denied. You can only edit manuals you have added.",
      });
    }

    const manualUpdates = isStatusUpdate
      ? { isAvailable }
      : { courseCode, courseTitle, price, printedStock };

    const editedManual = await AddManual.findByIdAndUpdate(id, manualUpdates, { returnDocument: "after" });
    await invalidateManualCatalog();
    await invalidateRepPortal(repId);

    res.status(200).json({
      message: "Manual successfully updated.",
      manual: editedManual,
    });
  } catch (error) {
    console.log("Error editing manual");
    return res.status(500).json({
      message: "Failed to update manual",
      error: error.message,
    });
  }
};

const deleteManual = async (req, res) => {
  const { id } = req.params;
  const repId = req.user._id;

  try {
    const manual = await AddManual.findById(id);
    if (!manual) {
      return res.status(404).json({ message: "Manual not found." });
    }

    if (manual.addedBy.toString() !== repId.toString()) {
      return res.status(403).json({
        message: "Access denied. You can only delete manuals you have added.",
      });
    }

    await AddManual.findByIdAndDelete(id);
    await invalidateManualCatalog();
    await invalidateRepPortal(repId);

    res.status(200).json({ message: "Manual successfully deleted." });
  } catch (error) {
    console.log("Error deleting manual:", error);
    return res.status(500).json({
      message: "Failed to delete manual.",
      error: error.message,
    });
  }
};

const getRepManuals = async (req, res) => {
  try {
    const version = await getRepPortalVersion(req.user._id);
    const cacheKey = `rep:portal:${req.user._id}:manuals:${version}`;
    const cached = await getJson(cacheKey);
    if (cached) return res.status(200).json(cached);

    const manuals = await AddManual.find({ addedBy: req.user._id })
      .select("courseCode courseTitle semester price isAvailable printedStock claimedCount availableStock stockStatus")
      .populate("addedBy", "fullName email phoneNumber department")
      .lean();

    let response;
    if (manuals.length === 0) {
      console.log("No manuals found for this representative.");
      response = {
        status: false,
        message: "No manuals found for this representative.",
        manuals: [],
      };
    } else {
      console.log("Rep manuals fetched successfully");
      response = { manuals };
    }

    await setJson(cacheKey, response, 30);
    return res.status(200).json(response);
  } catch (error) {
    console.error("Error fetching rep manuals:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const searchManual = async (req, res) => {
  try {
    const q = req.body.q ?? req.query.q ?? "";
    const semester = req.body.semester ?? req.query.semester;
    const { department, level } = req.user;

    const purchasedTransactions = await Transaction.find({
      student: req.user._id,
      status: { $in: ["SUCCESS", "PAID"] },
    }).select("manual").lean();

    const purchasedManualIds = purchasedTransactions.map((transaction) => transaction.manual);

    const repsInDepartment = await User.find({ department, level, role: "rep" }).select("_id");
    const repIds = repsInDepartment.map((rep) => rep._id);

    const buildQuery = (restrictToDepartmentReps) => {
      const query = {
        isAvailable: true,
        isPaused: { $ne: true },
        status: { $ne: "paused" },
        addedBy: { $ne: req.user._id },
        _id: { $nin: purchasedManualIds },
      };

      if (restrictToDepartmentReps && repIds.length > 0) {
        query.addedBy = { $in: repIds.filter((id) => String(id) !== String(req.user._id)) };
      }

      if (q && q.trim().length > 0) {
        const searchTerm = q.trim();
        query.$or = [
          { courseCode: { $regex: searchTerm, $options: "i" } },
          { courseTitle: { $regex: searchTerm, $options: "i" } },
        ];
      }

      if (semester) {
        query.semester = semester;
      }

      return query;
    };

    let manuals = await AddManual.find(buildQuery(true))
      .select("courseCode courseTitle semester price isAvailable printedStock claimedCount availableStock stockStatus addedBy")
      .populate("addedBy", "fullName phoneNumber level department")
      .sort({ courseCode: 1 })
      .lean();

    if (manuals.length === 0) {
      manuals = await AddManual.find(buildQuery(false))
        .select("courseCode courseTitle semester price isAvailable printedStock claimedCount availableStock stockStatus addedBy")
        .populate("addedBy", "fullName phoneNumber level department")
        .sort({ courseCode: 1 })
        .lean();
    }

    return res.status(200).json({
      success: true,
      count: manuals.length,
      data: manuals,
    });
  } catch (error) {
    console.error("[Manual search error]", error.message);
    return res.status(500).json({ success: false, message: "Failed to search for manuals." });
  }
};

const getDepartmentLevelManuals = async (req, res) => {
  try {
    if (["rep", "super_rep", "superRep"].includes(req.user.role)) {
      const purchasedTransactions = await Transaction.find({
        student: req.user._id,
        status: { $in: ["SUCCESS", "PAID"] },
      })
        .select("manual")
        .lean();
      const purchasedManualIds = purchasedTransactions.map(
        (transaction) => transaction.manual,
      );

      const manuals = await AddManual.find({
        addedBy: { $ne: req.user._id },
        isAvailable: true,
        isPaused: { $ne: true },
        status: { $ne: "paused" },
        _id: { $nin: purchasedManualIds },
      })
        .select(
          "courseCode courseTitle semester price isAvailable printedStock claimedCount availableStock stockStatus addedBy",
        )
        .populate("addedBy", "fullName phoneNumber level department")
        .sort({ courseCode: 1 })
        .lean();

      return res.status(200).json({
        success: true,
        count: manuals.length,
        data: manuals,
      });
    }

    const { department, level } = req.user;
    if (!department || !level) {
      return res.status(400).json({
        success: false,
        message: "Student department or level not found in user data.",
      });
    }

    const catalogVersion = await getManualCatalogVersion();
    const cacheKey = `manuals:available:${catalogVersion}:${req.user._id}`;
    const cachedResponse = await getJson(cacheKey);
    if (cachedResponse) {
      return res.status(200).json(cachedResponse);
    }

    const sanitizedLevel = level.match(/\d+/)?.[0] || level;

    const purchasedTransactions = await Transaction.find({
      student: req.user._id,
      status: { $in: ["SUCCESS", "PAID"] },
    }).select("manual").lean();

    const purchasedManualIds = purchasedTransactions.map((transaction) => transaction.manual);

    const relevantReps = await User.find({
      department: { $regex: `^${department}$`, $options: "i" },
      $or: [
        { role: "rep", level: sanitizedLevel },
        { role: "superRep", level: sanitizedLevel },
      ],
    }).select("_id");

    const repIds = relevantReps.map((rep) => rep._id);

    if (repIds.length === 0) {
      const response = {
        success: true,
        count: 0,
        data: [],
        message: `No representatives found for your department (${department}) and level (${level}).`,
      };

      await setJson(cacheKey, response);
      return res.status(200).json(response);
    }

    const manuals = await AddManual.find({
      addedBy: { $in: repIds },
      isAvailable: true,
      isPaused: { $ne: true },
      status: { $ne: "paused" },
      _id: { $nin: purchasedManualIds },
    })
      .select("courseCode courseTitle semester price isAvailable printedStock claimedCount availableStock stockStatus addedBy")
      .populate("addedBy", "fullName phoneNumber level department")
      .sort({ courseCode: 1 })
      .lean();

    const response = { success: true, count: manuals.length, data: manuals };
    await setJson(cacheKey, response);
    return res.status(200).json(response);
  } catch (error) {
    console.error("[getDepartmentLevelManuals error]", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch manuals for your department and level." });
  }
};

const pickupResponse = (transaction) => ({
  id: transaction._id,
  keycode: transaction.keycode,
  studentName: transaction.student?.fullName,
  matric: transaction.matricNumber || transaction.student?.matricNumber,
  courseCode: transaction.courseCode || transaction.manual?.courseCode,
  courseTitle: transaction.manual?.courseTitle,
  transactionRef: transaction.transactionRef || transaction.reference,
  amount: transaction.amount,
  status:
    transaction.isPhysicalCollected || transaction.dispatchStatus === "CLAIMED"
      ? "Collected"
      : "Ready for Pickup",
  representativeName:
    transaction.manual?.addedBy?.fullName ||
    transaction.representativeName ||
    "",
  department:
    transaction.manual?.addedBy?.department ||
    transaction.department ||
    "",
  issuedAt: transaction.paymentDate || transaction.createdAt || transaction.date,
  collectedAt: transaction.collectedAt || null,
});

const KEYCODE_FORMAT_REGEX = /^(DM|DMDAS)-[A-Z0-9]+$/i;

const hasElevatedKeycodeAccess = (role) =>
  role === "admin";

const findPickupByKeycode = async (keycode, repUser) => {
  const normalized = String(keycode || "").trim().toUpperCase();
  const transaction = await Transaction.findOne({
    keycode: normalized,
    $or: [
      { status: { $in: ["SUCCESS", "PAID"] } },
      { paymentStatus: "paid" },
    ],
  })
    .select("_id keycode student matricNumber manual repId courseCode reference transactionRef amount dispatchStatus collectionStatus isRedeemed isPhysicalCollected paymentDate date collectedAt createdAt")
    .populate("student", "fullName matricNumber")
    .populate({
      path: "manual",
      select: "courseCode courseTitle addedBy createdBy",
      populate: {
        path: "addedBy",
        select: "fullName department",
      },
    })
    .lean();

  if (!transaction) return { transaction: null, forbidden: false };

  if (hasElevatedKeycodeAccess(repUser?.role)) {
    return { transaction, forbidden: false };
  }

  const manualOwnerId =
    transaction.manual?.addedBy?._id?.toString() ||
    transaction.manual?.addedBy?.toString() ||
    transaction.manual?.createdBy?._id?.toString() ||
    transaction.manual?.createdBy?.toString() ||
    (transaction.repId ? transaction.repId.toString() : null);

  if (!manualOwnerId || manualOwnerId !== repUser._id.toString()) {
    return { transaction: null, forbidden: true };
  }

  return { transaction, forbidden: false };
};

const lookupPickup = async (req, res) => {
  const keycode = String(req.body?.keycode ?? req.body?.code ?? req.query.keycode ?? req.query.code ?? "").trim();

  if (!keycode) {
    try {
      const manuals = await AddManual.find({ addedBy: req.user._id })
        .select("_id")
        .lean();
      const manualIds = manuals.map((manual) => manual._id);

      const transactions = await Transaction.find({
        $or: [
          { status: { $in: ["SUCCESS", "PAID"] } },
          { paymentStatus: "paid" },
        ],
        dispatchStatus: { $ne: "CLAIMED" },
        collectionStatus: { $ne: "collected" },
        isPhysicalCollected: { $ne: true },
        $and: [
          {
            $or: [
              { manual: { $in: manualIds } },
              { repId: req.user._id },
            ],
          },
        ],
      })
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(100)
        .select("_id keycode student matricNumber manual courseCode reference transactionRef amount dispatchStatus collectionStatus isRedeemed isPhysicalCollected paymentDate date collectedAt createdAt")
        .populate("student", "fullName matricNumber")
        .populate("manual", "courseCode courseTitle")
        .lean();
      return res.status(200).json({
        success: true,
        match: null,
        awaitingPickup: transactions.map(pickupResponse),
      });
    } catch (error) {
      console.error("[Pickup list error]", error);
      return res.status(500).json({ success: false, message: "Failed to load pending pickups." });
    }
  }

  if (!KEYCODE_FORMAT_REGEX.test(keycode)) {
    return res.status(400).json({
      success: false,
      message: "A valid pickup keycode (for example, DM-1234) is required.",
    });
  }

  try {
    const normalizedKeycode = keycode.toUpperCase();
    const cacheKey = `rep:pickup:keycode:${req.user._id}:${normalizedKeycode}`;
    const cached = await getJson(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, data: cached });
    }

    const { transaction, forbidden } = await findPickupByKeycode(normalizedKeycode, req.user);
    if (forbidden) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This manual purchase belongs to another representative.",
      });
    }

    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: "No paid manual purchase was found for this keycode.",
      });
    }

    const response = pickupResponse(transaction);
    await setJson(cacheKey, response, 30);
    return res.status(200).json({ success: true, data: response });
  } catch (error) {
    console.error("[Pickup lookup error]", error);
    return res.status(500).json({ success: false, message: "Failed to look up pickup keycode." });
  }
};

const confirmPickup = async (req, res) => {
  const keycode = String(req.body?.keycode ?? "").trim();

  if (!KEYCODE_FORMAT_REGEX.test(keycode)) {
    return res.status(400).json({
      success: false,
      message: "A valid pickup keycode (for example, DM-1234) is required.",
    });
  }

  try {
    const normalizedKeycode = keycode.toUpperCase();
    const { transaction, forbidden } = await findPickupByKeycode(normalizedKeycode, req.user);
    if (forbidden) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This manual purchase belongs to another representative.",
      });
    }
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: "No paid manual purchase was found for this keycode.",
      });
    }

    if (transaction.isPhysicalCollected || transaction.dispatchStatus === "CLAIMED") {
      await setJson(
        `rep:pickup:keycode:${req.user._id}:${normalizedKeycode}`,
        pickupResponse(transaction),
        30
      );
      return res.status(409).json({
        success: false,
        message: "This manual has already been claimed.",
        data: pickupResponse(transaction),
      });
    }

    const claimedTransaction = await Transaction.findOneAndUpdate(
      {
        _id: transaction._id,
        dispatchStatus: { $ne: "CLAIMED" },
        collectionStatus: { $ne: "collected" },
        isPhysicalCollected: { $ne: true },
      },
      {
        $set: {
          paymentStatus: "paid",
          collectionStatus: "collected",
          isRedeemed: true,
          isPhysicalCollected: true,
          dispatchStatus: "CLAIMED",
          collectedAt: new Date(),
          handedOverBy: req.user._id,
        },
      },
      { returnDocument: "after" }
    );

    if (!claimedTransaction) {
      const { transaction: updatedTransaction } = await findPickupByKeycode(normalizedKeycode, req.user);
      return res.status(409).json({
        success: false,
        message: "This manual has already been claimed.",
        data: updatedTransaction ? pickupResponse(updatedTransaction) : null,
      });
    }

    const manualOwner = transaction.manual?.addedBy;
    await notifyRepOfCollection(
      claimedTransaction,
      transaction.repId || manualOwner?._id || manualOwner || req.user._id,
    );

    if (transaction.manual?._id) {
      await AddManual.updateOne(
        { _id: transaction.manual._id },
        { $inc: { claimedCount: 1 } }
      );
    }
    await invalidateRepPortal(req.user._id);
    await deleteKey(`rep:pickup:keycode:${req.user._id}:${normalizedKeycode}`);
    const { transaction: updatedTransaction } = await findPickupByKeycode(normalizedKeycode, req.user);
    const response = pickupResponse(updatedTransaction);
    await setJson(
      `rep:pickup:keycode:${req.user._id}:${normalizedKeycode}`,
      response,
      30
    );
    return res.status(200).json({ success: true, data: response });
  } catch (error) {
    console.error("[Pickup confirmation error]", error);
    return res.status(500).json({ success: false, message: "Failed to confirm manual pickup." });
  }
};

module.exports = {
  addManual,
  editManual,
  deleteManual,
  getRepManuals,
  searchManual,
  getDepartmentLevelManuals,
  lookupPickup,
  confirmPickup,
};
