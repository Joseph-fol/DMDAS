const express = require("express");
const router = express.Router();
const { verifyToken, requireSuperRep } = require("../middleware/auth");
const {
  getDepartmentOverview,
  getDepartmentReps,
  updateRepStatus,
  getDepartmentManuals,
  moderateManual,
  getHandoverAudit,
  getDepartmentDisputes,
  resolveDepartmentDispute,
} = require("../controllers/superRep.controller");

router.use(verifyToken, requireSuperRep);

router.get("/overview", getDepartmentOverview);
router.get("/reps", getDepartmentReps);
router.patch("/reps/:repId/status", updateRepStatus);
router.get("/manuals", getDepartmentManuals);
router.patch("/manuals/:manualId/moderation", moderateManual);
router.get("/audit", getHandoverAudit);
router.get("/disputes", getDepartmentDisputes);
router.patch("/disputes/:id", resolveDepartmentDispute);

module.exports = router;
