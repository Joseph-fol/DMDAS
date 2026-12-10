const mongoose = require("mongoose");

const disputeSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    rep: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
      index: true,
    },
    manual: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manual",
      default: null,
      index: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    reason: {
      type: String,
      required: [true, "Dispute reason is required."],
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ["open", "resolved", "escalated"],
      default: "open",
      index: true,
    },
    resolutionNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

disputeSchema.index({ department: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("Dispute", disputeSchema);
