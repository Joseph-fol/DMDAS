const Transaction = require("../models/transaction.model");
const User = require("../models/user.model");

const getPublicStats = async (req, res) => {
  try {
    const [institutionCounts, studentCount, verifiedStudentCount, manualCounts] =
      await Promise.all([
        User.aggregate([
          {
            $match: {
              role: "student",
              insitution: { $type: "string" },
            },
          },
          {
            $group: {
              _id: {
                $toLower: {
                  $trim: { input: "$insitution" },
                },
              },
            },
          },
          { $match: { _id: { $ne: "" } } },
          { $count: "count" },
        ]),
        User.countDocuments({ role: "student" }),
        User.countDocuments({
          role: "student",
          verificationStatus: "verified",
        }),
        Transaction.aggregate([
          { $match: { status: { $in: ["SUCCESS", "PAID"] } } },
          {
            $group: {
              _id: null,
              total: { $sum: { $ifNull: ["$quantity", 1] } },
            },
          },
        ]),
      ]);

    return res.status(200).json({
      success: true,
      data: {
        institutions: institutionCounts[0]?.count || 0,
        students: studentCount,
        manualsPurchased: manualCounts[0]?.total || 0,
        verifiedStudents: verifiedStudentCount,
      },
    });
  } catch (error) {
    console.error("Error fetching public stats:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch public statistics.",
    });
  }
};

module.exports = { getPublicStats };
