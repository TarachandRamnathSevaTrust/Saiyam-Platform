-- ==============================================================================
-- CLASS-WISE CURRICULUM SESSION LOGS
-- Allows each session (1..25) to be conducted and logged separately per
-- (school_id, financial_year, standard, division) instead of once per school.
-- ==============================================================================

ALTER TABLE public.session_logs
ADD COLUMN IF NOT EXISTS standard VARCHAR(10) NOT NULL DEFAULT '8',
ADD COLUMN IF NOT EXISTS division VARCHAR(10) NOT NULL DEFAULT 'A';

UPDATE public.session_logs
SET standard = COALESCE(NULLIF(TRIM(standard), ''), '8'),
    division = COALESCE(NULLIF(UPPER(TRIM(division)), ''), 'A');

ALTER TABLE public.session_logs
DROP CONSTRAINT IF EXISTS unique_school_session_fy;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'unique_school_class_session_fy'
    ) THEN
        ALTER TABLE public.session_logs
        ADD CONSTRAINT unique_school_class_session_fy
        UNIQUE (school_id, financial_year, standard, division, session_number);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_session_logs_school_class_fy
ON public.session_logs (school_id, financial_year, standard, division);

NOTIFY pgrst, 'reload schema';
