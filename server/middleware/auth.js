const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
require("dotenv").config();
const jwtSecretKey = process.env.jwtSecretKey;

const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                status: false,
                message: "Authentication token is required. Please login."
            });
        }

        const token = authHeader.split(" ")[1];
        const decoded = jwt.verify(token, jwtSecretKey);
        const userQuery =
            decoded.id || decoded._id
                ? { _id: decoded.id || decoded._id }
                : { matricNumber: decoded.matricNumber };
        const user = await User.findOne(userQuery).select("-pin");

        if (!user) {
            return res.status(404).json({
                status: false,
                message: "User associated with this token no longer exists."
            });
        }

        req.user = user;
        next();
    } catch (error) {
        console.error("Token verification error:", error.message)
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({ status: false, message: "Authentication failed. The token is invalid or has been altered." });
        }

        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ status: false, message: "Your session has expired. Please login again." });
        }

        return res.status(401).json({ status: false, message: "Authentication error. Please login again." });
    }
};

const optionalVerifyToken = async (req, res, next) => {
    if (!req.headers.authorization) {
        req.user = null;
        return next();
    }

    return verifyToken(req, res, next);
};

const isRep = (req, res, next) => {
    if (
        req.user &&
        (req.user.role === "rep" ||
            req.user.role === "superRep" ||
            req.user.role === "super_rep" ||
            req.user.role === "admin")
    ) {
        next();
    } else {
        return res.status(403).json({
            status: false,
            message: "Access denied. You do not have permission to perform this action."
        });
    }
};

const isSuperRepOrAdmin = (req, res, next) => {
    if (
        req.user &&
        (req.user.role === "super_rep" ||
            req.user.role === "superRep" ||
            req.user.role === "admin")
    ) {
        next();
    } else {
        return res.status(403).json({
            status: false,
            message: "Access denied. Super Rep or Admin access is required."
        });
    }
};

const isAdmin = (req, res, next) => {
    if (req.user && req.user.role === "admin") {
        next();
    } else {
        return res.status(403).json({
            status: false,
            message: "Access denied. Admin access is required."
        });
    }
};

const isStudent = (req, res, next) => {
    if (req.user && req.user.role == "student") {
        next()
    } else {
        return res.status(403).json({
            status: false,
            message: "Only student can perform this task"
        })
    }
}

const isManualBuyer = (req, res, next) => {
    if (
        req.user &&
        ["student", "rep", "super_rep", "superRep"].includes(req.user.role)
    ) {
        return next();
    }

    return res.status(403).json({
        status: false,
        message: "Only students and course representatives can purchase manuals.",
    });
};

const requireIdentityVerification = (req, res, next) => {
    const isVerified =
        req.user?.isVerified === true ||
        (req.user?.verificationStatus === "verified" &&
            Boolean(req.user?.faceCaptureUrl));

    if (!isVerified) {
        return res.status(403).json({
            success: false,
            code: "IDENTITY_VERIFICATION_REQUIRED",
            message:
                "Complete identity verification before purchasing manuals.",
        });
    }

    return next();
};

const requireSuperRep = async (req, res, next) => {
    try {
        if (
            req.user &&
            ["super_rep", "superRep", "admin"].includes(req.user.role)
        ) {
            return next();
        }
        return res.status(403).json({
            success: false,
            status: false,
            message: "Access denied. Super Rep or Admin access is required.",
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            status: false,
            message: "Unable to verify Super Rep authorization.",
        });
    }
};

module.exports = {
    verifyToken,
    optionalVerifyToken,
    authMiddleware: verifyToken,
    isRep,
    isStudent,
    isManualBuyer,
    requireIdentityVerification,
    requireSuperRep,
    isSuperRepOrAdmin,
    isAdmin,
};