const supabase = require("../supabase");
const { generateRefereeToken } = require("../utils/security");
const { detectAthleteConflictsForSchedule } = require("../services/athleteConflictService");

function timeToMinutes(t) {
    const [h, m] = String(t || "00:00").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
}

async function validateMatchScheduling({
    tournament_id,
    team_a_id,
    team_b_id,
    referee_id,
    match_date,
    match_time,
    venue,
    excludeMatchId = null
}) {
    const tid = Number(tournament_id);
    const aId = Number(team_a_id);
    const bId = Number(team_b_id);
    const rId = Number(referee_id);

    if (!tid || !aId || !bId || !rId || !match_date || !match_time) {
        return { status: 400, error: "Tournament, Team A, Team B, Referee, match date, and match time are required." };
    }
    if (aId === bId) return { status: 400, error: "Team A and Team B cannot be the same team." };

    const [{ data: tournament }, { data: regs }, { data: referee }, { data: sameDayMatches }] = await Promise.all([
        supabase.from("tournaments").select("id, start_date, end_date").eq("id", tid).maybeSingle(),
        supabase.from("registrations").select("team_id").eq("tournament_id", tid).eq("status", "Approved").in("team_id", [aId, bId]),
        supabase.from("referees").select("id").eq("id", rId).maybeSingle(),
        supabase.from("matches").select("id, team_a_id, team_b_id, referee_id, match_time, venue").eq("match_date", match_date).eq("status", "Scheduled")
    ]);

    if (!tournament) return { status: 404, error: "Selected tournament was not found." };

    const startStr = String(tournament.start_date).slice(0, 10);
    const endStr = String(tournament.end_date).slice(0, 10);
    if (match_date < startStr || match_date > endStr) {
        return { status: 400, error: `Match date must fall within the tournament dates (${startStr} to ${endStr}).` };
    }

    if ((regs || []).length < 2) {
        return { status: 400, error: "Both teams must have Approved registration in the selected tournament." };
    }
    if (!referee) return { status: 404, error: "Selected referee was not found." };

    const targetMins = timeToMinutes(match_time);
    const cleanVenue = String(venue || "").trim().toLowerCase();

    for (const m of (sameDayMatches || [])) {
        if (excludeMatchId && m.id === excludeMatchId) continue;
        const diff = Math.abs(timeToMinutes(m.match_time) - targetMins);
        if (diff < 120) {
            if ([m.team_a_id, m.team_b_id].includes(aId) || [m.team_a_id, m.team_b_id].includes(bId)) {
                return { status: 409, error: `Team scheduling conflict: one of the selected teams already has a scheduled match at ${m.match_time}.` };
            }
            if (m.referee_id === rId) {
                return { status: 409, error: `Referee scheduling conflict: selected referee already has a match assigned at ${m.match_time}.` };
            }
            if (cleanVenue && String(m.venue || "").trim().toLowerCase() === cleanVenue) {
                return { status: 409, error: `Venue conflict: "${venue}" already has a scheduled match at ${m.match_time}.` };
            }
        }
    }

    // Feature 1: Cross-Tournament & Cross-Sport Athlete Clash & Recovery Detection
    const { min_recovery_minutes, conflicts } = await detectAthleteConflictsForSchedule({
        match_id: excludeMatchId,
        tournament_id: tid,
        team_a_id: aId,
        team_b_id: bId,
        match_date,
        match_time,
        venue
    });

    if (conflicts.length > 0) {
        const first = conflicts[0];
        return {
            status: 409,
            error: `Athlete conflict detected for ${first.athlete_name} (${first.athlete_code}): ${first.conflict_type} with "${first.conflicting_match_teams}" (${first.conflicting_tournament_name}) on ${first.conflicting_match_date} at ${first.conflicting_match_time}. ${first.recommended_action}`,
            min_recovery_minutes,
            conflicts
        };
    }

    return null;
}

async function checkScheduleConflicts(req, res) {
    try {
        const { tournament_id, team_a_id, team_b_id, referee_id, match_date, match_time, venue, match_id } = req.body;
        if (!tournament_id || !team_a_id || !team_b_id || !match_date || !match_time) {
            return res.json({ min_recovery_minutes: 120, conflicts: [], schedule_error: null });
        }

        const { min_recovery_minutes, conflicts } = await detectAthleteConflictsForSchedule({
            match_id: match_id ? Number(match_id) : null,
            tournament_id: Number(tournament_id),
            team_a_id: Number(team_a_id),
            team_b_id: Number(team_b_id),
            match_date,
            match_time,
            venue
        });

        let schedule_error = null;
        if (referee_id && venue) {
            const validation = await validateMatchScheduling({
                tournament_id, team_a_id, team_b_id, referee_id, match_date, match_time, venue,
                excludeMatchId: match_id ? Number(match_id) : null
            });
            if (validation) schedule_error = validation.error;
        }

        res.json({ min_recovery_minutes, conflicts, schedule_error });
    } catch (err) {
        res.status(500).json({ error: "Failed to check schedule conflicts." });
    }
}

async function getMatches(req, res) {
    try {
        const { tournament_id } = req.query;
        let query = supabase
            .from("matches")
            .select("*")
            .order("match_date", { ascending: true })
            .order("match_time", { ascending: true })
            .order("id", { ascending: true });

        if (tournament_id) query = query.eq("tournament_id", Number(tournament_id));

        const [{ data: matches, error }, { data: tournaments }, { data: teams }, { data: referees }] = await Promise.all([
            query,
            supabase.from("tournaments").select("id, name, sport"),
            supabase.from("teams").select("id, name"),
            supabase.from("referees").select("id, name")
        ]);

        if (error) return res.status(500).json({ error: error.message });

        const tMap = new Map((tournaments || []).map(t => [t.id, t]));
        const teamMap = new Map((teams || []).map(t => [t.id, t.name]));
        const refMap = new Map((referees || []).map(r => [r.id, r.name]));

        const counters = new Map();
        const numbered = (matches || []).map(m => {
            const nextNum = (counters.get(m.tournament_id) || 0) + 1;
            counters.set(m.tournament_id, nextNum);
            return {
                match_number: `Match ${String(nextNum).padStart(2, "0")}`,
                match_id: m.id,
                tournament_id: m.tournament_id,
                team_a_id: m.team_a_id,
                team_b_id: m.team_b_id,
                referee_id: m.referee_id,
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue,
                status: m.status,
                team_a_score: m.team_a_score,
                team_b_score: m.team_b_score,
                result: m.result,
                token_used_at: m.token_used_at,
                token_expires_at: m.token_expires_at,
                has_token: Boolean(m.access_token_hash),
                tournament_name: tMap.get(m.tournament_id)?.name || "-",
                sport: tMap.get(m.tournament_id)?.sport || "-",
                team_a_name: teamMap.get(m.team_a_id) || "-",
                team_b_name: teamMap.get(m.team_b_id) || "-",
                referee_name: refMap.get(m.referee_id) || "-"
            };
        });

        res.json(numbered);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch fixtures." });
    }
}

async function createMatch(req, res) {
    try {
        const { tournament_id, team_a_id, team_b_id, referee_id, match_date, match_time, venue } = req.body;
        if (!venue || !String(venue).trim()) {
            return res.status(400).json({ error: "Match venue is required." });
        }

        const validation = await validateMatchScheduling({
            tournament_id, team_a_id, team_b_id, referee_id, match_date, match_time, venue
        });
        if (validation) {
            return res.status(validation.status || 400).json({
                error: validation.error,
                conflicts: validation.conflicts || []
            });
        }

        const { rawToken, tokenHash } = generateRefereeToken();
        const expiresAt = new Date(`${match_date}T23:59:59Z`);
        expiresAt.setDate(expiresAt.getDate() + 7);

        const { data, error } = await supabase
            .from("matches")
            .insert([{
                tournament_id: Number(tournament_id),
                team_a_id: Number(team_a_id),
                team_b_id: Number(team_b_id),
                referee_id: Number(referee_id),
                match_date,
                match_time,
                venue: String(venue).trim(),
                status: "Scheduled",
                access_token_hash: tokenHash,
                token_expires_at: expiresAt.toISOString()
            }])
            .select("id")
            .single();

        if (error) return res.status(400).json({ error: error.message });

        res.status(201).json({
            match_id: data.id,
            message: "Match fixture scheduled and referee score-entry link generated.",
            referee_link: `/referee-score.html?token=${rawToken}`
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to schedule match." });
    }
}

async function updateMatch(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: existing } = await supabase.from("matches").select("*").eq("id", id).maybeSingle();
        if (!existing) return res.status(404).json({ error: "Match not found." });

        if (existing.status === "Completed") {
            return res.status(400).json({
                error: "Completed matches cannot be rescheduled or modified here. Use Scores & Results for score corrections."
            });
        }

        const { tournament_id, team_a_id, team_b_id, referee_id, match_date, match_time, venue, status } = req.body;
        const allowedStatus = ["Scheduled", "Postponed", "Cancelled"];
        const nextStatus = status && allowedStatus.includes(status) ? status : existing.status;

        if (!venue || !String(venue).trim()) return res.status(400).json({ error: "Match venue is required." });

        if (nextStatus === "Scheduled") {
            const validation = await validateMatchScheduling({
                tournament_id: tournament_id || existing.tournament_id,
                team_a_id: team_a_id || existing.team_a_id,
                team_b_id: team_b_id || existing.team_b_id,
                referee_id: referee_id || existing.referee_id,
                match_date: match_date || existing.match_date,
                match_time: match_time || existing.match_time,
                venue,
                excludeMatchId: id
            });
            if (validation) {
                return res.status(validation.status || 400).json({
                    error: validation.error,
                    conflicts: validation.conflicts || []
                });
            }
        }

        const { error } = await supabase
            .from("matches")
            .update({
                tournament_id: Number(tournament_id || existing.tournament_id),
                team_a_id: Number(team_a_id || existing.team_a_id),
                team_b_id: Number(team_b_id || existing.team_b_id),
                referee_id: Number(referee_id || existing.referee_id),
                match_date: match_date || existing.match_date,
                match_time: match_time || existing.match_time,
                venue: String(venue).trim(),
                status: nextStatus
            })
            .eq("id", id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Match fixture updated successfully.", match_id: id });
    } catch (err) {
        res.status(500).json({ error: "Failed to update match." });
    }
}

async function regenerateRefereeLink(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: existing } = await supabase
            .from("matches")
            .select("id, match_date, status")
            .eq("id", id)
            .maybeSingle();

        if (!existing) return res.status(404).json({ error: "Match not found." });
        if (existing.status === "Completed") return res.status(400).json({ error: "Cannot generate a new link for an already completed match." });
        if (existing.status === "Cancelled") return res.status(400).json({ error: "Cannot generate a link for a cancelled match." });

        const { rawToken, tokenHash } = generateRefereeToken();
        const expiresAt = new Date(`${String(existing.match_date).slice(0, 10)}T23:59:59Z`);
        expiresAt.setDate(expiresAt.getDate() + 7);

        const { error } = await supabase
            .from("matches")
            .update({
                access_token_hash: tokenHash,
                token_expires_at: expiresAt.toISOString(),
                token_used_at: null
            })
            .eq("id", id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ match_id: id, referee_link: `/referee-score.html?token=${rawToken}` });
    } catch (err) {
        res.status(500).json({ error: "Failed to generate referee link." });
    }
}

async function deleteMatch(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: existing } = await supabase.from("matches").select("status").eq("id", id).maybeSingle();
        if (!existing) return res.status(404).json({ error: "Match not found." });
        if (existing.status === "Completed") return res.status(409).json({ error: "Completed matches cannot be deleted." });

        const { error } = await supabase.from("matches").delete().eq("id", id);
        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Match deleted successfully." });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete match." });
    }
}

module.exports = {
    validateMatchScheduling,
    checkScheduleConflicts,
    getMatches,
    createMatch,
    updateMatch,
    regenerateRefereeLink,
    deleteMatch
};
