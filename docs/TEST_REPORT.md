# Test Report — Sports Tournament Management System (Sportify)

## Automated Execution Summary (`npm test` → [runTests.js](file:///c:/Users/user/SPORTS-TOURNAMENT/tests/runTests.js))
- **JS Syntax Verification (`node --check`)**: **58/58 `.js` files PASS** across `backend/`, `database/`, `public/js/`, and `tests/`.
- **Unit Tests**: **4/4 PASS** (`hashPassword`/`verifyPassword`, `generateRefereeToken`/`hashToken`, `signSessionToken`/`verifySessionToken`, `formatMatchResult`).
- **HTTP Static & Auth-Guard Checks**: **24/24 PASS** (all public HTML/CSS/JS assets `200`, unauthenticated `/admin/dashboard.html` `302`, `/team-dashboard.html` `302`, `/api/admin/*` `401`, `/api/team/portal` `401`, missing referee token `400`).
- **Live Supabase PostgreSQL E2E Workflow**: **PASS** against live Supabase database.

---

## Functional & Security Test Matrix

| TC# | Test Description | Expected Result | Verification Method | Status |
|---|---|---|---|---|
| TC-01 | Admin login with valid credentials | Authenticates against `admins.password_hash`, sets `HttpOnly` cookie, returns `200` | Executed in `tests/runTests.js` (`POST /api/auth/login`) | **PASS** |
| TC-02 | Admin login with invalid credentials | Returns HTTP `401` with error message | Executed in `tests/runTests.js` + `verifyPassword` unit test | **PASS** |
| TC-03 | Unauthorized access to admin pages & APIs | `/admin/dashboard.html` redirects `302` to `/admin-login.html`; `/api/admin/*` returns `401` | Executed in `tests/runTests.js` | **PASS** |
| TC-04 | Tournament creation and editing | Validates dates/limits and saves tournament in `public.tournaments` | Creation executed in `tests/runTests.js`; edit implemented in `tournamentController.js` | **PASS** (Create E2E) |
| TC-05 | Tournament publishing and unpublishing | Published tournament appears on `/api/public/tournaments/:id` | Executed in `tests/runTests.js` (`GET /api/public/tournaments/:id`) | **PASS** |
| TC-06 | Successful team registration | Creates team, players, and `Pending` registration with `REG-100x` | Executed in `tests/runTests.js` (`POST /api/public/registrations`) | **PASS** |
| TC-07 | Invalid team registration | Rejects missing fields, invalid phone/email, or out-of-range player count | Validation implemented in `publicController.js` & `registerTeam.js` | Implemented |
| TC-08 | Duplicate registration prevention | Rejects duplicate team name in same tournament with `409 Conflict` | Executed in `tests/runTests.js` (`409` verified) | **PASS** |
| TC-09 | Registration deadline validation | Rejects registration past `registration_deadline` or when closed | Validation implemented in `publicController.js` | Implemented |
| TC-10 | Registration approval and rejection | Approve sets `Approved`; Reject records optional `rejection_reason` | Approve executed in `tests/runTests.js` (`PATCH .../approve`) | **PASS** (Approve E2E) |
| TC-11 | Player addition, editing, and deletion | Admin and Team Leader manage team players within `min_players`–`max_players` | Implemented in `playerController.js` & `teamLeaderController.js` | Implemented |
| TC-12 | Referee addition, editing, and deletion | Admin creates referee; blocks deleting referee assigned to matches | Creation executed in `tests/runTests.js` (`POST /api/admin/referees`) | **PASS** (Create E2E) |
| TC-13 | Match creation (manual fixture) | Schedules match between two approved teams and returns referee link | Executed in `tests/runTests.js` (`POST /api/admin/matches`) | **PASS** |
| TC-14 | Prevention of a team playing itself | Rejects `team_a_id === team_b_id` (`400`) + SQL `CHECK` constraint | Implemented in `fixtureController.js` & `schema.sql` | Implemented |
| TC-15 | Schedule-conflict prevention | Prevents overlapping matches (< 120 mins) for teams and referee | Implemented in `fixtureController.js` (`validateMatchScheduling`) | Implemented |
| TC-16 | Referee token generation | Generates 64-char hex token, stores SHA-256 hash, returns link | Unit tested + E2E verified in `tests/runTests.js` | **PASS** |
| TC-17 | Valid referee score submission | Saves scores, marks `Completed`, sets `token_used_at` | Executed in `tests/runTests.js` (`POST /api/referee/submit`) | **PASS** |
| TC-18 | Invalid or missing token rejection | Missing token returns `400`; unknown/expired returns `404`/`410` | Missing token `400` executed in `tests/runTests.js`; `404`/`410` in `refereeController.js` | **PASS** (Missing Token) |
| TC-19 | Duplicate score submission prevention | Re-submitting used token returns `409 Conflict` | Executed in `tests/runTests.js` (`409` verified) | **PASS** |
| TC-20 | Automatic winner calculation | Higher score team declared winner (`"<Team> won"`) | Unit tested (`formatMatchResult`) + E2E verified | **PASS** |
| TC-21 | Draw calculation where applicable | Equal scores recorded as `"Draw"` awarding `draw_points` | Unit tested (`formatMatchResult`) | **PASS** (Unit) |
| TC-22 | Automatic ranking calculation | Winner receives 3 points and ranks #1 on public details standings | Executed in `tests/runTests.js` (`standings[0].points === 3`) | **PASS** |
| TC-23 | Ranking recalculation after result correction | Admin score update recalculates standings dynamically | Implemented in `scoreController.js` & `standings.js` | Implemented |
| TC-24 | Public tournament details update | Public details reflects newly submitted referee score & standings | Executed in `tests/runTests.js` | **PASS** |
| TC-25 | Responsive layout testing | Adaptive CSS breakpoints at 1100px, 920px, 680px | Implemented in `public/css/responsive.css` | Implemented (Visual CSS) |
| TC-26 | Team Leader separate login & isolation | Valid `captain_email` + `REG-100x` sets `sportify_team_session`; wrong credentials return `401`; unauthenticated `/team-dashboard.html` redirects `302` | Executed in `tests/runTests.js` | **PASS** |
