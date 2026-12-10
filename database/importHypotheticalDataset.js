// Idempotent server-side importer for the fictional Sportify CSV dataset.
// Requires migration 005_demo_data_source.sql to be applied first.
const fs = require("fs");
const path = require("path");
const supabase = require("../backend/supabase");

const DATA_DIR = path.join(__dirname, "../test-data/sportify_hypothetical_dataset");
const DEMO_SOURCE = "DEMO";

function parseCsvLine(line) {
    const values = [];
    let value = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"' && quoted && line[i + 1] === '"') { value += '"'; i += 1; }
        else if (ch === '"') quoted = !quoted;
        else if (ch === "," && !quoted) { values.push(value); value = ""; }
        else value += ch;
    }
    values.push(value);
    if (quoted) throw new Error("Malformed CSV: unterminated quoted value.");
    return values;
}

function readCsv(file) {
    const text = fs.readFileSync(path.join(DATA_DIR, `${file}.csv`), "utf8").replace(/^\uFEFF/, "").trim();
    const lines = text.split(/\r?\n/);
    const headers = parseCsvLine(lines.shift());
    const rows = lines.filter(Boolean).map((line, index) => {
        const values = parseCsvLine(line);
        if (values.length !== headers.length) throw new Error(`${file}.csv row ${index + 2}: expected ${headers.length} columns, found ${values.length}.`);
        return Object.fromEntries(headers.map((key, i) => [key, values[i]]));
    });
    const idColumn = headers[0];
    const ids = rows.map(row => row[idColumn]);
    if (new Set(ids).size !== ids.length) throw new Error(`${file}.csv contains duplicate ${idColumn} values.`);
    return rows;
}

function readDataset() {
    return Object.fromEntries([
        "tournaments", "teams", "athletes", "player_rosters", "registrations",
        "referees", "venues", "matches", "incident_scenarios"
    ].map(name => [name, readCsv(name)]));
}

function assertReferences(dataset) {
    const has = (rows, field, value) => rows.some(row => row[field] === value);
    for (const team of dataset.teams) if (!has(dataset.tournaments, "tournament_id", team.tournament_id)) throw new Error(`Team ${team.team_id} references missing tournament ${team.tournament_id}.`);
    for (const registration of dataset.registrations) {
        if (!has(dataset.tournaments, "tournament_id", registration.tournament_id) || !has(dataset.teams, "team_id", registration.team_id)) throw new Error(`Registration ${registration.registration_id} has an unresolved tournament/team reference.`);
    }
    for (const roster of dataset.player_rosters) {
        if (!has(dataset.teams, "team_id", roster.team_id) || !has(dataset.athletes, "athlete_id", roster.athlete_id)) throw new Error(`Roster ${roster.roster_id} has an unresolved team/athlete reference.`);
    }
    for (const match of dataset.matches) {
        if (!has(dataset.tournaments, "tournament_id", match.tournament_id) || !has(dataset.teams, "team_id", match.team1_id) || !has(dataset.teams, "team_id", match.team2_id) || !has(dataset.referees, "referee_id", match.referee_id) || !has(dataset.venues, "venue_id", match.venue_id)) throw new Error(`Match ${match.match_id} has an unresolved reference.`);
        if (match.team1_id === match.team2_id) throw new Error(`Match ${match.match_id} has identical teams.`);
        if (!dataset.registrations.some(r => r.tournament_id === match.tournament_id && [match.team1_id, match.team2_id].includes(r.team_id) && r.status === "Approved")) throw new Error(`Match ${match.match_id} has no approved team registration.`);
    }
    for (const scenario of dataset.incident_scenarios) {
        const exists = scenario.affected_entity_id.startsWith("VEN") ? has(dataset.venues, "venue_id", scenario.affected_entity_id)
            : scenario.affected_entity_id.startsWith("REF") ? has(dataset.referees, "referee_id", scenario.affected_entity_id)
            : scenario.affected_entity_id.startsWith("TEAM") ? has(dataset.teams, "team_id", scenario.affected_entity_id)
            : has(dataset.matches, "match_id", scenario.affected_entity_id);
        if (!exists) throw new Error(`Scenario ${scenario.scenario_id} has an unresolved affected entity.`);
    }
}

async function getExistingRows(table) {
    const pageSize = 1000;
    const results = [];
    for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase.from(table).select("*").eq("data_source", "LIVE").order("id", { ascending: true }).range(from, from + pageSize - 1);
        if (error) throw new Error(`Failed to snapshot LIVE ${table}: ${error.message}`);
        results.push(...(data || []));
        if (!data || data.length < pageSize) break;
    }
    return results;
}

async function insertIgnoringRepeat(table, rows) {
    if (!rows.length) return;
    const { error } = await supabase.from(table).upsert(rows, {
        onConflict: "data_source,source_record_id",
        ignoreDuplicates: true
    });
    if (error) throw new Error(`Failed importing ${table}: ${error.message}`);
}

async function fetchDemoMap(table, sourceIds) {
    const results = [];
    for (let i = 0; i < sourceIds.length; i += 100) {
        const batch = sourceIds.slice(i, i + 100);
        const { data, error } = await supabase.from(table)
            .select("id, source_record_id")
            .eq("data_source", DEMO_SOURCE)
            .in("source_record_id", batch);
        if (error) throw new Error(`Failed mapping ${table}: ${error.message}`);
        results.push(...(data || []));
    }
    const map = new Map(results.map(row => [row.source_record_id, row.id]));
    const missing = sourceIds.filter(sourceId => !map.has(sourceId));
    if (missing.length) throw new Error(`${table} map missing source IDs: ${missing.join(", ")}`);
    return map;
}

function dateDaysBefore(date, days) {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() - days);
    return value.toISOString().slice(0, 10);
}

async function verifyCounts(expected) {
    for (const [table, count] of Object.entries(expected)) {
        const { count: actual, error } = await supabase.from(table)
            .select("id", { count: "exact", head: true })
            .eq("data_source", DEMO_SOURCE);
        if (error) throw new Error(`Failed verifying ${table}: ${error.message}`);
        if (actual !== count) throw new Error(`Expected ${count} DEMO ${table}, found ${actual}.`);
    }
}

async function getDemoTable(table, columns) {
    const { data, error } = await supabase.from(table)
        .select(columns)
        .eq("data_source", DEMO_SOURCE)
        .order("id", { ascending: true });
    if (error) throw new Error(`Failed checking DEMO ${table} relationships: ${error.message}`);
    return data || [];
}

async function verifyRelationships() {
    const [tournaments, teams, athletes, players, registrations, referees, matches] = await Promise.all([
        getDemoTable("tournaments", "id, source_record_id, is_published, start_date, end_date"),
        getDemoTable("teams", "id, source_record_id, tournament_id"),
        getDemoTable("athletes", "id, source_record_id, athlete_code"),
        getDemoTable("players", "id, source_record_id, team_id, athlete_id"),
        getDemoTable("registrations", "id, source_record_id, tournament_id, team_id, status"),
        getDemoTable("referees", "id, source_record_id"),
        getDemoTable("matches", "id, source_record_id, tournament_id, team_a_id, team_b_id, referee_id, match_date, status, team_a_score, team_b_score")
    ]);
    const duplicateSources = [tournaments, teams, athletes, players, registrations, referees, matches]
        .flatMap(rows => {
            const values = rows.map(row => row.source_record_id);
            return values.filter((value, index) => values.indexOf(value) !== index);
        });
    if (duplicateSources.length) throw new Error(`Duplicate DEMO source IDs detected: ${duplicateSources.join(", ")}`);

    const tournamentById = new Map(tournaments.map(row => [Number(row.id), row]));
    const teamIds = new Set(teams.map(row => Number(row.id)));
    const athleteIds = new Set(athletes.map(row => Number(row.id)));
    const refereeIds = new Set(referees.map(row => Number(row.id)));
    const registrationKeys = new Set(registrations.filter(row => row.status === "Approved").map(row => `${row.tournament_id}:${row.team_id}`));
    if (tournaments.some(row => row.is_published !== false)) throw new Error("A DEMO tournament is published; expected every DEMO tournament to remain unpublished.");
    for (const team of teams) if (!tournamentById.has(Number(team.tournament_id))) throw new Error(`DEMO team ${team.source_record_id} references a missing tournament.`);
    for (const player of players) if (!teamIds.has(Number(player.team_id)) || !athleteIds.has(Number(player.athlete_id))) throw new Error(`DEMO player ${player.source_record_id} has a missing team or athlete link.`);
    for (const registration of registrations) {
        if (!tournamentById.has(Number(registration.tournament_id)) || !teamIds.has(Number(registration.team_id))) throw new Error(`DEMO registration ${registration.source_record_id} has a missing tournament or team link.`);
        if (!registrationKeys.has(`${registration.tournament_id}:${registration.team_id}`)) throw new Error(`DEMO registration ${registration.source_record_id} is not approved.`);
    }
    for (const match of matches) {
        const tournament = tournamentById.get(Number(match.tournament_id));
        if (!tournament || !teamIds.has(Number(match.team_a_id)) || !teamIds.has(Number(match.team_b_id)) || !refereeIds.has(Number(match.referee_id))) throw new Error(`DEMO match ${match.source_record_id} has a missing foreign key.`);
        if (Number(match.team_a_id) === Number(match.team_b_id)) throw new Error(`DEMO match ${match.source_record_id} uses the same team twice.`);
        if (match.match_date < tournament.start_date || match.match_date > tournament.end_date) throw new Error(`DEMO match ${match.source_record_id} falls outside its tournament dates.`);
        if (!registrationKeys.has(`${match.tournament_id}:${match.team_a_id}`) || !registrationKeys.has(`${match.tournament_id}:${match.team_b_id}`)) throw new Error(`DEMO match ${match.source_record_id} includes an unregistered team.`);
    }

    const m014 = matches.find(row => row.source_record_id === "M014");
    const m015 = matches.find(row => row.source_record_id === "M015");
    if (m014?.status !== "Completed" || Number(m014.team_a_score) !== 2 || Number(m014.team_b_score) !== 1) throw new Error("M014 score/status did not import as expected.");
    if (m015?.status !== "Cancelled") throw new Error("M015 did not import as Cancelled.");

    const { count: publishedDemoCount, error: publishedError } = await supabase.from("tournaments")
        .select("id", { count: "exact", head: true })
        .eq("data_source", DEMO_SOURCE)
        .eq("is_published", true);
    if (publishedError) throw new Error(`Failed checking public visibility: ${publishedError.message}`);
    if (publishedDemoCount !== 0) throw new Error("DEMO tournaments would be visible to published-tournament APIs.");
}

async function main() {
    const dataset = readDataset();
    assertReferences(dataset);
    if (process.argv.includes("--preflight")) {
        console.log("CSV preflight passed:", JSON.stringify({
            tournaments: dataset.tournaments.length,
            teams: dataset.teams.length,
            athletes: dataset.athletes.length,
            players: dataset.player_rosters.length,
            registrations: dataset.registrations.length,
            referees: dataset.referees.length,
            venues: dataset.venues.length,
            matches: dataset.matches.length,
            incident_scenarios: dataset.incident_scenarios.length
        }));
        return;
    }
    const tablesToSnapshot = ["tournaments", "teams", "athletes", "players", "registrations", "referees", "matches"];
    const liveBefore = new Map();
    for (const table of tablesToSnapshot) liveBefore.set(table, await getExistingRows(table));

    const tournamentRows = dataset.tournaments.map(row => ({
        data_source: DEMO_SOURCE, source_record_id: row.tournament_id,
        name: `[DEMO] ${row.name}`, sport: row.sport,
        description: `Hypothetical dataset record ${row.tournament_id}. ${row.name}`,
        start_date: row.start_date, end_date: row.end_date,
        location: row.venue, registration_deadline: dateDaysBefore(row.start_date, 7),
        max_teams: 8, min_players: 3, max_players: 15, format: "League",
        win_points: 3, draw_points: 1, loss_points: 0,
        status: row.status, is_published: false
    }));
    await insertIgnoringRepeat("tournaments", tournamentRows);
    const tournamentMap = await fetchDemoMap("tournaments", dataset.tournaments.map(r => r.tournament_id));

    const teamRows = dataset.teams.map(row => ({
        data_source: DEMO_SOURCE, source_record_id: row.team_id,
        name: `[DEMO] ${row.team_name}`,
        tournament_id: tournamentMap.get(row.tournament_id),
        captain_name: row.captain_name,
        coach_name: row.captain_name
    }));
    await insertIgnoringRepeat("teams", teamRows);
    const teamMap = await fetchDemoMap("teams", dataset.teams.map(r => r.team_id));

    const athleteRows = dataset.athletes.map(row => ({
        data_source: DEMO_SOURCE, source_record_id: row.athlete_id,
        athlete_code: `DEMO-${row.institution_player_id}`,
        full_name: row.athlete_name
    }));
    await insertIgnoringRepeat("athletes", athleteRows);
    const athleteMap = await fetchDemoMap("athletes", dataset.athletes.map(r => r.athlete_id));

    const refereeRows = dataset.referees.map((row, i) => ({
        data_source: DEMO_SOURCE, source_record_id: row.referee_id,
        name: `[DEMO] ${row.name}`,
        phone: `00000000${String(i + 1).padStart(2, "0")}`,
        expertise: row.sport_specialisation,
        availability: row.status === "Available" ? "Available" : "Unavailable"
    }));
    await insertIgnoringRepeat("referees", refereeRows);
    const refereeMap = await fetchDemoMap("referees", dataset.referees.map(r => r.referee_id));

    const playerRows = dataset.player_rosters.map(row => {
        const athlete = dataset.athletes.find(a => a.athlete_id === row.athlete_id);
        return {
            data_source: DEMO_SOURCE, source_record_id: row.roster_id,
            name: athlete.athlete_name,
            team_id: teamMap.get(row.team_id),
            athlete_id: athleteMap.get(row.athlete_id),
            player_identifier: `DEMO-${athlete.institution_player_id}`,
            jersey_number: Number(row.jersey_number),
            player_role: row.team_role
        };
    });
    await insertIgnoringRepeat("players", playerRows);

    const registrationRows = dataset.registrations.map(row => ({
        data_source: DEMO_SOURCE, source_record_id: row.registration_id,
        reference_number: `DEMO-${row.registration_id}`,
        tournament_id: tournamentMap.get(row.tournament_id),
        team_id: teamMap.get(row.team_id),
        status: row.status
    }));
    await insertIgnoringRepeat("registrations", registrationRows);

    const venueMap = new Map(dataset.venues.map(row => [row.venue_id, row.venue_name]));
    const teamBySource = new Map(dataset.teams.map(row => [row.team_id, row]));
    const matchRows = dataset.matches.map(row => {
        const scores = row.score ? /^(\d+)-(\d+)$/.exec(row.score) : null;
        let result = null;
        if (scores) {
            const aName = teamBySource.get(row.team1_id).team_name;
            const bName = teamBySource.get(row.team2_id).team_name;
            result = Number(scores[1]) > Number(scores[2]) ? `${aName} won` : Number(scores[2]) > Number(scores[1]) ? `${bName} won` : "Draw";
        }
        return {
            data_source: DEMO_SOURCE, source_record_id: row.match_id,
            tournament_id: tournamentMap.get(row.tournament_id),
            team_a_id: teamMap.get(row.team1_id), team_b_id: teamMap.get(row.team2_id),
            referee_id: refereeMap.get(row.referee_id),
            match_date: row.match_date, match_time: row.start_time,
            venue: venueMap.get(row.venue_id), status: row.status,
            team_a_score: scores ? Number(scores[1]) : null,
            team_b_score: scores ? Number(scores[2]) : null,
            result
        };
    });
    await insertIgnoringRepeat("matches", matchRows);

    const expectedCounts = { tournaments: 4, teams: 8, athletes: 32, players: 32, registrations: 8, referees: 6, matches: 16 };
    await verifyCounts(expectedCounts);
    await verifyRelationships();

    for (const table of tablesToSnapshot) {
        const before = liveBefore.get(table).map(row => JSON.stringify(row));
        const after = (await getExistingRows(table)).map(row => JSON.stringify(row));
        if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`LIVE ${table} records changed during import.`);
    }

    console.log("DEMO import verified:", JSON.stringify(expectedCounts));
    console.log("All existing LIVE rows remain unchanged.");
    console.log("Incident scenarios remain local inputs:", dataset.incident_scenarios.length);
}

main().catch(error => {
    console.error("Hypothetical dataset import failed:", error.message);
    process.exitCode = 1;
});
