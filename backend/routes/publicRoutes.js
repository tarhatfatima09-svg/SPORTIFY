const express = require("express");
const router = express.Router();
const {
    getHomeOverview,
    listPublishedTournaments,
    getPublishedTournamentDetails,
    submitTeamRegistration
} = require("../controllers/publicController");

router.get("/home", getHomeOverview);
router.get("/tournaments", listPublishedTournaments);
router.get("/tournaments/:id", getPublishedTournamentDetails);
router.post("/registrations", submitTeamRegistration);

module.exports = router;
