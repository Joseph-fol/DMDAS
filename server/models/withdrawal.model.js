const mongoose = require("mongoose");

const withdrawalSchema = new mongoose.Schema(
  {
    rep: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    representative: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    reference: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    transactionReference: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    amount: { type: Number, required: true, min: 1 },
    fee: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, default: 0, min: 0 },
    bankName: { type: String, required: true, trim: true },
    bankCode: { type: String, default: "", trim: true },
    accountNumber: { type: String, required: true, trim: true },
    accountName: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "success",
        "failed",
        "Pending",
        "Completed",
        "Failed",
      ],
      default: "pending",
      index: true,
    },
    gatewayResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    failureReason: {
      type: String,
      default: null,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Withdrawal", withdrawalSchema);
