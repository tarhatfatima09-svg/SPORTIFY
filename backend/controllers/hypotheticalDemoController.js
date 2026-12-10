const { getDemoAthleteOverview, getDemoRecoveryScenarios, generateDemoRecoveryPlan } = require("../services/hypotheticalDemoService");

async function getAthleteDemo(req, res) {
    try {
        const minutes = Number(req.query.min_recovery_minutes ?? 720);
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return res.status(400).json({ error: "Recovery interval must be between 0 and 1440 minutes." });
        res.json(await getDemoAthleteOverview(minutes));
    } catch (err) { res.status(500).json({ error: err.message || "Unable to load hypothetical athlete data." }); }
}

async function getRecoveryScenarios(req, res) {
    try { res.json({ scenarios: await getDemoRecoveryScenarios(), demo: true }); }
    catch (err) { res.status(500).json({ error: err.message || "Unable to load hypothetical scenarios." }); }
}

async function postRecoveryPlan(req, res) {
    try {
        const minutes = Number(req.body?.min_recovery_minutes ?? 720);
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return res.status(400).json({ error: "Recovery interval must be between 0 and 1440 minutes." });
        res.json(await generateDemoRecoveryPlan(String(req.body?.scenario_id || ""), minutes));
    } catch (err) { res.status(err.status || 500).json({ error: err.message || "Unable to simulate the hypothetical incident." }); }
}

module.exports = { getAthleteDemo, getRecoveryScenarios, postRecoveryPlan };
