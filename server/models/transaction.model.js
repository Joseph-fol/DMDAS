const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    manualId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manual",
      required: true,
      index: true,
    },
    repId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    matricNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    manual: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manual",
      required: true,
      index: true,
    },
    courseCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    transactionRef: {
      type: String,
      required: true,
      unique: true,
      sparse: true,
      trim: true,
    },
    reference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      required: true,
      enum: ["PENDING", "SUCCESS", "FAILED"],
      default: "PENDING",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
      index: true,
    },
    keycode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
    },
    gatewayResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    channel: {
      type: String,
      trim: true,
    },
    dispatchStatus: {
      type: String,
      enum: ["UNCLAIMED", "CLAIMED"],
      default: "UNCLAIMED",
      index: true,
    },
    collectionStatus: {
      type: String,
      enum: ["uncollected", "collected"],
      default: "uncollected",
      index: true,
    },
    isRedeemed: {
      type: Boolean,
      default: false,
      index: true,
    },
    isPhysicalCollected: {
      type: Boolean,
      default: false,
      index: true,
    },
    handedOverBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    claimToken: {
      type: String,
      unique: true,
      sparse: true,
    },
    date: {
      type: Date,
      default: Date.now,
    },
    paymentDate: {
      type: Date,
    },
    collectedAt: {
      type: Date,
    },
  },
  { timestamps: true, autoIndex: false },
);

transactionSchema.index(
  { student: 1, manual: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["SUCCESS", "PENDING", "PAID", "COMPLETED"] } },
  },
);

module.exports = mongoose.model("Transaction", transactionSchema);
