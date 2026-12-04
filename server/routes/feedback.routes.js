const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const { verifyToken, isSuperRepOrAdmin } = require("../middleware/auth");
const {
  submitFeedback,
  listFeedback,
} = require("../controllers/feedback.controller");

const router = express.Router();

const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      req.user = null;
      return next();
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.jwtSecretKey);
    const query =
      decoded.id || decoded._id
        ? { _id: decoded.id || decoded._id }
        : { matricNumber: decoded.matricNumber };
    const user = await User.findOne(query).select("-pin");
    req.user = user || null;
  } catch {
    req.user = null;
  }
  return next();
};

router.post("/", optionalAuth, submitFeedback);
router.get("/", verifyToken, isSuperRepOrAdmin, listFeedback);

module.exports = router;

