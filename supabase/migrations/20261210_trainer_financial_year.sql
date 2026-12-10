-- ==============================================================================
-- ASSIGNED FINANCIAL YEAR FOR FIELD TRAINERS
-- Allows Trust Admin to lock a Field Trainer account to a specific
-- Financial Year (e.g. '2026-27') so they cannot accidentally log data in other years.
-- ==============================================================================

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(15) DEFAULT NULL;

NOTIFY pgrst, 'reload schema';
