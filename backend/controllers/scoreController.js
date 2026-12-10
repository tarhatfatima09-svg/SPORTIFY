const supabase = require("../supabase");
const { calculateTournamentStandings, formatMatchResult } = require("../utils/standings");

async function getAdminScores(req, res) {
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
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue,
                status: m.status,
                team_a_score: m.team_a_score,
                team_b_score: m.team_b_score,
                result: m.result,
                result_submitted_at: m.result_submitted_at,
                result_updated_at: m.result_updated_at,
                tournament_name: tMap.get(m.tournament_id)?.name || "-",
                sport: tMap.get(m.tournament_id)?.sport || "-",
                team_a_name: teamMap.get(m.team_a_id) || "-",
                team_b_name: teamMap.get(m.team_b_id) || "-",
                referee_name: refMap.get(m.referee_id) || "-"
            };
        });

        res.json(numbered);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch match scores." });
    }
}

async function updateMatchScore(req, res) {
    try {
        const matchId = Number(req.params.matchId);
        const scoreA = Number(req.body?.team_a_score);
        const scoreB = Number(req.body?.team_b_score);

        if (!matchId || !Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
            return res.status(400).json({ error: "Valid match ID and non-negative integer scores are required." });
        }

        const { data: match } = await supabase
            .from("matches")
            .select("*")
            .eq("id", matchId)
            .maybeSingle();

        if (!match) return res.status(404).json({ error: "Match not found." });
        if (match.status === "Cancelled") return res.status(400).json({ error: "Cannot record scores for a cancelled match." });

        const { data: teams } = await supabase
            .from("teams")
            .select("id, name")
            .in("id", [match.team_a_id, match.team_b_id]);
        const teamMap = new Map((teams || []).map(t => [t.id, t.name]));

        const resultText = formatMatchResult(
            teamMap.get(match.team_a_id) || "Team A",
            teamMap.get(match.team_b_id) || "Team B",
            scoreA,
            scoreB
        );

        const nowIso = new Date().toISOString();
        const { error } = await supabase
            .from("matches")
            .update({
                team_a_score: scoreA,
                team_b_score: scoreB,
                result: resultText,
                status: "Completed",
                token_used_at: match.token_used_at || nowIso,
                result_submitted_at: match.result_submitted_at || nowIso,
                result_updated_at: nowIso
            })
            .eq("id", matchId);

        if (error) return res.status(400).json({ error: error.message });

        const standings = await calculateTournamentStandings(match.tournament_id);

        res.json({
            message: "Match score updated and standings recalculated.",
            match_id: matchId,
            team_a_score: scoreA,
            team_b_score: scoreB,
            result: resultText,
            standings: standings ? standings.standings : []
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to update match score." });
    }
}

module.exports = { getAdminScores, updateMatchScore };
