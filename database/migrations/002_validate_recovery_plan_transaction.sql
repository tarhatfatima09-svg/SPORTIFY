-- Migration 002: validate the complete recovered schedule inside the same
-- PostgreSQL transaction that updates fixtures and records the audit row.
-- Existing tables and fixture data are preserved.

CREATE OR REPLACE FUNCTION public.apply_recovery_plan_tx(
    p_updates JSONB,
    p_audit JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_match_id BIGINT;
    v_existing RECORD;
    v_new_status TEXT;
    v_audit_id BIGINT;
    v_updated_count INTEGER := 0;
    v_recovery_minutes INTEGER := 120;
BEGIN
    IF p_updates IS NULL OR jsonb_typeof(p_updates) <> 'array' OR jsonb_array_length(p_updates) = 0 THEN
        RAISE EXCEPTION 'Recovery plan must contain at least one fixture update.';
    END IF;

    -- Serialize recovery applications. The row locks also prevent a target
    -- fixture from changing between the stale-plan check and the writes.
    PERFORM pg_advisory_xact_lock(913701);

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_updates)
    LOOP
        v_match_id := (v_item->>'match_id')::BIGINT;
        SELECT id, status, team_a_id, team_b_id INTO v_existing
        FROM public.matches WHERE id = v_match_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Match % does not exist.', v_match_id; END IF;
        IF v_existing.status IN ('Completed', 'Cancelled') THEN
            RAISE EXCEPTION 'Cannot modify % match % during schedule recovery.', v_existing.status, v_match_id;
        END IF;
        v_new_status := COALESCE(NULLIF(v_item->>'status', ''), v_existing.status);
        IF v_new_status NOT IN ('Scheduled', 'Postponed', 'Cancelled') THEN
            RAISE EXCEPTION 'Invalid target match status: %', v_new_status;
        END IF;
        UPDATE public.matches
        SET match_date = COALESCE((v_item->>'match_date')::DATE, match_date),
            match_time = COALESCE((v_item->>'match_time')::TIME, match_time),
            venue = COALESCE(NULLIF(v_item->>'venue', ''), venue),
            referee_id = COALESCE((v_item->>'referee_id')::BIGINT, referee_id),
            status = v_new_status
        WHERE id = v_match_id;
        v_updated_count := v_updated_count + 1;
    END LOOP;

    SELECT COALESCE(NULLIF(value, '')::INTEGER, 120) INTO v_recovery_minutes
    FROM public.app_settings WHERE key = 'min_recovery_minutes';
    v_recovery_minutes := COALESCE(v_recovery_minutes, 120);

    IF EXISTS (
        SELECT 1 FROM public.matches m JOIN public.tournaments t ON t.id = m.tournament_id
        WHERE m.status = 'Scheduled' AND (m.match_date < t.start_date OR m.match_date > t.end_date)
    ) THEN RAISE EXCEPTION 'A scheduled fixture falls outside its tournament dates.'; END IF;

    IF EXISTS (
        SELECT 1 FROM public.matches m JOIN public.referees r ON r.id = m.referee_id
        WHERE m.status = 'Scheduled' AND r.availability <> 'Available'
    ) THEN RAISE EXCEPTION 'A scheduled fixture uses an unavailable referee.'; END IF;

    IF EXISTS (
        SELECT 1 FROM public.matches m
        JOIN public.players pa ON pa.team_id = m.team_a_id AND pa.athlete_id IS NOT NULL
        JOIN public.players pb ON pb.team_id = m.team_b_id AND pb.athlete_id = pa.athlete_id
        WHERE m.status = 'Scheduled'
    ) THEN RAISE EXCEPTION 'An athlete is rostered on both sides of a scheduled match.'; END IF;

    IF EXISTS (
        SELECT 1 FROM public.matches a JOIN public.matches b ON a.id < b.id
        WHERE a.status = 'Scheduled' AND b.status = 'Scheduled'
          AND abs(extract(epoch FROM ((a.match_date + a.match_time) - (b.match_date + b.match_time)))) < 7200
          AND (
            a.team_a_id IN (b.team_a_id, b.team_b_id) OR a.team_b_id IN (b.team_a_id, b.team_b_id)
            OR a.referee_id = b.referee_id
            OR lower(trim(a.venue)) = lower(trim(b.venue))
          )
    ) THEN RAISE EXCEPTION 'The proposed schedule has a team, referee, or venue recovery conflict.'; END IF;

    IF EXISTS (
        SELECT 1
        FROM public.matches a
        JOIN public.matches b ON a.id < b.id
        JOIN public.players pa ON pa.team_id IN (a.team_a_id, a.team_b_id) AND pa.athlete_id IS NOT NULL
        JOIN public.players pb ON pb.team_id IN (b.team_a_id, b.team_b_id) AND pb.athlete_id = pa.athlete_id
        WHERE a.status = 'Scheduled' AND b.status = 'Scheduled'
          AND abs(extract(epoch FROM ((a.match_date + a.match_time) - (b.match_date + b.match_time))))
              < (90 + v_recovery_minutes) * 60
    ) THEN RAISE EXCEPTION 'The proposed schedule has an athlete overlap or insufficient recovery period.'; END IF;

    INSERT INTO public.schedule_recovery_audits (
        admin_id, admin_username, incident_type, incident_summary, incident_payload,
        selected_plan_label, plan_summary, changed_fixtures
    ) VALUES (
        NULLIF(p_audit->>'admin_id', '')::BIGINT,
        COALESCE(p_audit->>'admin_username', 'admin'),
        p_audit->>'incident_type',
        p_audit->>'incident_summary',
        COALESCE(p_audit->'incident_payload', '{}'::JSONB),
        p_audit->>'selected_plan_label',
        COALESCE(p_audit->'plan_summary', '{}'::JSONB),
        COALESCE(p_audit->'changed_fixtures', '[]'::JSONB)
    ) RETURNING id INTO v_audit_id;

    RETURN jsonb_build_object('updated_matches', v_updated_count, 'audit_id', v_audit_id);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_recovery_plan_tx(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_recovery_plan_tx(JSONB, JSONB) TO service_role;
