const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const {
    getDashboardStats,
    getTournaments,
    createTournament,
    updateTournament,
    togglePublishTournament,
    updateTournamentStatus,
    deleteTournament
} = require("../controllers/tournamentController");

router.use(requireAdmin);
router.get("/dashboard", getDashboardStats);
router.get("/tournaments", getTournaments);
router.post("/tournaments", createTournament);
router.put("/tournaments/:id", updateTournament);
router.patch("/tournaments/:id/publish", togglePublishTournament);
router.patch("/tournaments/:id/status", updateTournamentStatus);
router.delete("/tournaments/:id", deleteTournament);

module.exports = router;
