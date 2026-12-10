const supabase = require("../supabase");
const {
    normalizeAthleteCode,
    normalizeName,
    setMinRecoveryMinutes,
    scanAllScheduledAthleteConflicts
} = require("../services/athleteConflictService");

async function getAthletesOverview(req, res) {
    try {
        const result = await scanAllScheduledAthleteConflicts();
        res.json(result);
    } catch (err) {
        console.error("Get athletes overview error:", err);
        res.status(err.status || 500).json({ error: err.message || "Failed to inspect athlete availability." });
    }
}

async function createAthlete(req, res) {
    try {
        const full_name = normalizeName(req.body?.full_name);
        const athlete_code = normalizeAthleteCode(req.body?.athlete_code);
        const email = req.body?.email ? String(req.body.email).trim() : null;
        const phone = req.body?.phone ? String(req.body.phone).trim() : null;

        if (!full_name || !athlete_code) {
            return res.status(400).json({ error: "Full name and unique athlete ID are required." });
        }

        const { data: existing } = await supabase
            .from("athletes")
            .select("id, full_name")
            .eq("athlete_code", athlete_code)
            .maybeSingle();

        if (existing) {
            return res.status(409).json({
                error: `Duplicate athlete identifier "${athlete_code}": already registered to "${existing.full_name}".`
            });
        }

        const { data, error } = await supabase
            .from("athletes")
            .insert([{ athlete_code, full_name, email, phone }])
            .select("id, athlete_code, full_name, created_at")
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        res.status(500).json({ error: "Failed to create athlete identity." });
    }
}

async function updateAthlete(req, res) {
    try {
        const id = Number(req.params.id);
        const full_name = normalizeName(req.body?.full_name);
        const athlete_code = normalizeAthleteCode(req.body?.athlete_code);

        if (!id || !full_name || !athlete_code) {
            return res.status(400).json({ error: "Athlete ID, full name, and unique athlete code are required." });
        }

        const { data: dup } = await supabase
            .from("athletes")
            .select("id")
            .eq("athlete_code", athlete_code)
            .neq("id", id)
            .maybeSingle();

        if (dup) {
            return res.status(409).json({ error: `Athlete identifier "${athlete_code}" is already in use.` });
        }

        const { data, error } = await supabase
            .from("athletes")
            .update({ full_name, athlete_code })
            .eq("id", id)
            .select("id, athlete_code, full_name")
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Athlete not found." });

        // Keep linked players' identifier synced
        await supabase
            .from("players")
            .update({ player_identifier: athlete_code, name: full_name })
            .eq("athlete_id", id);

        res.json(data);
    } catch (err) {
        res.status(500).json({ error: "Failed to update athlete identity." });
    }
}

async function updateRecoverySettings(req, res) {
    try {
        const updated = await setMinRecoveryMinutes(req.body?.min_recovery_minutes);
        res.json({ min_recovery_minutes: updated, message: `Minimum recovery interval updated to ${updated} minutes.` });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to update recovery settings." });
    }
}

module.exports = {
    getAthletesOverview,
    createAthlete,
    updateAthlete,
    updateRecoverySettings
};
