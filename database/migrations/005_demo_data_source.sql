-- Migration 005: identify LIVE and DEMO rows and make dataset imports repeatable.
-- Existing rows receive the LIVE marker; business columns and relationships are unchanged.

BEGIN;

DO $migration$
DECLARE
    v_table TEXT;
    v_constraint TEXT;
    v_index TEXT;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'tournaments',
        'teams',
        'athletes',
        'players',
        'registrations',
        'referees',
        'matches'
    ]
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I
             ADD COLUMN IF NOT EXISTS data_source TEXT NOT NULL DEFAULT ''LIVE''',
            v_table
        );

        EXECUTE format(
            'ALTER TABLE public.%I
             ALTER COLUMN data_source SET DEFAULT ''LIVE''',
            v_table
        );

        -- Fill only NULL markers in case a prior attempt added the column
        -- before stopping. Existing business fields are not updated.
        EXECUTE format(
            'UPDATE public.%I SET data_source = ''LIVE'' WHERE data_source IS NULL',
            v_table
        );

        EXECUTE format(
            'ALTER TABLE public.%I ALTER COLUMN data_source SET NOT NULL',
            v_table
        );

        EXECUTE format(
            'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS source_record_id TEXT',
            v_table
        );

        v_constraint := v_table || '_data_source_check';
        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conrelid = format('public.%I', v_table)::regclass
              AND conname = v_constraint
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I
                 ADD CONSTRAINT %I
                 CHECK (data_source IN (''LIVE'', ''DEMO''))',
                v_table,
                v_constraint
            );
        END IF;

        v_index := 'ux_' || v_table || '_data_source_source_record_id';
        EXECUTE format(
            'CREATE UNIQUE INDEX IF NOT EXISTS %I
             ON public.%I (data_source, source_record_id)',
            v_index,
            v_table
        );
    END LOOP;
END;
$migration$;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.tournaments'::regclass
          AND conname = 'tournaments_demo_unpublished_check'
    ) THEN
        ALTER TABLE public.tournaments
            ADD CONSTRAINT tournaments_demo_unpublished_check
            CHECK (data_source <> 'DEMO' OR is_published IS FALSE);
    END IF;
END;
$migration$;

NOTIFY pgrst, 'reload schema';

COMMIT;
