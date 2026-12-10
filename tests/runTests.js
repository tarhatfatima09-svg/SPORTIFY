const assert = require("assert");
const { spawn } = require("child_process");
require("dotenv").config();

const {
    hashPassword,
    verifyPassword,
    generateRefereeToken,
    hashToken,
    signSessionToken,
    verifySessionToken
} = require("../backend/utils/security");
const { formatMatchResult } = require("../backend/utils/standings");
const { planRecovery } = require("../backend/services/recoveryService");
const { evaluateCandidateMatchConflicts } = require("../backend/services/athleteConflictService");
const { validateIncident } = require("../backend/controllers/recoveryController");
const supabase = require("../backend/supabase");

async function runUnitTests() {
    const hash = hashPassword("Admin@1234");
    assert.strictEqual(verifyPassword("Admin@1234", hash), true, "Valid password should verify");
    assert.strictEqual(verifyPassword("WrongPass", hash), false, "Invalid password must fail");

    const { rawToken, tokenHash } = generateRefereeToken();
    assert.strictEqual(rawToken.length, 64, "Raw token should be 64 hex chars");
    assert.strictEqual(hashToken(rawToken), tokenHash, "Token hash should match SHA-256");

    const signed = signSessionToken({ admin_id: 1, username: "admin", exp: Date.now() + 60000 });
    const parsed = verifySessionToken(signed);
    assert.strictEqual(parsed.username, "admin", "Valid session token should decode");
    assert.strictEqual(verifySessionToken(signed + "tamper"), null, "Tampered token must fail");

    assert.strictEqual(formatMatchResult("Eagles", "Tigers", 2, 1), "Eagles won");
    assert.strictEqual(formatMatchResult("Eagles", "Tigers", 1, 2), "Tigers won");
    assert.strictEqual(formatMatchResult("Eagles", "Tigers", 1, 1), "Draw");

    const recoveryContext = {
        matches: [{ id: 10, tournament_id: 1, team_a_id: 1, team_b_id: 2, referee_id: 5, match_date: "2030-05-10", match_time: "10:00", venue: "Old Ground", status: "Scheduled" }],
        tournaments: [{ id: 1, name: "Test Cup", sport: "Football", start_date: "2030-05-10", end_date: "2030-05-12", location: "Backup Ground" }],
        tournamentMap: new Map([[1, { id: 1, name: "Test Cup", sport: "Football", start_date: "2030-05-10", end_date: "2030-05-12", location: "Backup Ground" }]]),
        teamMap: new Map([[1, { name: "Eagles" }], [2, { name: "Tigers" }]]),
        refereeMap: new Map([[5, { id: 5, name: "Ref A", expertise: "Football", availability: "Available" }]]),
        referees: [{ id: 5, name: "Ref A", expertise: "Football", availability: "Available" }],
        rosterByTeam: new Map(), athleteMap: new Map()
    };
    const venuePlan = planRecovery({ incident: { type: "venue_unavailable", venue: "Old Ground", date: "2030-05-10", time: "10:00", duration_minutes: 120 }, context: recoveryContext, minRecoveryMinutes: 120 });
    assert.ok(venuePlan.plans.length > 0, "A venue incident with an available alternative should produce a feasible plan");
    assert.strictEqual(venuePlan.plans[0].changes[0].proposed.venue, "Backup Ground");
    const identityContext = { rosterByTeam: new Map([[1, [{ athlete_id: 99, athlete_code: "STU-1", athlete_name: "Alex" }]], [2, []]]), tournamentMap: new Map([[1, { sport: "Football", name: "Test Cup" }]]), teamMap: new Map([[1, { name: "Eagles" }], [2, { name: "Tigers" }]]) };
    const clash = evaluateCandidateMatchConflicts({ candidate: { tournament_id: 1, team_a_id: 1, team_b_id: 2, match_date: "2030-05-10", match_time: "10:00" }, context: identityContext, minRecoveryMinutes: 120, overrideMatches: [{ id: 11, tournament_id: 2, team_a_id: 1, team_b_id: 3, match_date: "2030-05-10", match_time: "11:00", status: "Scheduled" }] });
    assert.strictEqual(clash[0].conflict_type, "Direct Time Overlap", "Athlete checks should span sports and tournament IDs using the shared athlete identity");
    assert.strictEqual(evaluateCandidateMatchConflicts({ candidate: { tournament_id: 1, team_a_id: 1, team_b_id: 2, match_date: "2030-05-10", match_time: "10:00" }, context: identityContext, minRecoveryMinutes: 120, overrideMatches: [{ id: 12, tournament_id: 3, team_a_id: 4, team_b_id: 5, match_date: "2030-05-10", match_time: "11:00", status: "Scheduled" }] }).length, 0, "Similar names or unrelated teams should not create an athlete conflict");
    const similarNameContext = { ...identityContext, rosterByTeam: new Map([...identityContext.rosterByTeam, [4, [{ athlete_id: 100, athlete_code: "STU-2", athlete_name: "Alex" }]]]) };
    assert.strictEqual(evaluateCandidateMatchConflicts({ candidate: { tournament_id: 1, team_a_id: 1, team_b_id: 2, match_date: "2030-05-10", match_time: "10:00" }, context: similarNameContext, minRecoveryMinutes: 120, overrideMatches: [{ id: 13, tournament_id: 3, team_a_id: 4, team_b_id: 5, match_date: "2030-05-10", match_time: "10:00", status: "Scheduled" }] }).length, 0, "Two athletes with the same name and different unique IDs remain distinct");
    assert.throws(() => validateIncident({ type: "team_withdrawn", team_id: 0 }), /Choose a team/);
    assert.strictEqual(validateIncident({ type: "match_delayed", match_id: 10, delay_minutes: 60 }).delay_minutes, 60);
    const refereeContext = { ...recoveryContext, referees: [...recoveryContext.referees, { id: 6, name: "Ref B", expertise: "Football", availability: "Available" }], refereeMap: new Map([...recoveryContext.refereeMap, [6, { id: 6, name: "Ref B", expertise: "Football", availability: "Available" }]]) };
    const refPlan = planRecovery({ incident: { type: "referee_unavailable", referee_id: 5, date: "2030-05-10", time: "10:00", duration_minutes: 120 }, context: refereeContext, minRecoveryMinutes: 120 });
    assert.ok(refPlan.plans.length && refPlan.plans[0].changes[0].proposed.referee_id === 6, "Referee outage plan reassigns to an available qualified referee");
    const delayPlan = planRecovery({ incident: { type: "match_delayed", match_id: 10, delay_minutes: 60 }, context: recoveryContext, minRecoveryMinutes: 120 });
    assert.ok(delayPlan.plans.length && delayPlan.plans[0].changes[0].proposed.match_time >= "11:00", "Match delay plan moves the selected fixture by the reported delay");
    const withdrawnPlan = planRecovery({ incident: { type: "team_withdrawn", team_id: 1 }, context: recoveryContext, minRecoveryMinutes: 120 });
    assert.strictEqual(withdrawnPlan.plans[0].changes[0].proposed.status, "Cancelled", "Withdrawn team fixtures are cancelled without deleting match records");
    const noVenuePlan = planRecovery({ incident: { type: "venue_unavailable", venue: "Old Ground", date: "2030-05-10", time: "10:00", duration_minutes: 120 }, context: { ...recoveryContext, tournaments: [{ ...recoveryContext.tournaments[0], location: "Old Ground" }], tournamentMap: new Map([[1, { ...recoveryContext.tournaments[0], location: "Old Ground" }]]) }, minRecoveryMinutes: 120 });
    assert.strictEqual(noVenuePlan.plans.length, 0, "Unavailable venue with no alternative produces no invalid plan");

    console.log("PASS: Security, athlete identity/conflicts, and incident recovery unit tests (20 assertions)");
}

async function runHttpTests(baseUrl) {
    const publicPages = [
        "/", "/index.html", "/tournaments.html", "/tournament-details.html",
        "/register-team.html", "/team-login.html", "/admin-login.html", "/referee-score.html",
        "/css/style.css", "/css/auth.css", "/css/dashboard.css", "/css/responsive.css",
        "/js/common.js", "/js/home.js", "/js/publicTournaments.js", "/js/tournamentDetails.js",
        "/js/registerTeam.js", "/js/teamAuth.js", "/js/teamDashboard.js",
        "/js/adminAuth.js", "/js/refereeScore.js",
        "/js/admin/athletes.js", "/js/admin/recovery.js", "/js/admin/matches.js"
    ];

    for (const p of publicPages) {
        const res = await fetch(baseUrl + p);
        assert.strictEqual(res.status, 200, `Expected 200 for ${p}, got ${res.status}`);
    }

    const adminPageRes = await fetch(baseUrl + "/admin/dashboard.html", { redirect: "manual" });
    assert.strictEqual(adminPageRes.status, 302, "Unauthenticated admin page should redirect");
    assert.ok((adminPageRes.headers.get("location") || "").includes("/admin-login.html"));
    for (const page of ["athletes.html", "recovery.html"]) {
        const res = await fetch(`${baseUrl}/admin/${page}`, { redirect: "manual" });
        assert.strictEqual(res.status, 302, `${page} must be protected by the existing admin page guard`);
    }

    const teamPageRes = await fetch(baseUrl + "/team-dashboard.html", { redirect: "manual" });
    assert.strictEqual(teamPageRes.status, 302, "Unauthenticated team portal should redirect");
    assert.ok((teamPageRes.headers.get("location") || "").includes("/team-login.html"));

    const adminApiRes = await fetch(baseUrl + "/api/admin/tournaments");
    assert.strictEqual(adminApiRes.status, 401, "Unauthenticated admin API must return 401");
    assert.strictEqual((await fetch(baseUrl + "/api/admin/athletes/conflicts")).status, 401, "Athlete schedule data must require admin authentication");
    assert.strictEqual((await fetch(baseUrl + "/api/admin/recovery/options")).status, 401, "Recovery options must require admin authentication");
    assert.strictEqual((await fetch(baseUrl + "/api/admin/recovery/audits")).status, 401, "Recovery audit history must require admin authentication");

    const teamApiRes = await fetch(baseUrl + "/api/team/portal");
    assert.strictEqual(teamApiRes.status, 401, "Unauthenticated team API must return 401");

    const refMissing = await fetch(baseUrl + "/api/referee/match");
    assert.strictEqual(refMissing.status, 400, "Missing referee token should return 400");

    console.log("PASS: HTTP static, auth-guard, and route tests (36 checks)");
}

async function runSupabaseE2ETests(baseUrl) {
    const { error: checkErr } = await supabase.from("admins").select("id").limit(1);
    if (checkErr) {
        console.log(
            `SKIP: Live Supabase E2E tests skipped (${checkErr.message}). Run database/schema.sql in Supabase SQL Editor, add SUPABASE_SERVICE_ROLE_KEY to .env, and run "npm run seed-db".`
        );
        return;
    }

    const username = process.env.ADMIN_DEFAULT_USERNAME || "admin";
    const password = process.env.ADMIN_DEFAULT_PASSWORD || "Admin@1234";

    const badLogin = await fetch(baseUrl + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: "wrong-password" })
    });
    assert.strictEqual(badLogin.status, 401, "Invalid admin credentials must return 401");

    const okLogin = await fetch(baseUrl + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
    });
    if (okLogin.status !== 200) {
        console.log("SKIP: Live Supabase E2E tests skipped (default admin not seeded yet — run npm run seed-db).");
        return;
    }

    const cookie = (okLogin.headers.get("set-cookie") || "").split(";")[0];
    assert.ok(cookie.includes("sportify_admin_session="), "Admin session cookie must be set");
    const authHeaders = { "Content-Type": "application/json", Cookie: cookie };

    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

    const createT = await fetch(baseUrl + "/api/admin/tournaments", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
            tournament_name: "E2E Test Football Cup",
            sport: "Football",
            description: "Automated Supabase E2E test",
            start_date: today,
            end_date: nextWeek,
            venue: "College Ground",
            registration_deadline: today,
            max_teams: 8,
            min_players: 2,
            max_players: 11,
            format: "League",
            win_points: 3,
            draw_points: 1,
            loss_points: 0,
            status: "Registration Open",
            is_published: true
        })
    }).then(r => r.json());
    assert.ok(createT.tournament_id, "Tournament should be created");

    const regTeam = async (teamName) => {
        const r = await fetch(baseUrl + "/api/public/registrations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                tournament_id: createT.tournament_id,
                team_name: teamName,
                captain_name: `${teamName} Capt`,
                captain_phone: "9876543210",
                captain_email: `${teamName.toLowerCase().replace(/\s+/g, "")}@test.edu`,
                players: [
                    { player_name: `${teamName} P1`, player_identifier: "01" },
                    { player_name: `${teamName} P2`, player_identifier: "02" }
                ]
            })
        });
        assert.strictEqual(r.status, 201, `Team ${teamName} registration should succeed`);
        return r.json();
    };

    const reg1 = await regTeam("E2E Eagles");
    await regTeam("E2E Tigers");

    // Team Leader login with captain email + reference number
    const badTeamLogin = await fetch(baseUrl + "/api/team/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ captain_email: "wrong@test.edu", reference_number: reg1.reference_number })
    });
    assert.strictEqual(badTeamLogin.status, 401, "Invalid team leader credentials must return 401");

    const okTeamLogin = await fetch(baseUrl + "/api/team/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ captain_email: "e2eeagles@test.edu", reference_number: reg1.reference_number })
    });
    assert.strictEqual(okTeamLogin.status, 200, "Valid team leader login must return 200");
    const teamCookie = (okTeamLogin.headers.get("set-cookie") || "").split(";")[0];
    assert.ok(teamCookie.includes("sportify_team_session="), "Team session cookie must be set");

    const teamPortalRes = await fetch(baseUrl + "/api/team/portal", { headers: { Cookie: teamCookie } });
    assert.strictEqual(teamPortalRes.status, 200, "Team leader portal must load");
    const teamPortalJson = await teamPortalRes.json();
    assert.strictEqual(teamPortalJson.registration.reference_number, reg1.reference_number);

    const dupReg = await fetch(baseUrl + "/api/public/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            tournament_id: createT.tournament_id,
            team_name: "E2E Eagles",
            captain_name: "Dup",
            captain_phone: "9876543210",
            captain_email: "dup@test.edu",
            players: [{ player_name: "P1" }, { player_name: "P2" }]
        })
    });
    assert.strictEqual(dupReg.status, 409, "Duplicate team registration must be rejected");

    const allRegs = await fetch(baseUrl + `/api/admin/registrations?tournament_id=${createT.tournament_id}`, { headers: authHeaders }).then(r => r.json());
    for (const reg of allRegs) {
        const app = await fetch(baseUrl + `/api/admin/registrations/${reg.registration_id}/approve`, { method: "PATCH", headers: authHeaders });
        assert.strictEqual(app.status, 200);
    }

    const ref = await fetch(baseUrl + "/api/admin/referees", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ referee_name: "E2E Ref", phone: "9999988888", expertise: "Football", availability: "Available" })
    }).then(r => r.json());

    const approvedTeams = await fetch(baseUrl + `/api/admin/teams?tournament_id=${createT.tournament_id}`, { headers: authHeaders }).then(r => r.json());
    const matchRes = await fetch(baseUrl + "/api/admin/matches", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
            tournament_id: createT.tournament_id,
            team_a_id: approvedTeams[0].team_id,
            team_b_id: approvedTeams[1].team_id,
            referee_id: ref.referee_id,
            match_date: today,
            match_time: "10:00",
            venue: "College Ground"
        })
    }).then(r => r.json());
    assert.ok(matchRes.referee_link, "Referee score link must be generated");

    const token = new URL(baseUrl + matchRes.referee_link).searchParams.get("token");
    const submitRes = await fetch(baseUrl + "/api/referee/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, team_a_score: 2, team_b_score: 1 })
    });
    assert.strictEqual(submitRes.status, 200, "Referee score submission must succeed");

    const replayRes = await fetch(baseUrl + "/api/referee/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, team_a_score: 0, team_b_score: 0 })
    });
    assert.strictEqual(replayRes.status, 409, "Used referee token must be rejected");

    const details = await fetch(baseUrl + `/api/public/tournaments/${createT.tournament_id}`).then(r => r.json());
    assert.strictEqual(details.standings[0].points, 3, "Winner should have 3 points");

    await supabase.from("matches").delete().eq("tournament_id", createT.tournament_id);
    await supabase.from("referees").delete().eq("id", ref.referee_id);
    await supabase.from("tournaments").delete().eq("id", createT.tournament_id);
    await supabase.from("teams").delete().in("name", ["E2E Eagles", "E2E Tigers"]);

    console.log("PASS: Live Supabase E2E workflow tests passed!");
}

async function main() {
    await runUnitTests();

    const testPort = 3099;
    const srv = spawn(process.execPath, ["backend/server.js"], {
        stdio: "ignore",
        env: { ...process.env, PORT: String(testPort) }
    });
    await new Promise(r => setTimeout(r, 1500));

    try {
        const baseUrl = `http://localhost:${testPort}`;
        await runHttpTests(baseUrl);
        if (process.argv.includes("--live-supabase-e2e")) {
            await runSupabaseE2ETests(baseUrl);
        } else {
            console.log("SKIP: Live Supabase E2E tests disabled; pass --live-supabase-e2e only for an explicitly approved test database.");
        }
    } finally {
        srv.kill();
    }
}

main().catch(err => {
    console.error("TEST FAILED:", err);
    process.exit(1);
});
