const supabase = require("../supabase");
const { loadRecoveryContext, generateRecoveryPlans, applyRecoveryPlan } = require("../services/recoveryService");

async function getRecoveryOptions(req, res) {
    try {
        const context = await loadRecoveryContext();
        res.json({
            matches: context.matches.filter(m => m.status === "Scheduled").map(m => ({ match_id: m.id, tournament_id: m.tournament_id, tournament_name: context.tournamentMap.get(Number(m.tournament_id))?.name || "-", teams: `${context.teamMap.get(Number(m.team_a_id))?.name || "-"} vs ${context.teamMap.get(Number(m.team_b_id))?.name || "-"}`, match_date: m.match_date, match_time: String(m.match_time).slice(0,5), venue: m.venue, referee_id: m.referee_id, referee_name: context.refereeMap.get(Number(m.referee_id))?.name || "-" })),
            venues: [...new Set(context.matches.map(m => m.venue).filter(Boolean))],
            referees: context.referees.map(({ id, name, expertise, availability }) => ({ id, name, expertise, availability })),
            teams: context.teams.map(({ id, name }) => ({ id, name }))
        });
    } catch (err) { res.status(500).json({ error: err.message || "Failed to load recovery options." }); }
}

async function getRecoveryAudits(req, res) {
    try {
        const { data, error } = await supabase.from("schedule_recovery_audits").select("id, admin_username, incident_type, incident_summary, selected_plan_label, plan_summary, changed_fixtures, applied_at").order("applied_at", { ascending: false }).limit(25);
        if (error) return res.status(500).json({ error: error.message });
        res.json(data || []);
    } catch (err) { res.status(500).json({ error: "Failed to load recovery audit history." }); }
}

async function createRecoveryPlans(req, res) {
    try {
        const incident = validateIncident(req.body?.incident);
        res.json(await generateRecoveryPlans(incident));
    } catch (err) { res.status(err.status || 500).json({ error: err.message || "Failed to generate recovery plans." }); }
}

async function approveRecoveryPlan(req, res) {
    try {
        const payload = { ...req.body, incident: validateIncident(req.body?.incident) };
        const result = await applyRecoveryPlan(req, payload);
        res.json({ message: "Recovery plan applied and recorded.", ...result });
    } catch (err) { res.status(err.status || 500).json({ error: err.message || "Failed to apply recovery plan." }); }
}

function validateIncident(value) {
    const input = value && typeof value === "object" ? value : {};
    const allowed = ["venue_unavailable", "referee_unavailable", "match_delayed", "team_withdrawn"];
    const incident = { type: input.type, reason: String(input.reason || "").trim().slice(0, 500) };
    const validId = value => Number.isInteger(Number(value)) && Number(value) > 0;
    const validDateTime = (date, time) => /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) && /^\d{2}:\d{2}$/.test(String(time || "")) && !Number.isNaN(Date.parse(`${date}T${time}:00Z`));
    const validDuration = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 10080;
    if (!allowed.includes(incident.type)) throw Object.assign(new Error("Choose a valid incident type."), { status: 400 });
    if (incident.type === "venue_unavailable") {
        if (!String(input.venue || "").trim() || !validDateTime(input.date, input.time) || !validDuration(input.duration_minutes)) throw Object.assign(new Error("Venue, valid date and time, and duration are required."), { status: 400 });
        Object.assign(incident, { venue: String(input.venue).trim().slice(0, 200), date: input.date, time: input.time, duration_minutes: Number(input.duration_minutes) });
    }
    if (incident.type === "referee_unavailable") {
        if (!validId(input.referee_id) || !validDateTime(input.date, input.time) || !validDuration(input.duration_minutes)) throw Object.assign(new Error("Choose a referee and enter a valid outage date, time, and duration."), { status: 400 });
        Object.assign(incident, { referee_id: Number(input.referee_id), date: input.date, time: input.time, duration_minutes: Number(input.duration_minutes) });
    }
    if (incident.type === "match_delayed") {
        if (!validId(input.match_id)) throw Object.assign(new Error("Choose a scheduled match."), { status: 400 });
        const delay = input.delay_minutes ?? input.duration_minutes ?? 60;
        if (!validDuration(delay)) throw Object.assign(new Error("Delay must be between 1 and 10080 minutes."), { status: 400 });
        Object.assign(incident, { match_id: Number(input.match_id), delay_minutes: Number(delay) });
    }
    if (incident.type === "team_withdrawn") {
        if (!validId(input.team_id)) throw Object.assign(new Error("Choose a team."), { status: 400 });
        incident.team_id = Number(input.team_id);
    }
    return incident;
}

module.exports = { getRecoveryOptions, getRecoveryAudits, createRecoveryPlans, approveRecoveryPlan, validateIncident };
