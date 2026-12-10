-- Optional SQL seed reference for College Football Tournament
-- Recommended: run `npm run seed-db` after adding SUPABASE_SERVICE_ROLE_KEY to .env.

INSERT INTO public.tournaments (
    name, sport, description, start_date, end_date, location, registration_deadline,
    max_teams, min_players, max_players, format, win_points, draw_points, loss_points, status, is_published
) VALUES (
    'College Football Tournament',
    'Football',
    'Annual inter-departmental league-style college football championship held at the College Ground.',
    CURRENT_DATE + INTERVAL '3 days',
    CURRENT_DATE + INTERVAL '17 days',
    'College Ground',
    CURRENT_DATE + INTERVAL '2 days',
    8, 3, 15, 'League', 3, 1, 0, 'Registration Open', TRUE
);
