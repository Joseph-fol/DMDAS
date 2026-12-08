const mongoose = require("mongoose");

const feedbackSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    name: {
      type: String,
      trim: true,
      default: "Anonymous User",
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    role: {
      type: String,
      enum: ["student", "rep", "super_rep", "superRep", "admin", "guest"],
      default: "guest",
    },
    category: {
      type: String,
      enum: [
        "suggestion",
        "bug_report",
        "payment_issue",
        "verification_help",
        "other",
      ],
      default: "suggestion",
    },
    message: {
      type: String,
      required: [true, "Feedback message is required."],
      trim: true,
      maxlength: [2000, "Feedback message cannot exceed 2000 characters."],
    },
    
    pageUrl: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["new", "reviewed", "resolved"],
      default: "new",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Feedback", feedbackSchema);

