const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const {
    checkScheduleConflicts,
    getMatches,
    createMatch,
    updateMatch,
    regenerateRefereeLink,
    deleteMatch
} = require("../controllers/fixtureController");

router.use(requireAdmin);
router.get("/", getMatches);
router.post("/check-conflicts", checkScheduleConflicts);
router.post("/", createMatch);
router.put("/:id", updateMatch);
router.post("/:id/regenerate-link", regenerateRefereeLink);
router.delete("/:id", deleteMatch);

module.exports = router;
