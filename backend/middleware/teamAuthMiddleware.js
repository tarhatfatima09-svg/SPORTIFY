const supabase = require("../supabase");
const { parseCookies, verifySessionToken } = require("../utils/security");

const TEAM_COOKIE_NAME = "sportify_team_session";

async function requireTeamLeader(req, res, next) {
    try {
        const cookies = parseCookies(req.headers.cookie);
        const session = verifySessionToken(cookies[TEAM_COOKIE_NAME]);

        if (!session || session.role !== "team_leader" || !session.team_id || !session.registration_id) {
            return res.status(401).json({ error: "Team Leader authentication required." });
        }

        const { data: reg, error } = await supabase
            .from("registrations")
            .select("id, reference_number, tournament_id, team_id, status, teams(id, name, captain_name, captain_email)")
            .eq("id", session.registration_id)
            .eq("team_id", session.team_id)
            .maybeSingle();

        if (error || !reg || !reg.teams) {
            return res.status(401).json({ error: "Invalid Team Leader session." });
        }

        req.teamLeader = {
            registration_id: reg.id,
            reference_number: reg.reference_number,
            tournament_id: reg.tournament_id,
            team_id: reg.team_id,
            team_name: reg.teams.name,
            captain_name: reg.teams.captain_name,
            captain_email: reg.teams.captain_email,
            registration_status: reg.status
        };
        next();
    } catch (err) {
        console.error("Team Leader auth middleware error:", err);
        res.status(500).json({ error: "Unable to verify Team Leader session." });
    }
}

module.exports = { requireTeamLeader, TEAM_COOKIE_NAME };
