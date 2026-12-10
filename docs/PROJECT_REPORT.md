# Sports Tournament Management System (Sportify) — Final Project Report

## 1. Abstract
Sportify is a full-stack web-based Sports Tournament Management System built using **HTML5, CSS3, JavaScript, Node.js, Express.js, and Supabase PostgreSQL**. It integrates tournament administration, accountless team registration, a dedicated Team Leader portal, single-use referee score submission, and public tournament viewing around one central relational database. By deriving match winners, draws, and league standings directly from completed match records, Sportify eliminates manual spreadsheet errors and keeps organizers, captains, and spectators synchronized in real time.

## 2. Introduction
Organizing college and local sports tournaments requires coordinating team entries, verifying player rosters, assigning referees without schedule conflicts, scheduling venues, collecting verified match scores, and updating league tables. Traditional paper forms and manual spreadsheets introduce duplicate entries, scheduling clashes, and stale standings. Sportify addresses these challenges through four connected access channels backed by a single Supabase PostgreSQL database: a **Public Website**, a **Team Leader Portal**, a **Protected Admin System**, and a **Single-Use Referee Score Submission Link**.

## 3. Problem Statement
- Collecting team registrations manually leads to incomplete rosters, missed deadlines, and duplicate entries.
- Manual match scheduling frequently produces overlapping assignments for teams or referees.
- Sharing administrator accounts with match officials compromises system security.
- Manually recalculating standings after every game or score correction causes delays and inaccuracies.

## 4. Objectives
- Provide a public portal displaying published tournaments, approved team rosters (excluding private contact details), match schedules, results, and dynamically computed standings.
- Enable captains to register teams without creating accounts, enforcing tournament team-size and deadline rules and generating a unique reference number (`REG-100x`).
- Provide a separate **Team Leader Login & Portal** (`captain_email` + `REG-100x`) so captains can track approval status, manage their roster, and view their team's fixtures and standings.
- Provide a session-authenticated **Admin System** covering all 8 operational modules.
- Enable assigned referees to submit final match scores once via an unpredictable, single-use, match-specific link.

## 5. Scope of the Project
The system supports multi-sport league tournaments (Football, Cricket, Basketball, Badminton, Volleyball) with manual fixture scheduling, team-size rule enforcement, overlap conflict detection, single-use referee score submission, admin score corrections, and automated points-table generation. Features outside the academic scope—such as online payment gateways, automated knockout bracket generation, live streaming, and public spectator accounts—are excluded.

## 6. Existing System and Its Limitations
1. No centralized validation for registration deadlines, maximum teams, or min/max players per team.
2. High risk of double-booking teams or referees at overlapping match times.
3. No secure mechanism for match officials to report final scores without full admin credentials.
4. Manual points tables become inconsistent whenever results are delayed or corrected.

## 7. Proposed System
Sportify separates responsibilities into four connected portals over one database:
- **Public Website:** Read-only access to published tournaments, teams, fixtures, results, and standings, plus accountless team registration (`/index.html`, `/tournaments.html`, `/tournament-details.html`, `/register-team.html`).
- **Team Leader Portal:** Separate login (`/team-login.html`) and team dashboard (`/team-dashboard.html`) secured by an isolated `HttpOnly` signed cookie (`sportify_team_session`).
- **Admin System:** Separate login (`/admin-login.html`) with no public admin signup, secured by `scrypt` salted password hashing and `sportify_admin_session` cookie protecting `/admin/*.html` and `/api/admin/*`.
- **Referee Score Submission:** Minimal token-gated form (`/referee-score.html?token=...`) validated against a SHA-256 `access_token_hash` for single-use score entry.

## 8. Functional Requirements
1. Public tournament listing (published tournaments only) and tournament details view.
2. Public team registration with dynamic player rows, deadline/limit validation, duplicate prevention, and `REG-100x` confirmation.
3. Separate Team Leader login (`captain_email` + `reference_number`) and team-scoped roster/schedule portal.
4. Admin login/logout with server-side session verification.
5. Admin tournament CRUD, publish/unpublish toggle, and registration open/close controls.
6. Admin pending registration review (`View Details`, `Approve`, `Reject` with optional reason).
7. Admin approved team & player management and referee directory management.
8. Manual fixture scheduling with approved-team filtering, date-range checks, team/referee conflict checks, and single-use referee link generation/copying.
9. Referee single-use score submission and admin score corrections with automatic standings recalculation.

## 9. Non-Functional Requirements
- **Security:** `crypto.scryptSync` salted password hashing, `crypto.timingSafeEqual` verification, `HttpOnly` HMAC-SHA256 signed session cookies, SHA-256 hashed single-use referee tokens, Row Level Security (RLS) enabled on all 7 Supabase tables with server-side `SUPABASE_SERVICE_ROLE_KEY` isolated in `.env`, and exclusion of private contacts from public APIs.
- **Data Integrity:** Relational foreign keys, unique `(tournament_id, team_id)` registration constraint, `CHECK (team_a_id <> team_b_id)`, and atomic conditional update on referee token consumption.
- **Usability & Responsiveness:** Consistent responsive CSS supporting desktop, tablet, and mobile viewports.

## 10. Technology Stack
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Backend:** Node.js, Express.js (`^5.3.0`)
- **Database:** Supabase PostgreSQL (`@supabase/supabase-js ^2.120.0`)
- **Environment & Tooling:** `dotenv`, `cors`, Visual Studio Code

## 11. System Architecture
```mermaid
flowchart LR
    P["Public Website (/public/*.html)"] -->|/api/public/*| EX["Express.js Server + Middlewares"]
    TL["Team Leader Portal (/team-login.html, /team-dashboard.html)"] -->|/api/team/*| EX
    AD["Admin System (/admin-login.html, /admin/*.html)"] -->|/api/auth/*, /api/admin/*| EX
    RF["Referee Score Page (/referee-score.html)"] -->|/api/referee/*| EX
    EX -->|Service Role Client| DB[("Supabase PostgreSQL (7 Tables + RLS)")]
```

## 12. Complete Website Workflow and Flowcharts
See the full phase-by-phase workflow, Mermaid flowchart, and sequence diagram in [WORKFLOW.md](file:///c:/Users/user/SPORTS-TOURNAMENT/docs/WORKFLOW.md).

```mermaid
flowchart TD
    S1["1. Admin Creates & Publishes Tournament"] --> S2["2. Captain Registers Team + Players (REG-100x)"]
    S2 --> S3["3. Admin Approves Registration"]
    S3 --> S4["4. Admin Assigns Referee & Schedules Match"]
    S4 --> S5["5. Referee Submits Final Score via Single-Use Link"]
    S5 --> S6["6. Winner/Draw & Standings Automatically Updated"]
```

## 13. Database Design and ER Diagram
Seven core relational tables in [schema.sql](file:///c:/Users/user/SPORTS-TOURNAMENT/database/schema.sql):
1. `admins` (`id` PK, `username` UNIQUE, `password_hash`, `created_at`)
2. `tournaments` (`id` PK, `name`, `sport`, `description`, `start_date`, `end_date`, `location`, `registration_deadline`, `max_teams`, `min_players`, `max_players`, `format`, `win_points`, `draw_points`, `loss_points`, `status`, `is_published`, `created_at`)
3. `teams` (`id` PK, `name`, `captain_name`, `captain_phone`, `captain_email`, `created_at`)
4. `players` (`id` PK, `team_id` FK → `teams.id`, `name`, `player_identifier`, `jersey_number`, `player_role`, `created_at`)
5. `registrations` (`id` PK, `reference_number` UNIQUE, `tournament_id` FK → `tournaments.id`, `team_id` FK → `teams.id`, `registration_date`, `status`, `rejection_reason`, `UNIQUE(tournament_id, team_id)`)
6. `referees` (`id` PK, `name`, `phone`, `email`, `expertise`, `availability`, `created_at`)
7. `matches` (`id` PK, `tournament_id` FK → `tournaments.id`, `team_a_id` FK → `teams.id`, `team_b_id` FK → `teams.id`, `referee_id` FK → `referees.id`, `match_date`, `match_time`, `venue`, `status`, `team_a_score`, `team_b_score`, `result`, `access_token_hash`, `token_expires_at`, `token_used_at`, `result_submitted_at`, `result_updated_at`)

```mermaid
erDiagram
    TOURNAMENTS ||--o{ REGISTRATIONS : receives
    TEAMS ||--o{ REGISTRATIONS : submits
    TEAMS ||--o{ PLAYERS : contains
    TOURNAMENTS ||--o{ MATCHES : schedules
    TEAMS ||--o{ MATCHES : "plays as Team A/B"
    REFEREES ||--o{ MATCHES : officiates
```

## 14. Module Description
- **Public Module** ([publicController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/publicController.js), [publicRoutes.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/routes/publicRoutes.js)): Home overview, published tournament directory, sanitized tournament details, and team registration with reference generation.
- **Team Leader Module** ([teamLeaderController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/teamLeaderController.js), [teamAuthMiddleware.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/middleware/teamAuthMiddleware.js)): Separate captain login (`captain_email` + `reference_number`), team portal data, and team-scoped player roster CRUD.
- **Admin Authentication** ([authController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/authController.js), [authMiddleware.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/middleware/authMiddleware.js)): Salted `scrypt` password verification and HMAC-signed session cookie protection.
- **Tournament & Dashboard** ([tournamentController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/tournamentController.js)): Live 7-metric dashboard summary and tournament lifecycle CRUD + publish/status toggles.
- **Registrations & Rosters** ([registrationController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/registrationController.js), [teamController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/teamController.js), [playerController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/playerController.js)): Approval/rejection queue and approved team roster maintenance.
- **Referees, Matches & Scores** ([refereeController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/refereeController.js), [fixtureController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/fixtureController.js), [scoreController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/scoreController.js)): Conflict-checked match scheduling, single-use hashed token links, referee score entry, and admin score correction.
- **Rankings Engine** ([standings.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/utils/standings.js), [rankingController.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/controllers/rankingController.js)): Dynamic league standings calculation from `Approved` teams and `Completed` matches.

## 15. User Interface Screenshots
Capture screenshots from the running application at `http://localhost:3000` for final printed submission:
1. Public Home Page (`/index.html`)
2. Public Tournament Listing & Details with Standings (`/tournaments.html`, `/tournament-details.html`)
3. Team Registration Confirmation (`/register-team.html`)
4. Team Leader Login & Team Portal (`/team-login.html`, `/team-dashboard.html`)
5. Admin Login & Admin Dashboard (`/admin-login.html`, `/admin/dashboard.html`)
6. Registration Approval & Fixture Scheduling with Referee Link (`/admin/registrations.html`, `/admin/matches.html`)
7. Referee Single-Use Score Submission (`/referee-score.html?token=...`)

## 16. Testing and Results
Full test documentation is maintained in [TEST_REPORT.md](file:///c:/Users/user/SPORTS-TOURNAMENT/docs/TEST_REPORT.md) and automated in [runTests.js](file:///c:/Users/user/SPORTS-TOURNAMENT/tests/runTests.js).
Verified results from `npm test` and syntax checks:
- **Syntax Verification**: `node --check` passed on all **58** `.js` files.
- **Unit Tests**: **4/4 PASS** (password hashing/verification, single-use referee token hashing, HMAC session token signing/tamper rejection, win/draw result formatting).
- **HTTP Route & Auth Guard Tests**: **24/24 PASS** (public HTML/CSS/JS `200`, unauthenticated `/admin/dashboard.html` `302` redirect, `/team-dashboard.html` `302` redirect, `/api/admin/tournaments` `401`, `/api/team/portal` `401`, missing referee token `400`).
- **Live Supabase E2E Workflow**: **PASS** (verified Admin login, tournament creation, public team registration, duplicate rejection, Team Leader login + portal verification, approval, referee creation, match scheduling, referee score submission, token reuse rejection, and live standings calculation).

## 17. Limitations
- Focuses on manually scheduled league-style tournaments rather than automated knockout/elimination bracket generators.
- Does not send automated email or SMS notifications (registration reference numbers are shown immediately on confirmation and referee links are copied by the admin).

## 18. Future Enhancements
- Automated round-robin and knockout bracket generation.
- Email/SMS notifications for registration approvals and referee match links.
- Player-level match statistics (goals, assists, cards, overs, runs).
- Exportable PDF fixtures and points-table reports.

## 19. Conclusion
Sportify provides a complete, secure, and practical Sports Tournament Management System built with standard web technologies and Supabase PostgreSQL. Its clear separation of Public Website, Team Leader Portal, Admin System, and Single-Use Referee Score Submission enforces strong access boundaries while streamlining every phase of tournament execution.

## 20. References
1. Node.js Documentation — https://nodejs.org/en/docs
2. Express.js Guide — https://expressjs.com/
3. Supabase & PostgreSQL Documentation — https://supabase.com/docs
4. MDN Web Docs (HTML5, CSS3, Fetch API) — https://developer.mozilla.org/
