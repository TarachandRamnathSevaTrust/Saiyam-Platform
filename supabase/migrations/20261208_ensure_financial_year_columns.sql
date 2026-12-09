-- ==============================================================================
-- ENSURE FINANCIAL_YEAR COLUMN & INDEXES ACROSS ALL FIELD DATA TABLES
-- ==============================================================================

ALTER TABLE public.schools
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27';

ALTER TABLE public.students
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27';

ALTER TABLE public.assessments
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27';

UPDATE public.assessments a
SET financial_year = st.financial_year
FROM public.students st
WHERE a.student_id = st.id
  AND st.financial_year IS NOT NULL
  AND a.financial_year IS DISTINCT FROM st.financial_year;

ALTER TABLE public.session_logs
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27';

ALTER TABLE public.school_documents
ADD COLUMN IF NOT EXISTS financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27';

CREATE INDEX IF NOT EXISTS idx_schools_fy ON public.schools (financial_year);
CREATE INDEX IF NOT EXISTS idx_students_fy ON public.students (financial_year);
CREATE INDEX IF NOT EXISTS idx_assessments_fy ON public.assessments (financial_year);
CREATE INDEX IF NOT EXISTS idx_session_logs_fy ON public.session_logs (financial_year);
CREATE INDEX IF NOT EXISTS idx_school_documents_fy ON public.school_documents (financial_year);

NOTIFY pgrst, 'reload schema';
