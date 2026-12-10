const supabase = require("../supabase");
const {
    normalizeAthleteCode,
    resolveOrCreateAthlete,
    ensureTeamDoesNotHaveAthlete,
    detectAthleteConflictsForSchedule
} = require("../services/athleteConflictService");

async function checkTeamScheduledConflictsForRoster(teamId) {
    const { data: teamMatches } = await supabase
        .from("matches")
        .select("*")
        .eq("status", "Scheduled")
        .or(`team_a_id.eq.${teamId},team_b_id.eq.${teamId}`);

    const warnings = [];
    for (const m of (teamMatches || [])) {
        const { conflicts } = await detectAthleteConflictsForSchedule({
            match_id: m.id,
            tournament_id: m.tournament_id,
            team_a_id: m.team_a_id,
            team_b_id: m.team_b_id,
            match_date: m.match_date,
            match_time: m.match_time,
            venue: m.venue
        });
        warnings.push(...conflicts);
    }
    return warnings;
}

async function getPlayers(req, res) {
    try {
        const { team_id } = req.query;
        let query = supabase
            .from("players")
            .select("id, team_id, name, player_identifier, athlete_id, teams(name), athletes(athlete_code, full_name)")
            .order("id", { ascending: false });
        if (team_id) query = query.eq("team_id", Number(team_id));

        const { data, error } = await query;
        if (error) return res.status(500).json({ error: error.message });

        res.json((data || []).map(p => ({
            player_id: p.id,
            team_id: p.team_id,
            athlete_id: p.athlete_id,
            player_name: p.athletes?.full_name || p.name,
            player_identifier: p.athletes?.athlete_code || p.player_identifier,
            team_name: p.teams?.name || "-"
        })));
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch players." });
    }
}

async function addPlayer(req, res) {
    try {
        const { team_id, player_name, player_identifier } = req.body;
        const tid = Number(team_id);
        const cleanName = String(player_name || "").trim();
        const cleanIdent = normalizeAthleteCode(player_identifier);

        if (!tid || !cleanName || !cleanIdent) {
            return res.status(400).json({ error: "Team, player name, and unique athlete/registration ID are required." });
        }

        const [{ data: reg }, { count: currentCount }] = await Promise.all([
            supabase.from("registrations").select("tournaments(max_players)").eq("team_id", tid).eq("status", "Approved").maybeSingle(),
            supabase.from("players").select("id", { count: "exact", head: true }).eq("team_id", tid)
        ]);

        const maxP = reg?.tournaments?.max_players;
        if (maxP && (currentCount || 0) >= maxP) {
            return res.status(400).json({ error: `Team already has the maximum ${maxP} players allowed.` });
        }

        const athlete = await resolveOrCreateAthlete({
            player_name: cleanName,
            player_identifier: cleanIdent
        });

        await ensureTeamDoesNotHaveAthlete(tid, athlete.id);

        const { data, error } = await supabase
            .from("players")
            .insert([{
                team_id: tid,
                name: athlete.full_name,
                player_identifier: athlete.athlete_code,
                athlete_id: athlete.id
            }])
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });

        const rosterConflicts = await checkTeamScheduledConflictsForRoster(tid);

        res.status(201).json({
            player_id: data.id,
            team_id: data.team_id,
            athlete_id: athlete.id,
            player_name: athlete.full_name,
            player_identifier: athlete.athlete_code,
            schedule_warnings: rosterConflicts
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to add player." });
    }
}

async function updatePlayer(req, res) {
    try {
        const id = Number(req.params.id);
        const cleanName = String(req.body?.player_name || "").trim();
        const cleanIdent = normalizeAthleteCode(req.body?.player_identifier);

        if (!id || !cleanName || !cleanIdent) {
            return res.status(400).json({ error: "Player name and unique athlete/registration ID are required." });
        }

        const { data: existingPlayer } = await supabase
            .from("players")
            .select("id, team_id, athlete_id")
            .eq("id", id)
            .maybeSingle();

        if (!existingPlayer) return res.status(404).json({ error: "Player not found." });

        const athlete = await resolveOrCreateAthlete({
            player_name: cleanName,
            player_identifier: cleanIdent
        });

        await ensureTeamDoesNotHaveAthlete(existingPlayer.team_id, athlete.id, id);

        const { data, error } = await supabase
            .from("players")
            .update({
                name: athlete.full_name,
                player_identifier: athlete.athlete_code,
                athlete_id: athlete.id
            })
            .eq("id", id)
            .select()
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });

        const rosterConflicts = await checkTeamScheduledConflictsForRoster(existingPlayer.team_id);

        res.json({
            player_id: data.id,
            team_id: data.team_id,
            athlete_id: athlete.id,
            player_name: athlete.full_name,
            player_identifier: athlete.athlete_code,
            schedule_warnings: rosterConflicts
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to update player." });
    }
}

async function deletePlayer(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: player } = await supabase.from("players").select("id, team_id").eq("id", id).maybeSingle();
        if (!player) return res.status(404).json({ error: "Player not found." });

        const [{ data: reg }, { count: currentCount }] = await Promise.all([
            supabase.from("registrations").select("tournaments(min_players)").eq("team_id", player.team_id).eq("status", "Approved").maybeSingle(),
            supabase.from("players").select("id", { count: "exact", head: true }).eq("team_id", player.team_id)
        ]);

        const minP = reg?.tournaments?.min_players;
        if (minP && (currentCount || 0) <= minP) {
            return res.status(400).json({ error: `Cannot remove player: team must maintain at least ${minP} players.` });
        }

        const { error } = await supabase.from("players").delete().eq("id", id);
        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Player removed successfully." });
    } catch (err) {
        res.status(500).json({ error: "Failed to remove player." });
    }
}

module.exports = { getPlayers, addPlayer, updatePlayer, deletePlayer };
