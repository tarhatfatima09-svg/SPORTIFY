const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const {
    getAthletesOverview,
    createAthlete,
    updateAthlete,
    updateRecoverySettings
} = require("../controllers/athleteController");

router.use(requireAdmin);
router.get("/conflicts", getAthletesOverview);
router.post("/", createAthlete);
router.put("/settings", updateRecoverySettings);
router.put("/:id", updateAthlete);

module.exports = router;
