# Sportify — Sports Tournament Management System

A full-stack web application built with **HTML5, CSS3, JavaScript, Node.js, Express.js, and Supabase PostgreSQL**.

## Architecture: Three Connected Access Methods

1. **Public Website (No Login Required)**
   - [Home Page](public/index.html): Featured published tournaments, upcoming matches, latest completed results.
   - [Tournament Listing](public/tournaments.html): Searchable/filterable directory of published tournaments.
   - [Tournament Details](public/tournament-details.html): Overview, approved teams & rosters (private contacts hidden), fixtures, match results, dynamically computed standings, and registration CTA.
   - [Team Registration Form](public/register-team.html): Accountless registration for team captains with dynamic player rows and unique reference numbers (`REG-100x`).

2. **Admin System (Single Admin Login + Server-Side Session Cookie)**
   - [Admin Login](public/admin-login.html): Authenticates against `admins` table (`scrypt` salted hash + HMAC-signed `HttpOnly` cookie).
   - Sidebar-navigated Admin Modules under `public/admin/`:
     - `dashboard.html` — Live counts + recent registrations, upcoming matches, and results.
     - `tournaments.html` — Create, edit, publish/unpublish, open/close registration, delete.
     - `registrations.html` — Review details, approve, or reject team registrations.
     - `teams.html` — Manage approved teams and player rosters.
     - `referees.html` — Add, edit, and manage referees.
     - `matches.html` — Manually schedule fixtures with conflict checks & generate single-use referee links.
     - `athletes.html` — Cross-tournament athlete availability, conflict scan, and configurable recovery interval.
     - `recovery.html` — Incident-based recovery planning, preview, approval, and audit history.
     - `scores.html` — Review and correct match scores with automatic standings recalculation.
     - `rankings.html` — Live standings calculated from completed matches.

3. **Referee Score Submission (No Account, Single-Use Token Link)**
   - [Referee Score Entry](public/referee-score.html): Validates SHA-256 hashed single-use token, displays match summary, records Team A & Team B final scores, computes winner/draw, marks match `Completed`, invalidates token, and recalculates standings.

---

## Setup & Installation (Supabase PostgreSQL)

1. **Run the SQL Schema in Supabase**
   Open your **Supabase Dashboard -> SQL Editor**, paste the contents of `database/schema.sql`, and click **Run**.
   Then apply scripts in `database/migrations/` in filename order for both new and existing databases. Migration `001` adds shared athlete identities and recovery records; migration `002` adds full-schedule validation inside the recovery transaction.

2. **Configure `.env`**
   Keep your existing `SUPABASE_URL` and `SUPABASE_KEY`, and add your server-only `SUPABASE_SERVICE_ROLE_KEY` (found under **Supabase Dashboard -> Project Settings -> API -> service_role**) plus session defaults:
   ```env
   PORT=3000
   SUPABASE_URL=https://your-project-id.supabase.co
   SUPABASE_KEY=your-publishable-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-secret-key
   SESSION_SECRET=replace-with-a-random-secret
   ADMIN_DEFAULT_USERNAME=admin
   ADMIN_DEFAULT_PASSWORD=Admin@1234
   ```

3. **Seed Default Admin & College Football Tournament Sample Data**
   ```bash
   npm run seed-db
   ```
   *(Or `npm run init-db` for the default admin account only.)*

4. **Start the Server & Run Tests**
   ```bash
   npm test
   npm start
   ```
   `npm test` includes offline hypothetical-dataset tests and does not contact Supabase. The live Supabase E2E workflow is opt-in via `node tests/runTests.js --live-supabase-e2e` and should only be used against an explicitly approved test database.
   Open `http://localhost:3000`.
