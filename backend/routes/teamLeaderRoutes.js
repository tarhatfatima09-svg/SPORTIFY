const express = require("express");
const router = express.Router();
const { requireTeamLeader } = require("../middleware/teamAuthMiddleware");
const {
    teamLogin,
    teamLogout,
    getTeamMe,
    getTeamPortal,
    addOwnPlayer,
    updateOwnPlayer,
    deleteOwnPlayer
} = require("../controllers/teamLeaderController");

router.post("/login", teamLogin);
router.post("/logout", teamLogout);
router.get("/me", requireTeamLeader, getTeamMe);
router.get("/portal", requireTeamLeader, getTeamPortal);
router.post("/players", requireTeamLeader, addOwnPlayer);
router.put("/players/:id", requireTeamLeader, updateOwnPlayer);
router.delete("/players/:id", requireTeamLeader, deleteOwnPlayer);

module.exports = router;
