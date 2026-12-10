const express = require("express");
const { requireAdmin } = require("../middleware/authMiddleware");
const { getAthleteDemo, getRecoveryScenarios, postRecoveryPlan } = require("../controllers/hypotheticalDemoController");

const router = express.Router();
router.use(requireAdmin);
router.get("/athletes/conflicts", getAthleteDemo);
router.get("/recovery/scenarios", getRecoveryScenarios);
router.post("/recovery/plans", postRecoveryPlan);
module.exports = router;
