# Sportify — Complete System Workflow & Demonstration Guide

## 1. Four Connected Access Channels

All four access channels share one central **Supabase PostgreSQL** database (`admins`, `tournaments`, `teams`, `players`, `registrations`, `referees`, `matches`) served by the Express.js application at `http://localhost:3000`:

1. **Public Website (No Login Required)**
   - `/` ([index.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/index.html)) — Home page with featured published tournaments, upcoming fixtures, and latest results.
   - `/tournaments.html` ([tournaments.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/tournaments.html)) — Searchable directory of published (`is_published = true`) tournaments.
   - `/tournament-details.html?id=<id>` ([tournament-details.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/tournament-details.html)) — Overview, approved teams & rosters (private contacts hidden), fixtures, completed results, dynamically computed standings, and registration status button.
   - `/register-team.html` ([register-team.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/register-team.html)) — Accountless team registration form generating a unique `REG-100x` reference number.

2. **Team Leader Portal (Captain Email + Reference Number Login)**
   - `/team-login.html` ([team-login.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/team-login.html)) — Separate login page for team captains/leaders using `captain_email` + `reference_number` (`REG-100x`), issuing an isolated `HttpOnly` signed cookie (`sportify_team_session`).
   - `/team-dashboard.html` ([team-dashboard.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/team-dashboard.html)) — Protected portal showing approval status (`Pending` / `Approved` / `Rejected`), squad roster CRUD (within tournament `min_players`–`max_players`), team fixtures/results, and live standings.

3. **Admin Portal (Single Admin Login + Server-Side Session Cookie)**
   - `/admin-login.html` ([admin-login.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/admin-login.html)) — Dedicated administrator login authenticating against `admins.password_hash` (`scrypt`) and setting an `HttpOnly` signed cookie (`sportify_admin_session`).
   - `/admin/*.html` — 8 sidebar-navigated management modules protected server-side by [server.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/server.js) and [authMiddleware.js](file:///c:/Users/user/SPORTS-TOURNAMENT/backend/middleware/authMiddleware.js).

4. **Referee Score Submission (No Account, Single-Use Token Link)**
   - `/referee-score.html?token=<rawToken>` ([referee-score.html](file:///c:/Users/user/SPORTS-TOURNAMENT/public/referee-score.html)) — Minimal match-specific form validated against `matches.access_token_hash` (SHA-256), accepting final Team A and Team B scores once and invalidating the token immediately upon submission.

---

## 2. End-to-End Tournament Workflow Flowchart

```mermaid
flowchart TD
    A["Phase 1: Admin logs in (/admin-login.html)"] --> B["Admin creates tournament & toggles Publish"]
    B --> C["Tournament appears on Public Website (/tournaments.html)"]
    C --> D["Phase 2: Captain submits Team Registration (/register-team.html)"]
    D --> E["System validates deadline, duplicate team, min/max players"]
    E --> F["Creates team + players + Pending registration (REG-100x)"]
    F --> G["Captain can sign in to Team Leader Portal (/team-login.html)"]
    F --> H["Phase 3: Admin reviews registration (/admin/registrations.html)"]
    H -->|Reject| I["Status = Rejected (Excluded from fixtures & standings)"]
    H -->|Approve| J["Status = Approved (Visible on Public Details & eligible for matches)"]
    J --> K["Phase 4: Admin adds Referee & schedules Match (/admin/matches.html)"]
    K --> L["System checks tournament date bounds & team/referee schedule conflicts"]
    L --> M["Generates single-use SHA-256 hashed Referee Score Link"]
    M --> N["Phase 5: Referee opens link & submits Team A / Team B scores"]
    N --> O["Match marked Completed, winner/draw calculated, token invalidated"]
    O --> P["Phase 6: Standings recalculated dynamically for Public, Team & Admin views"]
```

---

## 3. Sequence Diagram (Registration → Approval → Match → Score → Rankings)

```mermaid
sequenceDiagram
    actor Admin
    actor Captain as Team Leader / Captain
    actor Referee
    participant API as Express API (/api/*)
    participant DB as Supabase PostgreSQL

    Admin->>API: POST /api/auth/login
    API-->>Admin: Set sportify_admin_session cookie
    Admin->>API: POST /api/admin/tournaments (is_published: true)
    API->>DB: Insert into public.tournaments

    Captain->>API: POST /api/public/registrations
    API->>DB: Insert team, players, registration (Pending, REG-100x)
    API-->>Captain: Reference REG-100x

    Captain->>API: POST /api/team/login (captain_email + REG-100x)
    API-->>Captain: Set sportify_team_session cookie

    Admin->>API: PATCH /api/admin/registrations/:id/approve
    API->>DB: Update status = Approved

    Admin->>API: POST /api/admin/matches (Team A, Team B, Referee, Date, Time)
    API->>DB: Insert Scheduled match + access_token_hash
    API-->>Admin: Return /referee-score.html?token=...

    Referee->>API: POST /api/referee/submit (token, scoreA, scoreB)
    API->>DB: Update scores, result, status=Completed, token_used_at=NOW()
    API-->>Referee: Final score submitted successfully

    Captain->>API: GET /api/team/portal
    API->>DB: Calculate live standings from Completed matches
    API-->>Captain: Updated fixtures & rankings
```

---

## 4. Phase-by-Phase Operational & API Workflow

| Phase | Actor | UI Page | Backend Endpoint | Database State Change |
|---|---|---|---|---|
| **1. Setup & Publish** | Admin | `/admin/tournaments.html` | `POST /api/admin/tournaments`, `PATCH /api/admin/tournaments/:id/publish` | `tournaments` row created with `is_published = true`, `status = 'Registration Open'` |
| **2. Team Registration** | Captain | `/register-team.html` | `POST /api/public/registrations` | Inserts `teams`, `players`, `registrations` (`status = 'Pending'`, `reference_number = 'REG-100x'`) |
| **3. Team Leader Check-in** | Team Leader | `/team-login.html` → `/team-dashboard.html` | `POST /api/team/login`, `GET /api/team/portal`, `/api/team/players` | Reads team status, edits own team roster within `[min_players, max_players]` |
| **4. Approval & Roster** | Admin | `/admin/registrations.html`, `/admin/teams.html` | `PATCH /api/admin/registrations/:id/approve` or `/reject` | `registrations.status` becomes `'Approved'` or `'Rejected'` |
| **5. Referee & Fixture** | Admin | `/admin/referees.html`, `/admin/matches.html` | `POST /api/admin/referees`, `POST /api/admin/matches` | Creates `referees` row; creates `matches` row with `status = 'Scheduled'` + `access_token_hash` |
| **6. Score Submission** | Referee | `/referee-score.html?token=...` | `GET /api/referee/match`, `POST /api/referee/submit` | Sets `team_a_score`, `team_b_score`, `result`, `status = 'Completed'`, `token_used_at` |
| **7. Corrections & Rankings** | Admin / Public | `/admin/scores.html`, `/admin/rankings.html`, `/tournament-details.html` | `PUT /api/admin/scores/:matchId`, `GET /api/public/tournaments/:id` | Updates score & `result_updated_at`; recalculates standings dynamically |

---

## 5. Live Demonstration Sequence (College Football Tournament)

1. Start server (`npm start`) and open `http://localhost:3000`.
2. **Public Home & Listing**: Show `College Football Tournament` (`Eagles`, `Tigers`, `Lions`, `Panthers`) on `/index.html` and `/tournaments.html`.
3. **Tournament Details**: Open `/tournament-details.html?id=...` to show overview, approved teams (without private contacts), and initial 0-point standings.
4. **Public Team Registration**: Register a new team on `/register-team.html` to obtain `REG-100x`, then sign into `/team-login.html` with that captain email and `REG-100x` to show the **Team Leader Portal**.
5. **Admin Portal**: Log in at `/admin-login.html`, review `/admin/dashboard.html`, approve/reject pending registrations on `/admin/registrations.html`, and inspect referees on `/admin/referees.html`.
6. **Schedule Fixtures & Copy Referee Link**: On `/admin/matches.html`, schedule:
   - `Match 01`: `Eagles` vs `Tigers`
   - `Match 02`: `Lions` vs `Panthers`
   - `Match 03`: `Eagles` vs `Lions`
   - `Match 04`: `Tigers` vs `Panthers`
   Click **Copy Link** on `Match 01`.
7. **Referee Score Entry**: Open the copied `/referee-score.html?token=...` link, submit `Eagles: 2`, `Tigers: 1`, and verify:
   - The match turns `Completed` with result `Eagles won`.
   - Re-opening the same referee link is rejected (`409` already used).
   - Standings on `/tournament-details.html`, `/team-dashboard.html`, and `/admin/rankings.html` immediately show `Eagles` with `Played: 1, Won: 1, Lost: 0, Points: 3` and `Tigers` with `Played: 1, Won: 0, Lost: 1, Points: 0`.
