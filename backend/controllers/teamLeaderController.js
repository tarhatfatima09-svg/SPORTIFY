const supabase = require("../supabase");
const { signSessionToken } = require("../utils/security");
const { calculateTournamentStandings } = require("../utils/standings");
const { TEAM_COOKIE_NAME } = require("../middleware/teamAuthMiddleware");
const {
    normalizeAthleteCode,
    resolveOrCreateAthlete,
    ensureTeamDoesNotHaveAthlete
} = require("../services/athleteConflictService");

async function teamLogin(req, res) {
    try {
        const captainEmail = String(req.body?.captain_email || "").trim().toLowerCase();
        const referenceNumber = String(req.body?.reference_number || "").trim().toUpperCase();

        if (!captainEmail || !referenceNumber) {
            return res.status(400).json({
                error: "Captain email and registration reference number (e.g. REG-1001) are required."
            });
        }

        const { data: reg, error } = await supabase
            .from("registrations")
            .select("id, reference_number, tournament_id, team_id, status, teams(id, name, captain_name, captain_email)")
            .eq("reference_number", referenceNumber)
            .maybeSingle();

        if (error) {
            return res.status(500).json({ error: error.message });
        }

        const storedEmail = String(reg?.teams?.captain_email || "").trim().toLowerCase();
        if (!reg || !reg.teams || storedEmail !== captainEmail) {
            return res.status(401).json({
                error: "Invalid captain email or registration reference number."
            });
        }

        const sessionToken = signSessionToken({
            role: "team_leader",
            registration_id: reg.id,
            team_id: reg.team_id,
            tournament_id: reg.tournament_id,
            exp: Date.now() + 12 * 60 * 60 * 1000
        });

        res.cookie(TEAM_COOKIE_NAME, sessionToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 12 * 60 * 60 * 1000,
            path: "/"
        });

        res.json({
            message: "Team Leader login successful.",
            team: {
                team_id: reg.team_id,
                team_name: reg.teams.name,
                captain_name: reg.teams.captain_name,
                reference_number: reg.reference_number,
                status: reg.status
            }
        });
    } catch (err) {
        console.error("Team Leader login error:", err);
        res.status(500).json({ error: "Unable to authenticate Team Leader." });
    }
}

function teamLogout(req, res) {
    res.clearCookie(TEAM_COOKIE_NAME, { path: "/", secure: process.env.NODE_ENV === "production" });
    res.json({ message: "Team Leader logged out." });
}

function getTeamMe(req, res) {
    res.json({ teamLeader: req.teamLeader });
}

async function getTeamPortal(req, res) {
    try {
        const { registration_id, team_id, tournament_id } = req.teamLeader;

        const [
            { data: reg, error: rErr },
            { data: players, error: pErr },
            { data: matches, error: mErr },
            { data: allTeams, error: tmErr },
            { data: referees, error: rfErr }
        ] = await Promise.all([
            supabase
                .from("registrations")
                .select("*, tournaments(*), teams(*)")
                .eq("id", registration_id)
                .single(),
            supabase
                .from("players")
                .select("id, name, player_identifier")
                .eq("team_id", team_id)
                .order("id", { ascending: true }),
            supabase
                .from("matches")
                .select("*")
                .eq("tournament_id", tournament_id)
                .order("match_date", { ascending: true })
                .order("match_time", { ascending: true })
                .order("id", { ascending: true }),
            supabase.from("teams").select("id, name"),
            supabase.from("referees").select("id, name")
        ]);

        const firstErr = rErr || pErr || mErr || tmErr || rfErr;
        if (firstErr) return res.status(500).json({ error: firstErr.message });

        const teamMap = new Map((allTeams || []).map(t => [t.id, t.name]));
        const refMap = new Map((referees || []).map(r => [r.id, r.name]));

        const teamMatches = (matches || [])
            .map((m, idx) => ({
                match_number: `Match ${String(idx + 1).padStart(2, "0")}`,
                ...m
            }))
            .filter(m => m.team_a_id === team_id || m.team_b_id === team_id)
            .map(m => ({
                match_id: m.id,
                match_number: m.match_number,
                team_a_name: teamMap.get(m.team_a_id) || "-",
                team_b_name: teamMap.get(m.team_b_id) || "-",
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue,
                referee_name: refMap.get(m.referee_id) || "-",
                status: m.status,
                team_a_score: m.team_a_score,
                team_b_score: m.team_b_score,
                result: m.result
            }));

        const standingsData = await calculateTournamentStandings(tournament_id);

        res.json({
            registration: {
                registration_id: reg.id,
                reference_number: reg.reference_number,
                status: reg.status,
                rejection_reason: reg.rejection_reason,
                registration_date: reg.registration_date
            },
            tournament: {
                tournament_id: reg.tournaments.id,
                tournament_name: reg.tournaments.name,
                sport: reg.tournaments.sport,
                venue: reg.tournaments.location,
                start_date: reg.tournaments.start_date,
                end_date: reg.tournaments.end_date,
                status: reg.tournaments.status,
                min_players: reg.tournaments.min_players ?? 3,
                max_players: reg.tournaments.max_players ?? 15
            },
            team: {
                team_id: reg.teams.id,
                team_name: reg.teams.name,
                captain_name: reg.teams.captain_name,
                captain_phone: reg.teams.captain_phone,
                captain_email: reg.teams.captain_email
            },
            players: (players || []).map(p => ({
                player_id: p.id,
                player_name: p.name,
                player_identifier: p.player_identifier
            })),
            matches: teamMatches,
            standings: standingsData ? standingsData.standings : []
        });
    } catch (err) {
        console.error("Get team portal error:", err);
        res.status(500).json({ error: "Failed to load Team Leader portal." });
    }
}

async function addOwnPlayer(req, res) {
    try {
        const { team_id, tournament_id, registration_status } = req.teamLeader;
        if (registration_status === "Rejected") {
            return res.status(403).json({ error: "Rejected registrations cannot edit players." });
        }

        const cleanName = String(req.body?.player_name || "").trim();
        const cleanIdent = normalizeAthleteCode(req.body?.player_identifier);
        if (!cleanName || !cleanIdent) {
            return res.status(400).json({ error: "Player name and unique Student / Athlete ID are required." });
        }

        const [{ data: tourn }, { count: currentCount }] = await Promise.all([
            supabase.from("tournaments").select("max_players").eq("id", tournament_id).single(),
            supabase.from("players").select("id", { count: "exact", head: true }).eq("team_id", team_id)
        ]);

        const maxP = tourn?.max_players ?? 15;
        if ((currentCount || 0) >= maxP) {
            return res.status(400).json({ error: `Maximum ${maxP} players allowed for this tournament.` });
        }

        const athlete = await resolveOrCreateAthlete({
            player_name: cleanName,
            player_identifier: cleanIdent
        });
        await ensureTeamDoesNotHaveAthlete(team_id, athlete.id);

        const { data, error } = await supabase
            .from("players")
            .insert([{
                team_id,
                name: athlete.full_name,
                player_identifier: athlete.athlete_code,
                athlete_id: athlete.id
            }])
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json({
            player_id: data.id,
            player_name: athlete.full_name,
            player_identifier: athlete.athlete_code
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to add player." });
    }
}

async function updateOwnPlayer(req, res) {
    try {
        const { team_id, registration_status } = req.teamLeader;
        if (registration_status === "Rejected") {
            return res.status(403).json({ error: "Rejected registrations cannot edit players." });
        }

        const playerId = Number(req.params.id);
        const cleanName = String(req.body?.player_name || "").trim();
        const cleanIdent = normalizeAthleteCode(req.body?.player_identifier);
        if (!playerId || !cleanName || !cleanIdent) {
            return res.status(400).json({ error: "Player name and unique Student / Athlete ID are required." });
        }

        const { data: existingPlayer } = await supabase
            .from("players")
            .select("id")
            .eq("id", playerId)
            .eq("team_id", team_id)
            .maybeSingle();

        if (!existingPlayer) return res.status(404).json({ error: "Player not found on your team." });

        const athlete = await resolveOrCreateAthlete({
            player_name: cleanName,
            player_identifier: cleanIdent
        });
        await ensureTeamDoesNotHaveAthlete(team_id, athlete.id, playerId);

        const { data, error } = await supabase
            .from("players")
            .update({
                name: athlete.full_name,
                player_identifier: athlete.athlete_code,
                athlete_id: athlete.id
            })
            .eq("id", playerId)
            .eq("team_id", team_id)
            .select()
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });

        res.json({
            player_id: data.id,
            player_name: athlete.full_name,
            player_identifier: athlete.athlete_code
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to update player." });
    }
}

async function deleteOwnPlayer(req, res) {
    try {
        const { team_id, tournament_id, registration_status } = req.teamLeader;
        if (registration_status === "Rejected") {
            return res.status(403).json({ error: "Rejected registrations cannot edit players." });
        }

        const playerId = Number(req.params.id);
        const [{ data: tourn }, { count: currentCount }] = await Promise.all([
            supabase.from("tournaments").select("min_players").eq("id", tournament_id).single(),
            supabase.from("players").select("id", { count: "exact", head: true }).eq("team_id", team_id)
        ]);

        const minP = tourn?.min_players ?? 3;
        if ((currentCount || 0) <= minP) {
            return res.status(400).json({ error: `Team must keep at least ${minP} players.` });
        }

        const { data, error } = await supabase
            .from("players")
            .delete()
            .eq("id", playerId)
            .eq("team_id", team_id)
            .select("id")
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Player not found on your team." });

        res.json({ message: "Player removed." });
    } catch (err) {
        res.status(500).json({ error: "Failed to remove player." });
    }
}

module.exports = {
    teamLogin,
    teamLogout,
    getTeamMe,
    getTeamPortal,
    addOwnPlayer,
    updateOwnPlayer,
    deleteOwnPlayer
};
