const { calculateTournamentStandings } = require("../utils/standings");

async function getRankings(req, res) {
    try {
        const tournamentId = Number(req.query.tournament_id);
        if (!tournamentId) {
            return res.status(400).json({ error: "tournament_id query parameter is required." });
        }

        const result = await calculateTournamentStandings(tournamentId);
        if (!result) {
            return res.status(404).json({ error: "Tournament not found." });
        }

        res.json(result);
    } catch (err) {
        console.error("Get rankings error:", err);
        res.status(500).json({ error: "Failed to calculate tournament standings." });
    }
}

module.exports = { getRankings };
