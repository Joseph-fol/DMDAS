const express = require("express");
const router = express.Router();
const { verifyToken, isSuperRepOrAdmin } = require("../middleware/auth");
const {
  getMatricYearsConfig,
  updateMatricYearsConfig,
} = require("../controllers/adminController");

router.get(
  "/config/matric-years",
  verifyToken,
  isSuperRepOrAdmin,
  getMatricYearsConfig
);
router.patch(
  "/config/matric-years",
  verifyToken,
  isSuperRepOrAdmin,
  updateMatricYearsConfig
);

module.exports = router;
