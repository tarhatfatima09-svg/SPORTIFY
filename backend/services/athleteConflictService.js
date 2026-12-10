const supabase = require("../supabase");

const MATCH_DURATION_MINUTES = 90;
const DEFAULT_MIN_RECOVERY_MINUTES = 120;

function normalizeAthleteCode(code) {
    return String(code || "").trim().toUpperCase();
}

function normalizeName(name) {
    return String(name || "").trim().replace(/\s+/g, " ");
}

function toTimestampMinutes(dateStr, timeStr) {
    const cleanDate = String(dateStr || "").slice(0, 10);
    const cleanTime = String(timeStr || "00:00").slice(0, 5);
    const ms = Date.parse(`${cleanDate}T${cleanTime}:00Z`);
    if (Number.isNaN(ms)) return null;
    return Math.floor(ms / 60000);
}

async function getMinRecoveryMinutes() {
    try {
        const { data, error } = await supabase
            .from("app_settings")
            .select("value")
            .eq("key", "min_recovery_minutes")
            .maybeSingle();
        if (!error && data && data.value !== undefined) {
            const parsed = Number(data.value);
            if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
        }
    } catch {
        // Fallback safely if migration is not yet applied
    }
    return DEFAULT_MIN_RECOVERY_MINUTES;
}

async function setMinRecoveryMinutes(minutes) {
    const val = Number(minutes);
    if (!Number.isInteger(val) || val < 0 || val > 1440) {
        const err = new Error("Minimum recovery interval must be an integer between 0 and 1440 minutes.");
        err.status = 400;
        throw err;
    }

    const { error } = await supabase
        .from("app_settings")
        .upsert({
            key: "min_recovery_minutes",
            value: String(val),
            updated_at: new Date().toISOString()
        }, { onConflict: "key" });

    if (error) {
        const err = new Error(error.message);
        err.status = 500;
        throw err;
    }
    return val;
}

/**
 * Resolve an existing common athlete by unique athlete_code or create a new athlete record.
 * Never merges athletes by name alone; rejects mismatched names sharing an existing athlete_code.
 */
async function resolveOrCreateAthlete({ player_name, player_identifier, email = null, phone = null }) {
    const cleanName = normalizeName(player_name);
    const code = normalizeAthleteCode(player_identifier);

    if (!cleanName) {
        const err = new Error("Player name is required.");
        err.status = 400;
        throw err;
    }
    if (!code) {
        const err = new Error("Unique Player / Athlete ID is required (e.g. STU-101) to maintain athlete identity.");
        err.status = 400;
        throw err;
    }

    const { data: existing, error: selErr } = await supabase
        .from("athletes")
        .select("*")
        .eq("athlete_code", code)
        .maybeSingle();

    if (selErr) {
        const err = new Error(selErr.message);
        err.status = 500;
        throw err;
    }

    if (existing) {
        if (normalizeName(existing.full_name).toLowerCase() !== cleanName.toLowerCase()) {
            const err = new Error(
                `Duplicate athlete identifier "${code}": already assigned to "${existing.full_name}". Use a distinct athlete ID for "${cleanName}".`
            );
            err.status = 409;
            throw err;
        }
        return existing;
    }

    const { data: created, error: insErr } = await supabase
        .from("athletes")
        .insert([{
            athlete_code: code,
            full_name: cleanName,
            email: email ? String(email).trim() : null,
            phone: phone ? String(phone).trim() : null
        }])
        .select()
        .single();

    if (insErr) {
        const err = new Error(insErr.message);
        err.status = insErr.code === "23505" ? 409 : 400;
        throw err;
    }
    return created;
}

async function ensureTeamDoesNotHaveAthlete(teamId, athleteId, excludePlayerId = null) {
    const { data: rows, error } = await supabase
        .from("players")
        .select("id")
        .eq("team_id", teamId)
        .eq("athlete_id", athleteId);

    if (error) {
        const err = new Error(error.message);
        err.status = 500;
        throw err;
    }

    const clash = (rows || []).some(r => !excludePlayerId || r.id !== Number(excludePlayerId));
    if (clash) {
        const err = new Error("This athlete is already on the selected team's roster.");
        err.status = 409;
        throw err;
    }
}

/**
 * Load all reference data needed for cross-tournament athlete conflict detection.
 */
async function loadConflictContext({ dataSource = null } = {}) {
    const scope = query => dataSource ? query.eq("data_source", dataSource) : query;
    const [
        { data: players, error: pErr },
        { data: athletes, error: aErr },
        { data: matches, error: mErr },
        { data: tournaments, error: tErr },
        { data: teams, error: tmErr },
        { data: regs, error: rErr }
    ] = await Promise.all([
        scope(supabase.from("players").select("id, team_id, name, player_identifier, athlete_id, data_source, source_record_id")),
        scope(supabase.from("athletes").select("id, athlete_code, full_name, data_source, source_record_id")),
        scope(supabase.from("matches").select("*")).order("match_date", { ascending: true }).order("match_time", { ascending: true }),
        scope(supabase.from("tournaments").select("id, name, sport, start_date, end_date, location, data_source, source_record_id")),
        scope(supabase.from("teams").select("id, name, data_source, source_record_id")),
        scope(supabase.from("registrations").select("tournament_id, team_id, status, data_source, source_record_id"))
    ]);

    const firstErr = pErr || aErr || mErr || tErr || tmErr || rErr;
    if (firstErr) {
        const err = new Error(firstErr.message);
        err.status = 500;
        throw err;
    }

    const athleteMap = new Map((athletes || []).map(a => [a.id, a]));
    const tournamentMap = new Map((tournaments || []).map(t => [t.id, t]));
    const teamMap = new Map((teams || []).map(t => [t.id, t]));

    // Map team_id -> roster entries with common athlete identity
    const rosterByTeam = new Map();
    (players || []).forEach(p => {
        const athlete = p.athlete_id ? athleteMap.get(p.athlete_id) : null;
        if (!athlete) return;
        if (!rosterByTeam.has(p.team_id)) rosterByTeam.set(p.team_id, []);
        rosterByTeam.get(p.team_id).push({
            player_id: p.id,
            team_id: p.team_id,
            athlete_id: athlete.id,
            athlete_code: athlete.athlete_code,
            athlete_name: athlete.full_name,
            data_source: p.data_source || athlete.data_source || "LIVE"
        });
    });

    return {
        players: players || [],
        athletes: athletes || [],
        matches: matches || [],
        tournaments: tournaments || [],
        teams: teams || [],
        regs: regs || [],
        athleteMap,
        tournamentMap,
        teamMap,
        rosterByTeam
    };
}

/**
 * Evaluate cross-tournament and cross-sport athlete conflicts for a candidate fixture.
 * Supports optional in-memory `overrideMatches` for what-if schedule simulation.
 */
function evaluateCandidateMatchConflicts({
    candidate,
    context,
    minRecoveryMinutes,
    overrideMatches = null
}) {
    const aId = Number(candidate.team_a_id);
    const bId = Number(candidate.team_b_id);
    const tid = Number(candidate.tournament_id);
    const excludeMatchId = candidate.match_id ? Number(candidate.match_id) : null;
    const targetStartMins = toTimestampMinutes(candidate.match_date, candidate.match_time);

    if (targetStartMins === null) return [];

    const rosterA = context.rosterByTeam.get(aId) || [];
    const rosterB = context.rosterByTeam.get(bId) || [];
    const targetTournament = context.tournamentMap.get(tid);
    const targetSource = candidate.data_source || targetTournament?.data_source || "LIVE";
    const teamAName = context.teamMap.get(aId)?.name || `Team ${aId}`;
    const teamBName = context.teamMap.get(bId)?.name || `Team ${bId}`;

    const conflicts = [];

    // 1. Same athlete appearing on both opposing teams in the same match
    const rosterBByAthlete = new Map(rosterB.map(r => [r.athlete_id, r]));
    for (const pA of rosterA) {
        if (rosterBByAthlete.has(pA.athlete_id)) {
            conflicts.push({
                athlete_id: pA.athlete_id,
                athlete_code: pA.athlete_code,
                athlete_name: pA.athlete_name,
                athlete_data_source: pA.data_source || "LIVE",
                match_data_source: targetSource,
                conflicting_match_data_source: targetSource,
                team_id: aId,
                team_name: `${teamAName} & ${teamBName}`,
                sport: targetTournament?.sport || "-",
                tournament_id: tid,
                tournament_name: targetTournament?.name || "-",
                match_date: candidate.match_date,
                match_time: candidate.match_time,
                conflicting_match_id: excludeMatchId,
                conflicting_match_teams: `${teamAName} vs ${teamBName}`,
                conflicting_tournament_name: targetTournament?.name || "-",
                conflicting_sport: targetTournament?.sport || "-",
                conflicting_team_name: teamBName,
                conflicting_match_date: candidate.match_date,
                conflicting_match_time: candidate.match_time,
                conflicting_venue: candidate.venue || "-",
                conflict_type: "Same-Match Dual Roster",
                gap_minutes: 0,
                rest_minutes: 0,
                required_recovery_minutes: minRecoveryMinutes,
                recommended_action: `Remove ${pA.athlete_name} (${pA.athlete_code}) from one of the opposing teams before scheduling.`
            });
        }
    }

    // 2. Overlapping or insufficient-recovery matches across ALL sports & tournaments
    const activeRosterEntries = [
        ...rosterA.map(r => ({ ...r, current_team_name: teamAName })),
        ...rosterB.map(r => ({ ...r, current_team_name: teamBName }))
    ];
    const activeAthletesMap = new Map();
    activeRosterEntries.forEach(r => {
        if (!activeAthletesMap.has(r.athlete_id)) activeAthletesMap.set(r.athlete_id, r);
    });

    const allMatches = overrideMatches || context.matches;
    const scheduledMatches = allMatches.filter(m =>
        (m.status || "Scheduled") === "Scheduled" &&
        (!excludeMatchId || Number(m.id || m.match_id) !== excludeMatchId)
    );

    for (const existing of scheduledMatches) {
        const existingStartMins = toTimestampMinutes(existing.match_date, existing.match_time);
        if (existingStartMins === null) continue;

        const gapMins = Math.abs(targetStartMins - existingStartMins);
        const totalWindowNeeded = MATCH_DURATION_MINUTES + minRecoveryMinutes;
        if (gapMins >= totalWindowNeeded) continue;

        const exTeamA = Number(existing.team_a_id);
        const exTeamB = Number(existing.team_b_id);
        const exRoster = [
            ...(context.rosterByTeam.get(exTeamA) || []).map(r => ({
                ...r,
                conflicting_team_name: context.teamMap.get(exTeamA)?.name || `Team ${exTeamA}`
            })),
            ...(context.rosterByTeam.get(exTeamB) || []).map(r => ({
                ...r,
                conflicting_team_name: context.teamMap.get(exTeamB)?.name || `Team ${exTeamB}`
            }))
        ];

        const exTourn = context.tournamentMap.get(Number(existing.tournament_id));
        const exTeamAName = context.teamMap.get(exTeamA)?.name || `Team ${exTeamA}`;
        const exTeamBName = context.teamMap.get(exTeamB)?.name || `Team ${exTeamB}`;

        for (const exEntry of exRoster) {
            const curEntry = activeAthletesMap.get(exEntry.athlete_id);
            if (!curEntry) continue;

            const isOverlap = gapMins < MATCH_DURATION_MINUTES;
            const restMinutes = Math.max(0, gapMins - MATCH_DURATION_MINUTES);
            const conflictType = isOverlap ? "Direct Time Overlap" : "Insufficient Recovery";

            const suggestedShift = totalWindowNeeded - gapMins;
            conflicts.push({
                athlete_id: curEntry.athlete_id,
                athlete_code: curEntry.athlete_code,
                athlete_name: curEntry.athlete_name,
                athlete_data_source: curEntry.data_source || "LIVE",
                match_data_source: targetSource,
                conflicting_match_data_source: existing.data_source || "LIVE",
                team_id: curEntry.team_id,
                team_name: curEntry.current_team_name,
                sport: targetTournament?.sport || "-",
                tournament_id: tid,
                tournament_name: targetTournament?.name || "-",
                match_date: candidate.match_date,
                match_time: String(candidate.match_time).slice(0, 5),
                conflicting_match_id: Number(existing.id || existing.match_id),
                conflicting_match_teams: `${exTeamAName} vs ${exTeamBName}`,
                conflicting_tournament_name: exTourn?.name || "-",
                conflicting_sport: exTourn?.sport || "-",
                conflicting_team_name: exEntry.conflicting_team_name,
                conflicting_match_date: existing.match_date,
                conflicting_match_time: String(existing.match_time).slice(0, 5),
                conflicting_venue: existing.venue,
                conflict_type: conflictType,
                gap_minutes: gapMins,
                rest_minutes: restMinutes,
                required_recovery_minutes: minRecoveryMinutes,
                recommended_action: isOverlap
                    ? `Shift fixture by at least ${suggestedShift} minutes or move to another date to avoid simultaneous play.`
                    : `Increase gap by ${minRecoveryMinutes - restMinutes} minutes (currently ${restMinutes} min rest, requires ${minRecoveryMinutes} min).`
            });
        }
    }

    return conflicts;
}

async function detectAthleteConflictsForSchedule(candidate) {
    const [context, minRecoveryMinutes] = await Promise.all([
        loadConflictContext(),
        getMinRecoveryMinutes()
    ]);

    const conflicts = evaluateCandidateMatchConflicts({
        candidate,
        context,
        minRecoveryMinutes
    });

    return { min_recovery_minutes: minRecoveryMinutes, conflicts };
}

/**
 * Scan all currently scheduled matches across all tournaments and sports to detect
 * any existing or newly introduced athlete conflicts (e.g. post-fixture roster changes).
 */
async function scanAllScheduledAthleteConflicts({ dataSource = null, minRecoveryMinutes: requestedRecoveryMinutes = null } = {}) {
    const [context, configuredRecoveryMinutes] = await Promise.all([
        loadConflictContext({ dataSource }),
        getMinRecoveryMinutes()
    ]);
    const minRecoveryMinutes = requestedRecoveryMinutes === null ? configuredRecoveryMinutes : Number(requestedRecoveryMinutes);

    const scheduled = context.matches.filter(m => m.status === "Scheduled");
    const seenPairs = new Set();
    const allConflicts = [];

    for (const m of scheduled) {
        const found = evaluateCandidateMatchConflicts({
            candidate: {
                match_id: m.id,
                tournament_id: m.tournament_id,
                team_a_id: m.team_a_id,
                team_b_id: m.team_b_id,
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue
            },
            context,
            minRecoveryMinutes
        });

        for (const c of found) {
            const idA = Math.min(m.id, Number(c.conflicting_match_id || m.id));
            const idB = Math.max(m.id, Number(c.conflicting_match_id || m.id));
            const dedupKey = `${c.athlete_id}:${idA}:${idB}:${c.conflict_type}`;
            if (seenPairs.has(dedupKey)) continue;
            seenPairs.add(dedupKey);

            const teamAName = context.teamMap.get(m.team_a_id)?.name || "-";
            const teamBName = context.teamMap.get(m.team_b_id)?.name || "-";
            allConflicts.push({
                ...c,
                match_id: m.id,
                match_teams: `${teamAName} vs ${teamBName}`,
                venue: m.venue
            });
        }
    }

    // Build athlete directory (admin view: code, name, linked teams/sports/tournaments)
    const regTeamTournaments = new Map();
    context.regs.forEach(r => {
        if (!regTeamTournaments.has(r.team_id)) regTeamTournaments.set(r.team_id, []);
        regTeamTournaments.get(r.team_id).push(r);
    });

    const membershipsByAthlete = new Map();
    context.players.forEach(p => {
        if (!p.athlete_id) return;
        const team = context.teamMap.get(p.team_id);
        const teamRegs = regTeamTournaments.get(p.team_id) || [];
        if (!membershipsByAthlete.has(p.athlete_id)) membershipsByAthlete.set(p.athlete_id, []);
        if (teamRegs.length > 0) {
            teamRegs.forEach(r => {
                const t = context.tournamentMap.get(r.tournament_id);
                membershipsByAthlete.get(p.athlete_id).push({
                    team_id: p.team_id,
                    team_name: team?.name || "-",
                    data_source: p.data_source || context.athleteMap.get(p.athlete_id)?.data_source || "LIVE",
                    tournament_id: r.tournament_id,
                    tournament_name: t?.name || "-",
                    tournament_data_source: t?.data_source || "LIVE",
                    sport: t?.sport || "-",
                    registration_status: r.status
                });
            });
        } else {
            membershipsByAthlete.get(p.athlete_id).push({
                team_id: p.team_id,
                team_name: team?.name || "-",
                data_source: p.data_source || context.athleteMap.get(p.athlete_id)?.data_source || "LIVE",
                tournament_id: null,
                tournament_name: "-",
                sport: "-",
                registration_status: "Unlinked"
            });
        }
    });

    const athleteDirectory = context.athletes
        .map(a => ({
            athlete_id: a.id,
            athlete_code: a.athlete_code,
            full_name: a.full_name,
            data_source: a.data_source || "LIVE",
            memberships: membershipsByAthlete.get(a.id) || []
        }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));

    return {
        min_recovery_minutes: minRecoveryMinutes,
        total_athletes: athleteDirectory.length,
        total_scheduled_matches: scheduled.length,
        conflicts: allConflicts,
        athletes: athleteDirectory
    };
}

module.exports = {
    MATCH_DURATION_MINUTES,
    DEFAULT_MIN_RECOVERY_MINUTES,
    normalizeAthleteCode,
    normalizeName,
    toTimestampMinutes,
    getMinRecoveryMinutes,
    setMinRecoveryMinutes,
    resolveOrCreateAthlete,
    ensureTeamDoesNotHaveAthlete,
    loadConflictContext,
    evaluateCandidateMatchConflicts,
    detectAthleteConflictsForSchedule,
    scanAllScheduledAthleteConflicts
};
