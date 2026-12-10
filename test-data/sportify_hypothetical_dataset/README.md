# Sportify Hypothetical Test Dataset

All records in this package are fictional and intended only for local development/testing.
Do NOT import these rows directly into the live Supabase database.

## Files
- tournaments.csv: four tournaments (Cricket, Football, Basketball, Volleyball)
- teams.csv: eight teams, two per tournament
- athletes.csv: 32 fictional athlete identity records
- player_rosters.csv: team-to-athlete roster associations; several athletes intentionally appear on multiple teams/tournaments
- registrations.csv: eight approved team registrations
- referees.csv: six fictional referees
- venues.csv: six fictional venues
- matches.csv: 16 fixtures, including intentional clashes, close fixtures for recovery testing, one completed and one cancelled match
- incident_scenarios.csv: four sample disruption scenarios

## Intentional test cases
- ATH009 appears in cricket TEAM01 and football TEAM03; their matches include overlapping times.
- ATH010 appears in cricket TEAM01 and basketball TEAM05; matches overlap across sports.
- ATH011 appears in cricket TEAM01 and volleyball TEAM07; matches overlap across tournaments.
- ATH025 and ATH001 share a name? No: ATH025 is a separate fictional athlete named Aarav Nair, demonstrating that names alone are not unique.
- ATH026 and ATH002 are separate fictional athletes named Ishaan Rao.
- M001 and M002 overlap for the same two teams (fixture-level test data; use to test validation and conflict reporting).
- M014 is Completed and M015 is Cancelled; recovery plans must not move them.
- Use configurable recovery intervals (for example 12, 24, or 48 hours) to test insufficient-rest warnings.

## Important integration notes
The CSV column names are a neutral, hypothetical data model, NOT a claim about your current Sportify schema.
Before importing or writing migrations, inspect the actual project schema and map these fields to existing tables.
Use this dataset in a separate test database or local test fixtures. Never seed production/live data without explicit review.

## Local in-app demonstration

Start the Sportify server with `npm start`, sign in to the local admin portal, and open:

- `http://localhost:3000/admin/athletes.html` → select **Load hypothetical dataset demo** to see cross-tournament athlete clashes and the identity directory.
- `http://localhost:3000/admin/recovery.html` → select **Load hypothetical dataset demo**, choose an incident (INC01–INC04), then simulate and preview the suggested recovery plan.

The preview tools use fictional CSV incident definitions with the DEMO-tagged rows stored in Supabase. Demo recovery previews are read-only and cannot be applied. Public pages must keep DEMO tournaments unpublished.
