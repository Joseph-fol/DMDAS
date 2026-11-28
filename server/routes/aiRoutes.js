const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const { globalLimiter } = require("../middleware/ratelimiter");
const { chatWithAssistant } = require("../controllers/aiController");

const router = express.Router();

/**
 * Hydrates `req.user` when a valid Bearer token is present, while allowing
 * unauthenticated visitors from public pages to still ask general questions.
 */
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    req.user = null;
    return next();
  }

  const token = authHeader.split(" ")[1];
  const jwtSecretKey = process.env.jwtSecretKey;
  if (!token || !jwtSecretKey) {
    req.user = null;
    return next();
  }

  let decoded;
  try {
    decoded = jwt.verify(token, jwtSecretKey);
  } catch {
    req.user = null;
    return next();
  }

  const query = decoded.matricNumber
    ? { matricNumber: decoded.matricNumber }
    : decoded.id || decoded._id
    ? { _id: decoded.id || decoded._id }
    : null;

  if (!query) {
    req.user = null;
    return next();
  }

  User.findOne(query)
    .select("-pin")
    .then((user) => {
      req.user = user || null;
      next();
    })
    .catch(() => {
      req.user = null;
      next();
    });
};

router.post("/chat", globalLimiter, optionalAuth, chatWithAssistant);

module.exports = router;
