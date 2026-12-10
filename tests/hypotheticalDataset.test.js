// Offline tests using fictional CSV records only. This file never calls Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { evaluateCandidateMatchConflicts } = require("../backend/services/athleteConflictService");
const { planRecovery } = require("../backend/services/recoveryService");
const { validateIncident } = require("../backend/controllers/recoveryController");

const dataDir = path.join(__dirname, "..", "test-data", "sportify_hypothetical_dataset");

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

function readCsv(name) {
    const lines = fs.readFileSync(path.join(dataDir, name), "utf8").trim().split(/\r?\n/);
    const headers = parseCsvLine(lines.shift());
    return lines.map(line => Object.fromEntries(parseCsvLine(line).map((value, index) => [headers[index], value])));
}

function buildContext() {
    const source = Object.fromEntries([
        "tournaments", "teams", "athletes", "player_rosters", "registrations", "referees", "venues", "matches", "incident_scenarios"
    ].map(name => [name, readCsv(`${name}.csv`)]));
    const tournamentIds = new Map(source.tournaments.map((row, index) => [row.tournament_id, index + 1]));
    const teamIds = new Map(source.teams.map((row, index) => [row.team_id, index + 1]));
    const athleteIds = new Map(source.athletes.map((row, index) => [row.athlete_id, index + 1]));
    const refereeIds = new Map(source.referees.map((row, index) => [row.referee_id, index + 1]));
    const matchIds = new Map(source.matches.map((row, index) => [row.match_id, index + 1]));
    const venueNames = new Map(source.venues.map(row => [row.venue_id, row.venue_name]));

    const tournaments = source.tournaments.map(row => ({
        id: tournamentIds.get(row.tournament_id), name: row.name, sport: row.sport,
        start_date: row.start_date, end_date: row.end_date, location: row.venue
    }));
    const teams = source.teams.map(row => ({ id: teamIds.get(row.team_id), name: row.team_name }));
    const athletes = source.athletes.map(row => ({
        id: athleteIds.get(row.athlete_id), athlete_code: row.institution_player_id,
        full_name: row.athlete_name, source_id: row.athlete_id
    }));
    const referees = source.referees.map(row => ({
        id: refereeIds.get(row.referee_id), source_id: row.referee_id, name: row.name,
        expertise: row.sport_specialisation,
        availability: row.status === "Available" ? "Available" : "Unavailable"
    }));
    const matches = source.matches.map(row => ({
        id: matchIds.get(row.match_id), source_id: row.match_id,
        tournament_id: tournamentIds.get(row.tournament_id),
        team_a_id: teamIds.get(row.team1_id), team_b_id: teamIds.get(row.team2_id),
        referee_id: refereeIds.get(row.referee_id), match_date: row.match_date,
        match_time: row.start_time, venue: venueNames.get(row.venue_id),
        status: row.status, score: row.score, source_end_time: row.end_time
    }));
    const rosterByTeam = new Map();
    const players = source.player_rosters.map((row, index) => {
        const player = {
            id: index + 1, team_id: teamIds.get(row.team_id),
            athlete_id: athleteIds.get(row.athlete_id),
            athlete_code: athletes.find(a => a.source_id === row.athlete_id).athlete_code,
            athlete_name: athletes.find(a => a.source_id === row.athlete_id).full_name
        };
        if (!rosterByTeam.has(player.team_id)) rosterByTeam.set(player.team_id, []);
        rosterByTeam.get(player.team_id).push(player);
        return player;
    });
    const registrations = source.registrations.map(row => ({
        tournament_id: tournamentIds.get(row.tournament_id), team_id: teamIds.get(row.team_id), status: row.status
    }));

    return {
        source, tournaments, teams, athletes, players, registrations, referees, matches,
        venues: source.venues.map(row => ({ venue_name: row.venue_name, supported_sport: row.supported_sport })),
        rosterByTeam,
        tournamentMap: new Map(tournaments.map(row => [row.id, row])),
        teamMap: new Map(teams.map(row => [row.id, row])),
        athleteMap: new Map(athletes.map(row => [row.id, row])),
        refereeMap: new Map(referees.map(row => [row.id, row])),
        lookup: { tournamentIds, teamIds, athleteIds, refereeIds, matchIds, venueNames }
    };
}

function scenarioIncident(context, scenario) {
    const incident = { reason: scenario.description };
    const duration = scenario.expected_duration.match(/^(\d+) hours$/i);
    if (duration) incident.duration_minutes = Number(duration[1]) * 60;
    switch (scenario.incident_type) {
        case "Venue unavailable":
            return validateIncident({ ...incident, type: "venue_unavailable", venue: context.lookup.venueNames.get(scenario.affected_entity_id), date: scenario.incident_date, time: scenario.incident_time, duration_minutes: incident.duration_minutes });
        case "Referee unavailable":
            return validateIncident({ ...incident, type: "referee_unavailable", referee_id: context.lookup.refereeIds.get(scenario.affected_entity_id), date: scenario.incident_date, time: scenario.incident_time, duration_minutes: incident.duration_minutes });
        case "Match delayed":
            return validateIncident({ ...incident, type: "match_delayed", match_id: context.lookup.matchIds.get(scenario.affected_entity_id), delay_minutes: incident.duration_minutes });
        case "Team withdrawn":
            return validateIncident({ ...incident, type: "team_withdrawn", team_id: context.lookup.teamIds.get(scenario.affected_entity_id) });
        default: throw new Error(`Unsupported dataset incident: ${scenario.incident_type}`);
    }
}

function testIdentityAndClashes(context) {
    assert.equal(context.tournaments.length, 4);
    assert.equal(context.teams.length, 8);
    assert.equal(context.athletes.length, 32);
    assert.equal(context.players.length, 32);
    assert.equal(context.matches.length, 16);
    assert.equal(new Set(context.athletes.map(a => a.athlete_code)).size, 32, "Institution IDs should be unique");

    const candidate = context.matches.find(m => m.source_id === "M001");
    const conflicts = evaluateCandidateMatchConflicts({ candidate: { ...candidate, match_id: candidate.id }, context, minRecoveryMinutes: 720 });
    const crossTournament = (sourceMatch, athleteCode) => conflicts.some(c =>
        c.conflicting_match_id === context.matches.find(m => m.source_id === sourceMatch).id && c.athlete_code === athleteCode
    );
    assert.ok(crossTournament("M005", "REV-2027-009"), "M001/M005 should flag ATH009 across cricket and football");
    assert.ok(crossTournament("M008", "REV-2027-010"), "M001/M008 should flag ATH010 across cricket and basketball");
    assert.ok(crossTournament("M010", "REV-2027-011"), "M001/M010 should report ATH011's zero-rest boundary");

    const athleteA = context.athletes.find(a => a.source_id === "ATH001");
    const athleteB = context.athletes.find(a => a.source_id === "ATH025");
    assert.equal(athleteA.full_name, athleteB.full_name);
    assert.notEqual(athleteA.athlete_code, athleteB.athlete_code);
    const rosterByTeam = new Map(context.rosterByTeam);
    rosterByTeam.set(900, [{ athlete_id: athleteA.id, athlete_code: athleteA.athlete_code, athlete_name: athleteA.full_name, team_id: 900 }]);
    rosterByTeam.set(901, []);
    rosterByTeam.set(902, [{ athlete_id: athleteB.id, athlete_code: athleteB.athlete_code, athlete_name: athleteB.full_name, team_id: 902 }]);
    rosterByTeam.set(903, []);
    const similarNameContext = { ...context, rosterByTeam, teamMap: new Map([...context.teamMap, [900, { name: "Test A" }], [901, { name: "Test B" }], [902, { name: "Test C" }], [903, { name: "Test D" }]]) };
    const nameOnlyCandidate = { tournament_id: candidate.tournament_id, team_a_id: 900, team_b_id: 901, match_date: candidate.match_date, match_time: candidate.match_time };
    const nameOnlyResult = evaluateCandidateMatchConflicts({ candidate: nameOnlyCandidate, context: similarNameContext, minRecoveryMinutes: 720, overrideMatches: [{ id: 999, tournament_id: candidate.tournament_id, team_a_id: 902, team_b_id: 903, match_date: candidate.match_date, match_time: candidate.match_time, status: "Scheduled" }] });
    assert.equal(nameOnlyResult.length, 0, "Duplicate names with distinct institution IDs must not clash");

    const m003 = context.matches.find(m => m.source_id === "M003");
    const m011 = context.matches.find(m => m.source_id === "M011");
    const recoveryPair = [m011];
    const at12h = evaluateCandidateMatchConflicts({ candidate: { ...m003, match_id: m003.id }, context, minRecoveryMinutes: 720, overrideMatches: recoveryPair });
    const at24h = evaluateCandidateMatchConflicts({ candidate: { ...m003, match_id: m003.id }, context, minRecoveryMinutes: 1440, overrideMatches: recoveryPair });
    const at48h = evaluateCandidateMatchConflicts({ candidate: { ...m003, match_id: m003.id }, context, minRecoveryMinutes: 2880, overrideMatches: recoveryPair });
    assert.equal(at12h.length, 0, "M003 has sufficient athlete recovery at a 12-hour setting");
    assert.ok(at24h.length > 0, "M003 has insufficient recovery at a 24-hour setting");
    assert.ok(at48h.length > 0, "M003 has insufficient recovery at a 48-hour setting");
}

function testFixtureConflicts(context) {
    const m001 = context.matches.find(m => m.source_id === "M001");
    const m002 = context.matches.find(m => m.source_id === "M002");
    const m005 = context.matches.find(m => m.source_id === "M005");
    const m006 = context.matches.find(m => m.source_id === "M006");
    assert.equal(m001.team_a_id, m002.team_a_id);
    assert.equal(m001.referee_id, m002.referee_id);
    assert.equal(m001.venue, m002.venue);
    assert.equal(m002.match_time, "10:00");
    assert.equal(m005.team_a_id, m006.team_a_id);
    assert.equal(m005.team_b_id, m006.team_b_id);
    assert.equal(m005.source_end_time, "11:00");
    assert.equal(m006.match_time, "10:15");
}

function testRecovery(context) {
    const fullSnapshot = JSON.stringify(context.matches);
    const byScenario = Object.fromEntries(context.source.incident_scenarios.map(s => [s.scenario_id, scenarioIncident(context, s)]));
    assert.equal(byScenario.INC01.duration_minutes, 480);
    assert.equal(byScenario.INC02.duration_minutes, 360);
    assert.equal(byScenario.INC03.delay_minutes, 120);

    const fullScheduleResult = planRecovery({ incident: byScenario.INC01, context, minRecoveryMinutes: 720 });
    assert.equal(fullScheduleResult.plans.length, 0, "Pre-existing fixture clashes in the raw dataset must prevent proposing an invalid full schedule");
    assert.match(fullScheduleResult.explanation, /No valid schedule/);

    // Use the dataset's football fixtures as an isolated recovery scenario so
    // unrelated intentional cricket/basketball/volleyball clashes do not mask
    // whether the incident planner itself can recover the affected schedule.
    const footballContext = { ...context, matches: context.matches.filter(m => ["M005", "M006", "M007", "M013", "M016", "M014", "M015"].includes(m.source_id)) };
    const options = [
        ["INC01", "venue_unavailable"],
        ["INC02", "referee_unavailable"],
        ["INC03", "match_delayed"]
    ];
    for (const [scenarioId, expectedType] of options) {
        const result = planRecovery({ incident: byScenario[scenarioId], context: footballContext, minRecoveryMinutes: 720 });
        assert.ok(result.plans.length > 0, `${scenarioId} should produce a feasible option on the isolated football schedule`);
        assert.ok(result.plans.length <= 3, `${scenarioId} should return no more than three plans`);
        assert.equal(byScenario[scenarioId].type, expectedType);
        assert.ok(result.plans.every(plan => plan.warnings.length === 0), `${scenarioId} plans should have no remaining warnings`);
    }
    const venuePlan = planRecovery({ incident: byScenario.INC01, context: footballContext, minRecoveryMinutes: 720 }).plans[0];
    assert.equal(venuePlan.changes[0].match_id, context.lookup.matchIds.get("M005"));
    assert.equal(venuePlan.changes[0].proposed.venue, "Practice Ground", "Venue recovery should use an actual compatible dataset venue");

    const withdrawal = planRecovery({ incident: byScenario.INC04, context: footballContext, minRecoveryMinutes: 720 });
    assert.ok(withdrawal.plans.length > 0);
    assert.deepEqual(withdrawal.plans[0].changes.map(c => c.match_id).sort((a, b) => a - b), ["M005", "M006", "M007", "M013", "M016"].map(id => context.lookup.matchIds.get(id)).sort((a, b) => a - b));
    assert.ok(withdrawal.plans[0].changes.every(c => c.proposed.status === "Cancelled"));
    assert.ok(withdrawal.plans[0].changes.every(c => ![context.lookup.matchIds.get("M014"), context.lookup.matchIds.get("M015")].includes(c.match_id)), "Completed and already-cancelled fixtures are excluded from recovery changes");
    assert.equal(JSON.stringify(context.matches), fullSnapshot, "Planning and preview must not mutate source fixture data");

    const fixedRows = context.matches.filter(m => ["M014", "M015"].includes(m.source_id));
    assert.deepEqual(fixedRows.map(m => m.status), ["Completed", "Cancelled"]);
}

function main() {
    const context = buildContext();
    testIdentityAndClashes(context);
    testFixtureConflicts(context);
    testRecovery(context);
    console.log("PASS: hypothetical Sportify dataset checks (48 assertions; offline, no Supabase calls)");
}

try { main(); }
catch (error) { console.error("DATASET TEST FAILED:", error); process.exitCode = 1; }
