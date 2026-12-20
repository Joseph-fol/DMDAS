const mongoose = require("mongoose")

let userSchema = mongoose.Schema({
    fullName: {
        type: String,
        required: [true, "Fullname is required"],
        trim: true
    },
    email: {
        type: String,
        required: [true, "Email is required"],
        unique: true,
        lowercase: true,
        trim: true
    },
    
    matricNumber: {
        type: String,
        unique: true,
        sparse: true,
        trim: true,
        uppercase: true
    },

    schoolEmail: {
        type: String,
        unique: true,
        sparse: true,
        lowercase: true,
        trim: true
    },

    emailOtp: {
        type: String,
        default: null,
        select: false
    },

    emailOtpExpires: {
        type: Date,
        default: null,
        select: false
    },

    insitution: {
        type: String,
        default: "LAUTECH"
    },

    department: {
        type: String,
        required: [true, "Department is required"],
        trim: true
    },

    faculty: {
        type: String,
        trim: true,
        default: ""
    },

    phoneNumber: {
        type: String,
        required: function () {
            return this.role === "student" || this.role === "rep";
        },
        trim: true,
        default: null
    },
    level: {
        type: String,
        required: function () {
            return this.role === "student" || this.role === "rep";
        },
        enum: ["100", "200", "300", "400", "500"],
        default: undefined,
        index: true
    },
    pin: {
        type: String,
        required: [true, "Pin is required"],
        trim: true
    },
    role: {
        type: String,
        enum: ["student", "rep", "super_rep", "superRep", "admin"],
        default: "student",
        index: true
    },
    completedTours: {
        student: { type: Boolean, default: false },
        rep: { type: Boolean, default: false },
        super_rep: { type: Boolean, default: false },
    },
    verificationMethod: {
        type: String,
        enum: ["matric", "school_email", "id_card", null],
        default: null
    },
    verificationStatus: {
        type: String,
        enum: ["unverified", "pending_review", "verified", "rejected"],
        default: "unverified",
        index: true
    },
    idCardUrl: {
        type: String,
        default: null
    },
    faceCaptureUrl: {
        type: String,
        default: null
    },
    faceConsentAcceptedAt: {
        type: Date,
        default: null
    },
    termsAccepted: {
        type: Boolean,
        default: false
    },
    termsAcceptedAt: {
        type: Date,
        default: null
    },
    termsVersion: {
        type: String,
        default: "2026-12-03"
    },
    repUpgradeStatus: {
        type: String,
        enum: ["none", "pending", "approved", "rejected"],
        default: "none",
        index: true
    },
    repApprovalStatus: {
        type: String,
        enum: ["pending", "approved", "suspended"],
        default: "approved",
        index: true
    },
    isRepApproved: {
        type: Boolean,
        default: false
    },
    repRequestDetails: {
        courseCodes: { type: [String], default: [] },
        level: { type: String, default: "" },
        reason: { type: String, default: "" }
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    superRepPasscode: {
        type: String,
        default: null
    },

    settlementAccount: {
        accountNumber: { type: String, trim: true, default: null },
        bankName: { type: String, trim: true, default: null },
        accountName: { type: String, trim: true, default: null },
        bankCode: { type: String, trim: true, default: null },
        isVerified: { type: Boolean, default: false },
        updatedAt: { type: Date, default: null },
    },

    withdrawalLockToken: { type: String, default: null, select: false },
    withdrawalLockExpiresAt: { type: Date, default: null, select: false },
    
    subscriptionTier: {
        name: { type: String, enum: ["Free tier", "Paid tier"], default: "Free tier" },
        feePercentage: { type: Number, default: 0, min: 0 },
        isFree: { type: Boolean, default: true },
        activeSemester: { type: String, enum: ["Harmattan", "Rain"], default: "Harmattan" }
    },

    pinResetOTP: {
        type: String
    },
    pinResetExpires: {
        type: Date
    },
}, { timestamps: true })

// Compound index for finding representatives by department, level, and role
userSchema.index({ department: 1, level: 1, role: 1 });

module.exports = mongoose.model("User", userSchema)