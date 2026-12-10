const supabase = require("../supabase");
const { formatMatchResult } = require("../utils/standings");
const security = require("../utils/security");

function mapReferee(r, activeCount = 0) {
    return {
        referee_id: r.id,
        referee_name: r.name,
        phone: r.phone,
        email: r.email,
        expertise: r.expertise,
        availability: r.availability,
        active_matches: activeCount
    };
}

async function getReferees(req, res) {
    try {
        const [{ data: refs, error: rErr }, { data: matches }] = await Promise.all([
            supabase.from("referees").select("*").order("id", { ascending: false }),
            supabase.from("matches").select("referee_id").eq("status", "Scheduled")
        ]);
        if (rErr) return res.status(500).json({ error: rErr.message });

        const counts = new Map();
        (matches || []).forEach(m => counts.set(m.referee_id, (counts.get(m.referee_id) || 0) + 1));

        res.json((refs || []).map(r => mapReferee(r, counts.get(r.id) || 0)));
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch referees." });
    }
}

async function createReferee(req, res) {
    try {
        const { referee_name, phone, email, expertise, availability } = req.body;
        if (!referee_name || !phone || !expertise) {
            return res.status(400).json({ error: "Referee name, phone, and sport expertise are required." });
        }

        const { data, error } = await supabase
            .from("referees")
            .insert([{
                name: String(referee_name).trim(),
                phone: String(phone).trim(),
                email: String(email || "").trim() || null,
                expertise: String(expertise).trim(),
                availability: availability || "Available"
            }])
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(mapReferee(data));
    } catch (err) {
        res.status(500).json({ error: "Failed to add referee." });
    }
}

async function updateReferee(req, res) {
    try {
        const id = Number(req.params.id);
        const { referee_name, phone, email, expertise, availability } = req.body;
        if (!id || !referee_name || !phone || !expertise) {
            return res.status(400).json({ error: "Referee name, phone, and sport expertise are required." });
        }

        const { data, error } = await supabase
            .from("referees")
            .update({
                name: String(referee_name).trim(),
                phone: String(phone).trim(),
                email: String(email || "").trim() || null,
                expertise: String(expertise).trim(),
                availability: availability || "Available"
            })
            .eq("id", id)
            .select()
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Referee not found." });
        res.json(mapReferee(data));
    } catch (err) {
        res.status(500).json({ error: "Failed to update referee." });
    }
}

async function deleteReferee(req, res) {
    try {
        const id = Number(req.params.id);
        const { count: anyCount } = await supabase
            .from("matches")
            .select("id", { count: "exact", head: true })
            .eq("referee_id", id);

        if ((anyCount || 0) > 0) {
            return res.status(409).json({
                error: "Cannot delete referee assigned to active or completed matches. Set availability to Unavailable instead."
            });
        }

        const { error } = await supabase.from("referees").delete().eq("id", id);
        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Referee deleted successfully." });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete referee." });
    }
}

// ==================== SECTION C: REFEREE TOKEN SCORE ENTRY ====================

async function getMatchByToken(req, res) {
    try {
        const rawToken = String(req.query.token || "").trim();
        if (!rawToken) return res.status(400).json({ error: "Missing referee score-entry token." });

        const tokenHash = security.hashToken(rawToken);
        const { data: match, error } = await supabase
            .from("matches")
            .select("*, tournaments(name, sport)")
            .eq("access_token_hash", tokenHash)
            .maybeSingle();

        if (error) return res.status(500).json({ error: error.message });
        if (!match) return res.status(404).json({ error: "Invalid referee link. No matching fixture found." });
        if (match.token_used_at) return res.status(409).json({ error: "This score-entry link has already been used." });
        if (match.token_expires_at && new Date(match.token_expires_at) < new Date()) {
            return res.status(410).json({ error: "This score-entry link has expired." });
        }
        if (match.status === "Completed") return res.status(409).json({ error: "Match score has already been submitted." });
        if (match.status === "Cancelled" || match.status === "Postponed") {
            return res.status(400).json({ error: `Score entry is disabled because this match is ${match.status}.` });
        }

        const [{ data: tMatches }, { data: teams }] = await Promise.all([
            supabase.from("matches").select("id").eq("tournament_id", match.tournament_id).order("match_date", { ascending: true }).order("match_time", { ascending: true }).order("id", { ascending: true }),
            supabase.from("teams").select("id, name").in("id", [match.team_a_id, match.team_b_id])
        ]);

        const teamMap = new Map((teams || []).map(t => [t.id, t.name]));
        const idx = (tMatches || []).findIndex(x => x.id === match.id);
        const matchNumber = `Match ${String((idx >= 0 ? idx : 0) + 1).padStart(2, "0")}`;

        res.json({
            match_number: matchNumber,
            tournament_name: match.tournaments?.name || "-",
            sport: match.tournaments?.sport || "-",
            team_a_name: teamMap.get(match.team_a_id) || "Team A",
            team_b_name: teamMap.get(match.team_b_id) || "Team B",
            match_date: match.match_date,
            match_time: match.match_time,
            venue: match.venue
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to verify referee link." });
    }
}

async function submitRefereeScore(req, res) {
    try {
        const rawToken = String(req.body?.token || "").trim();
        const scoreA = Number(req.body?.team_a_score);
        const scoreB = Number(req.body?.team_b_score);

        if (!rawToken) return res.status(400).json({ error: "Missing referee access token." });
        if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
            return res.status(400).json({ error: "Scores must be valid non-negative whole numbers." });
        }

        const tokenHash = security.hashToken(rawToken);
        const { data: match, error } = await supabase
            .from("matches")
            .select("*")
            .eq("access_token_hash", tokenHash)
            .maybeSingle();

        if (error) return res.status(500).json({ error: error.message });
        if (!match) return res.status(404).json({ error: "Invalid referee access link." });
        if (match.token_used_at || match.status === "Completed") {
            return res.status(409).json({ error: "Score has already been submitted for this match." });
        }
        if (match.token_expires_at && new Date(match.token_expires_at) < new Date()) {
            return res.status(410).json({ error: "This referee link has expired." });
        }
        if (match.status === "Cancelled" || match.status === "Postponed") {
            return res.status(400).json({ error: `Cannot submit score for a ${match.status} match.` });
        }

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
        const { data: updated, error: updErr } = await supabase
            .from("matches")
            .update({
                team_a_score: scoreA,
                team_b_score: scoreB,
                result: resultText,
                status: "Completed",
                token_used_at: nowIso,
                result_submitted_at: nowIso
            })
            .eq("id", match.id)
            .is("token_used_at", null)
            .eq("status", "Scheduled")
            .select("id")
            .maybeSingle();

        if (updErr) return res.status(500).json({ error: updErr.message });
        if (!updated) return res.status(409).json({ error: "Score was already submitted for this match." });

        res.json({
            message: "Final score submitted successfully. Thank you for recording the match result.",
            result: resultText,
            team_a_score: scoreA,
            team_b_score: scoreB
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to submit final score." });
    }
}

module.exports = {
    getReferees,
    createReferee,
    updateReferee,
    deleteReferee,
    getMatchByToken,
    submitRefereeScore
};
