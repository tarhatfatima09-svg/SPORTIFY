const supabase = require("../supabase");
const {
    MATCH_DURATION_MINUTES,
    getMinRecoveryMinutes,
    loadConflictContext,
    evaluateCandidateMatchConflicts
} = require("./athleteConflictService");

const INCIDENT_TYPES = ["venue_unavailable", "referee_unavailable", "match_delayed", "team_withdrawn"];
const RESOURCE_GAP_MINUTES = 120;

function refereeSupportsSport(referee, sport) {
    const expertise = String(referee?.expertise || "").trim().toLowerCase();
    const target = String(sport || "").trim().toLowerCase();
    return !expertise || expertise === "multi-sport" || expertise.includes(target);
}

function stamp(date, time) {
    const value = Date.parse(`${String(date).slice(0, 10)}T${String(time).slice(0, 5)}:00Z`);
    return Number.isNaN(value) ? null : Math.floor(value / 60000);
}

function addMinutes(date, time, minutes) {
    const value = stamp(date, time);
    if (value === null) return null;
    const next = new Date((value + minutes) * 60000);
    return { match_date: next.toISOString().slice(0, 10), match_time: next.toISOString().slice(11, 16) };
}

function label(m, context) {
    return `${context.teamMap.get(Number(m.team_a_id))?.name || "Team"} vs ${context.teamMap.get(Number(m.team_b_id))?.name || "Team"}`;
}

async function loadRecoveryContext({ dataSource = "LIVE" } = {}) {
    const scope = query => dataSource ? query.eq("data_source", dataSource) : query;
    const [athlete, refereesResult, tournamentsResult, teamsResult, matchesResult] = await Promise.all([
        loadConflictContext({ dataSource }),
        scope(supabase.from("referees").select("id, name, expertise, availability, data_source, source_record_id")),
        scope(supabase.from("tournaments").select("id, name, sport, start_date, end_date, location, data_source, source_record_id")),
        scope(supabase.from("teams").select("id, name, data_source, source_record_id")),
        scope(supabase.from("matches").select("*")).order("match_date").order("match_time")
    ]);
    const err = refereesResult.error || tournamentsResult.error || teamsResult.error || matchesResult.error;
    if (err) throw new Error(err.message);
    return {
        ...athlete,
        referees: refereesResult.data || [],
        tournaments: tournamentsResult.data || [],
        teams: teamsResult.data || [],
        matches: matchesResult.data || [],
        refereeMap: new Map((refereesResult.data || []).map(r => [Number(r.id), r])),
        tournamentMap: new Map((tournamentsResult.data || []).map(t => [Number(t.id), t]))
    };
}

function identifyAffected(incident, context) {
    const scheduled = context.matches.filter(m => m.status === "Scheduled");
    let rows = [];
    switch (incident.type) {
        case "venue_unavailable": {
            const start = stamp(incident.date, incident.time || "00:00");
            const end = start + Math.max(1, Number(incident.duration_minutes) || 60);
            rows = scheduled.filter(m => {
                if (String(m.venue).trim().toLowerCase() !== String(incident.venue || "").trim().toLowerCase()) return false;
                const at = stamp(m.match_date, m.match_time);
                return at !== null && at < end && at + MATCH_DURATION_MINUTES > start;
            });
            break;
        }
        case "referee_unavailable": {
            const start = stamp(incident.date, incident.time || "00:00");
            const end = start + Math.max(1, Number(incident.duration_minutes) || 60);
            rows = scheduled.filter(m => {
                if (Number(m.referee_id) !== Number(incident.referee_id)) return false;
                const at = stamp(m.match_date, m.match_time);
                return at !== null && at < end && at + MATCH_DURATION_MINUTES > start;
            });
            break;
        }
        case "match_delayed":
            rows = scheduled.filter(m => Number(m.id) === Number(incident.match_id));
            break;
        case "team_withdrawn":
            rows = scheduled.filter(m => [Number(m.team_a_id), Number(m.team_b_id)].includes(Number(incident.team_id)));
            break;
        default: throw Object.assign(new Error("Select a supported incident type."), { status: 400 });
    }
    if (["venue_unavailable", "referee_unavailable", "team_withdrawn"].includes(incident.type) && !rows.length) {
        throw Object.assign(new Error("No scheduled matches are affected by this incident."), { status: 404 });
    }
    if (incident.type === "match_delayed" && rows.length !== 1) {
        throw Object.assign(new Error("Select a scheduled match to delay."), { status: 404 });
    }
    return rows;
}

function resourceConflicts(candidate, schedule, context) {
    const cStart = stamp(candidate.match_date, candidate.match_time);
    const t = context.tournamentMap.get(Number(candidate.tournament_id));
    const errors = [];
    if (!t || candidate.match_date < String(t.start_date).slice(0, 10) || candidate.match_date > String(t.end_date).slice(0, 10)) {
        errors.push("outside tournament dates");
    }
    if (!candidate.venue || !candidate.referee_id || !cStart) errors.push("missing schedule details");
    for (const other of schedule) {
        if (Number(other.id) === Number(candidate.id) || other.status !== "Scheduled") continue;
        const oStart = stamp(other.match_date, other.match_time);
        if (oStart === null) continue;
        const close = Math.abs(cStart - oStart) < RESOURCE_GAP_MINUTES;
        if (close && [Number(candidate.team_a_id), Number(candidate.team_b_id)].some(id => [Number(other.team_a_id), Number(other.team_b_id)].includes(id))) errors.push("team rest conflict");
        if (close && Number(candidate.referee_id) === Number(other.referee_id)) errors.push("referee rest conflict");
        if (close && String(candidate.venue).trim().toLowerCase() === String(other.venue).trim().toLowerCase()) errors.push("venue occupancy conflict");
    }
    return [...new Set(errors)];
}

function minimumRestFor(m, otherMatches) {
    const start = stamp(m.match_date, m.match_time);
    const rests = otherMatches.filter(x => x.status === "Scheduled").map(x => stamp(x.match_date, x.match_time)).filter(x => x !== null).map(x => Math.max(0, Math.abs(x - start) - MATCH_DURATION_MINUTES));
    return rests.length ? Math.min(...rests) : null;
}

function isScheduleFeasible(schedule, context, minRecoveryMinutes) {
    const active = schedule.filter(m => m.status === "Scheduled");
    for (const match of active) {
        const tournament = context.tournamentMap.get(Number(match.tournament_id));
        if (!tournament || match.match_date < String(tournament.start_date).slice(0, 10) || match.match_date > String(tournament.end_date).slice(0, 10)) return false;
        if (context.refereeMap.get(Number(match.referee_id))?.availability !== "Available") return false;
        const athleteIssues = evaluateCandidateMatchConflicts({ candidate: { ...match, match_id: match.id }, context, minRecoveryMinutes, overrideMatches: active });
        if (athleteIssues.length) return false;
    }
    for (let i = 0; i < active.length; i += 1) {
        for (let j = i + 1; j < active.length; j += 1) {
            if (resourceConflicts(active[i], [active[j]], context).length) return false;
        }
    }
    return true;
}

function planRecovery({ incident, context, minRecoveryMinutes, maxPlans = 3 }) {
    const affected = identifyAffected(incident, context);
    const withdrawn = incident.type === "team_withdrawn" ? Number(incident.team_id) : null;
    const movable = affected.filter(m => !withdrawn || ![Number(m.team_a_id), Number(m.team_b_id)].includes(withdrawn));
    const staged = context.matches.map(m => ({ ...m }));
    const cancelled = affected.filter(m => withdrawn && [Number(m.team_a_id), Number(m.team_b_id)].includes(withdrawn));
    cancelled.forEach(m => { staged.find(x => Number(x.id) === Number(m.id)).status = "Cancelled"; });
    const variants = incident.type === "match_delayed" ? [Number(incident.delay_minutes) || Number(incident.duration_minutes) || 60, 120, 240] : [0, 60, 120];
    const plans = [];
    const refList = context.referees.filter(r => r.availability === "Available");
    const affectedTournament = context.tournamentMap.get(Number(affected[0].tournament_id));
    const supportedVenues = (context.venues || [])
        .filter(v => !v.supported_sport || String(v.supported_sport).toLowerCase() === String(affectedTournament?.sport || "").toLowerCase() || String(v.supported_sport).toLowerCase() === "multi-sport")
        .map(v => v.venue_name || v.name)
        .filter(Boolean);
    const venueList = [...new Set([affectedTournament?.location, ...supportedVenues, ...context.matches.map(m => m.venue)].filter(Boolean))];

    for (const [variantIndex, baseShift] of variants.entries()) {
        const trial = staged.map(m => ({ ...m }));
        const changes = [];
        let valid = true;
        for (const original of movable) {
            const draft = trial.find(m => Number(m.id) === Number(original.id));
            const currentRef = context.refereeMap.get(Number(original.referee_id));
            const sport = context.tournamentMap.get(Number(original.tournament_id))?.sport;
            const refereeAffected = incident.type === "referee_unavailable" && Number(original.referee_id) === Number(incident.referee_id);
            const candidateRefs = refereeAffected
                ? refList.filter(r => Number(r.id) !== Number(incident.referee_id) && refereeSupportsSport(r, sport))
                : currentRef?.availability === "Available" ? [currentRef] : refList.filter(r => refereeSupportsSport(r, sport));
            const candidateVenues = incident.type === "venue_unavailable" ? venueList.filter(v => String(v).toLowerCase() !== String(incident.venue).toLowerCase()) : [original.venue, ...venueList];
            const shifts = incident.type === "match_delayed" ? [baseShift, baseShift + 60, baseShift + 120, baseShift + 1440, baseShift + 2880] : [baseShift, baseShift + 60, baseShift + 120, baseShift + 1440, baseShift + 2880];
            let selected = null;
            outer: for (const shift of [...new Set(shifts)]) {
                const time = addMinutes(original.match_date, original.match_time, shift);
                if (!time) continue;
                for (const venue of [...new Set(candidateVenues)]) for (const referee of [...new Map(candidateRefs.map(r => [Number(r.id), r])).values()]) {
                    const candidate = { ...draft, ...time, venue, referee_id: Number(referee.id), status: "Scheduled" };
                    const localSchedule = trial.filter(m => Number(m.id) !== Number(draft.id));
                    const resourceIssues = resourceConflicts(candidate, localSchedule, context);
                    const athleteIssues = evaluateCandidateMatchConflicts({ candidate: { ...candidate, match_id: candidate.id }, context, minRecoveryMinutes, overrideMatches: localSchedule });
                    if (!resourceIssues.length && !athleteIssues.length) { selected = candidate; break outer; }
                }
            }
            if (!selected) { valid = false; break; }
            Object.assign(draft, selected);
            const originalRef = context.refereeMap.get(Number(original.referee_id));
            const newRef = context.refereeMap.get(Number(selected.referee_id)) || refList.find(r => Number(r.id) === Number(selected.referee_id));
            changes.push({ match_id: original.id, original: { match_date: original.match_date, match_time: String(original.match_time).slice(0,5), venue: original.venue, referee_id: original.referee_id, referee_name: originalRef?.name || "-", status: original.status }, proposed: { match_date: selected.match_date, match_time: selected.match_time, venue: selected.venue, referee_id: selected.referee_id, referee_name: newRef?.name || "-", status: "Scheduled" }, teams: label(original, context), tournament_id: original.tournament_id, team_a_id: original.team_a_id, team_b_id: original.team_b_id });
        }
        for (const original of cancelled) {
            changes.push({ match_id: original.id, original: { match_date: original.match_date, match_time: String(original.match_time).slice(0,5), venue: original.venue, referee_id: original.referee_id, status: original.status }, proposed: { match_date: original.match_date, match_time: String(original.match_time).slice(0,5), venue: original.venue, referee_id: original.referee_id, status: "Cancelled" }, teams: label(original, context), tournament_id: original.tournament_id, team_a_id: original.team_a_id, team_b_id: original.team_b_id });
        }
        if (valid && changes.length && isScheduleFeasible(trial, context, minRecoveryMinutes)) {
            for (const change of changes.filter(c => c.proposed.status === "Scheduled")) {
                const scheduled = trial.filter(m => Number(m.id) !== Number(change.match_id) && m.status === "Scheduled");
                const teamIds = [Number(change.team_a_id), Number(change.team_b_id)];
                const teamMatches = scheduled.filter(m => [Number(m.team_a_id), Number(m.team_b_id)].some(id => teamIds.includes(id)));
                const athleteIds = new Set(teamIds.flatMap(id => (context.rosterByTeam.get(id) || []).map(p => Number(p.athlete_id))));
                const athleteMatches = scheduled.filter(m => [Number(m.team_a_id), Number(m.team_b_id)].some(id => (context.rosterByTeam.get(id) || []).some(p => athleteIds.has(Number(p.athlete_id)))));
                const refereeMatches = scheduled.filter(m => Number(m.referee_id) === Number(change.proposed.referee_id));
                change.proposed.team_rest_minutes = minimumRestFor(trial.find(m => Number(m.id) === Number(change.match_id)), teamMatches);
                change.proposed.athlete_rest_minutes = minimumRestFor(trial.find(m => Number(m.id) === Number(change.match_id)), athleteMatches);
                change.proposed.referee_rest_minutes = minimumRestFor(trial.find(m => Number(m.id) === Number(change.match_id)), refereeMatches);
            }
            const proposedSchedule = trial;
            const sortedCompletion = proposedSchedule.filter(m => m.status === "Scheduled").map(m => `${m.match_date}T${m.match_time}`).sort();
            const last = sortedCompletion[sortedCompletion.length - 1] || null;
            plans.push({ label: `Recovery option ${plans.length + 1}`, affected_matches: affected.length, rescheduled_matches: movable.length, changes, projected_completion: last, warnings: [], score: changes.filter(c => c.original.match_date !== c.proposed.match_date).length + changes.filter(c => c.original.venue !== c.proposed.venue).length });
        }
        if (plans.length >= maxPlans) break;
    }
    plans.sort((a,b) => a.score - b.score);
    plans.forEach((p,i) => { p.label = `Recovery option ${i+1}`; });
    return { affected_matches: affected.map(m => ({ match_id: m.id, teams: label(m, context), tournament_id: m.tournament_id, match_date: m.match_date, match_time: String(m.match_time).slice(0,5), venue: m.venue, status: m.status })), plans, explanation: plans.length ? null : "No valid schedule fits the tournament dates and current team, referee, venue, and athlete recovery constraints." };
}

async function generateRecoveryPlans(incident, { dataSource = "LIVE" } = {}) {
    if (!incident || !INCIDENT_TYPES.includes(incident.type)) throw Object.assign(new Error("Invalid incident type."), { status: 400 });
    const context = await loadRecoveryContext({ dataSource });
    const minRecoveryMinutes = await getMinRecoveryMinutes();
    return { ...planRecovery({ incident, context, minRecoveryMinutes }), min_recovery_minutes: minRecoveryMinutes };
}

async function applyRecoveryPlan(req, payload) {
    const { incident, plan } = payload || {};
    if (!incident || !INCIDENT_TYPES.includes(incident.type) || !plan || !Array.isArray(plan.changes) || !plan.changes.length) {
        throw Object.assign(new Error("A valid incident and generated recovery plan are required."), { status: 400 });
    }
    const fresh = await loadRecoveryContext({ dataSource: "LIVE" });
    const minRecoveryMinutes = await getMinRecoveryMinutes();
    const replanned = planRecovery({ incident, context: fresh, minRecoveryMinutes });
    const targetKey = changes => JSON.stringify((changes || []).map(c => [Number(c.match_id), c.proposed?.match_date, String(c.proposed?.match_time || "").slice(0, 5), c.proposed?.venue, Number(c.proposed?.referee_id), c.proposed?.status]));
    const chosen = replanned.plans.find(p => targetKey(p.changes) === targetKey(plan.changes));
    if (!chosen) throw Object.assign(new Error("Schedule changed since this plan was generated. Generate a new plan before applying."), { status: 409 });
    const updates = chosen.changes.map(c => ({ match_id: c.match_id, ...c.proposed }));
    const audit = { admin_id: String(req.admin.admin_id), admin_username: req.admin.username, incident_type: incident.type, incident_summary: String(incident.reason || incident.type.replaceAll("_", " ")).slice(0,500), incident_payload: incident, selected_plan_label: chosen.label, plan_summary: { affected_matches: chosen.affected_matches, rescheduled_matches: chosen.rescheduled_matches, projected_completion: chosen.projected_completion }, changed_fixtures: chosen.changes };
    const { data, error } = await supabase.rpc("apply_recovery_plan_tx", { p_updates: updates, p_audit: audit });
    if (error) throw Object.assign(new Error(error.message), { status: 409 });
    return data;
}

module.exports = { INCIDENT_TYPES, loadRecoveryContext, planRecovery, generateRecoveryPlans, applyRecoveryPlan };
