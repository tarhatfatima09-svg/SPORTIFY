// Database-backed, read-only demo services. Incident definitions stay in the
// local fictional CSV; all schedule/roster records are read from Supabase DEMO rows.
const fs = require("fs");
const path = require("path");
const { scanAllScheduledAthleteConflicts } = require("./athleteConflictService");
const { loadRecoveryContext, planRecovery } = require("./recoveryService");

const DATA_DIR = path.join(__dirname, "../../test-data/sportify_hypothetical_dataset");

function parseCsvLine(line) {
    const fields = [];
    let value = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i += 1; }
        else if (char === '"') quoted = !quoted;
        else if (char === "," && !quoted) { fields.push(value); value = ""; }
        else value += char;
    }
    fields.push(value);
    return fields;
}

function readCsv(file) {
    const lines = fs.readFileSync(path.join(DATA_DIR, `${file}.csv`), "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const headers = parseCsvLine(lines.shift());
    return lines.filter(Boolean).map(line => Object.fromEntries(parseCsvLine(line).map((value, i) => [headers[i], value])));
}

async function loadDemoContext() {
    const [context, incidentScenarios] = await Promise.all([
        loadRecoveryContext({ dataSource: "DEMO" }),
        Promise.resolve(readCsv("incident_scenarios"))
    ]);
    const venues = readCsv("venues");
    const sourceMap = rows => new Map(rows.map(row => [row.source_record_id, row.id]));
    context.lookup = {
        tournamentIds: sourceMap(context.tournaments),
        teamIds: sourceMap(context.teams),
        athleteIds: sourceMap(context.athletes),
        refereeIds: sourceMap(context.referees),
        matchIds: sourceMap(context.matches),
        venueNames: new Map(venues.map(row => [row.venue_id, row.venue_name]))
    };
    context.matches.forEach(match => { match.source_id = match.source_record_id; });
    context.incidentScenarios = incidentScenarios;
    context.venues = venues.map(row => ({ venue_name: row.venue_name, supported_sport: row.supported_sport }));
    return context;
}

async function getDemoAthleteOverview(minRecoveryMinutes = 720) {
    return { ...(await scanAllScheduledAthleteConflicts({ dataSource: "DEMO", minRecoveryMinutes })), demo: true };
}

async function getDemoRecoveryScenarios() {
    const context = await loadDemoContext();
    const teamMap = new Map(context.teams.map(row => [row.source_record_id, row]));
    const refereeMap = new Map(context.referees.map(row => [row.source_record_id, row]));
    const matchMap = new Map(context.matches.map(row => [row.source_record_id, row]));
    return context.incidentScenarios.map(scenario => {
        let affectedName = scenario.affected_entity_id;
        if (scenario.incident_type === "Venue unavailable") affectedName = context.lookup.venueNames.get(scenario.affected_entity_id);
        else if (scenario.incident_type === "Referee unavailable") affectedName = refereeMap.get(scenario.affected_entity_id)?.name;
        else if (scenario.incident_type === "Team withdrawn") affectedName = teamMap.get(scenario.affected_entity_id)?.name;
        else if (scenario.incident_type === "Match delayed") {
            const match = matchMap.get(scenario.affected_entity_id);
            if (match) affectedName = `${scenario.affected_entity_id} · ${context.teamMap.get(match.team_a_id)?.name || "-"} vs ${context.teamMap.get(match.team_b_id)?.name || "-"}`;
        }
        return {
            scenario_id: scenario.scenario_id,
            incident_type: scenario.incident_type,
            description: scenario.description,
            affected_entity_id: scenario.affected_entity_id,
            affected_entity_name: affectedName || scenario.affected_entity_id,
            incident_date: scenario.incident_date,
            incident_time: scenario.incident_time,
            expected_duration: scenario.expected_duration
        };
    });
}

async function generateDemoRecoveryPlan(scenarioId, minRecoveryMinutes = 720) {
    const context = await loadDemoContext();
    const scenario = context.incidentScenarios.find(row => row.scenario_id === scenarioId);
    if (!scenario) throw Object.assign(new Error("Choose a valid hypothetical incident scenario."), { status: 400 });
    const duration = /^([0-9]+) hours$/i.exec(scenario.expected_duration);
    const durationMinutes = duration ? Number(duration[1]) * 60 : 120;
    let incident;
    if (scenario.incident_type === "Venue unavailable") incident = { type: "venue_unavailable", venue: context.lookup.venueNames.get(scenario.affected_entity_id), date: scenario.incident_date, time: scenario.incident_time, duration_minutes: durationMinutes, reason: scenario.description };
    else if (scenario.incident_type === "Referee unavailable") incident = { type: "referee_unavailable", referee_id: context.lookup.refereeIds.get(scenario.affected_entity_id), date: scenario.incident_date, time: scenario.incident_time, duration_minutes: durationMinutes, reason: scenario.description };
    else if (scenario.incident_type === "Match delayed") incident = { type: "match_delayed", match_id: context.lookup.matchIds.get(scenario.affected_entity_id), delay_minutes: durationMinutes, reason: scenario.description };
    else incident = { type: "team_withdrawn", team_id: context.lookup.teamIds.get(scenario.affected_entity_id), reason: scenario.description };

    // Keep the same isolated football demonstration used by the offline dataset checks.
    const footballIds = new Set(["M005", "M006", "M007", "M013", "M016", "M014", "M015"]);
    const planningContext = { ...context, matches: context.matches.filter(match => footballIds.has(match.source_record_id)) };
    return {
        scenario_id: scenarioId,
        incident,
        ...planRecovery({ incident, context: planningContext, minRecoveryMinutes }),
        read_only: true
    };
}

module.exports = { getDemoAthleteOverview, getDemoRecoveryScenarios, generateDemoRecoveryPlan };
