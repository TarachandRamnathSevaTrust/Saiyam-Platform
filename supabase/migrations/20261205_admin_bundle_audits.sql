-- ==============================================================================
-- ADMIN BUNDLE AUDIT & PAYMENT VERIFICATION DESK
-- Tracks physical paper bundle checks per (school, financial_year, standard, division):
-- School/FT/Class verification, Parent Meeting status, Spot-checked students, and
-- "Data Checked for Payment" sign-off.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.bundle_audits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    financial_year VARCHAR(10) NOT NULL DEFAULT '2026-27',
    standard VARCHAR(10) NOT NULL DEFAULT 'ALL',
    division VARCHAR(10) NOT NULL DEFAULT 'ALL',
    parent_meeting_done BOOLEAN NOT NULL DEFAULT FALSE,
    spot_checked_student_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'NEEDS_CORRECTION', 'VERIFIED_FOR_PAYMENT')),
    remarks TEXT DEFAULT '',
    checked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    checked_by_name TEXT,
    checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_bundle_audit_scope UNIQUE (school_id, financial_year, standard, division)
);

ALTER TABLE public.bundle_audits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Bundle audits readable by scoped authenticated" ON public.bundle_audits;
CREATE POLICY "Bundle audits readable by scoped authenticated" ON public.bundle_audits
    FOR SELECT TO authenticated
    USING (public.can_access_school(school_id));

DROP POLICY IF EXISTS "Bundle audits managed by Trust Admin" ON public.bundle_audits;
CREATE POLICY "Bundle audits managed by Trust Admin" ON public.bundle_audits
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());

CREATE INDEX IF NOT EXISTS idx_bundle_audits_school_fy ON public.bundle_audits(school_id, financial_year);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bundle_audits TO authenticated;
GRANT ALL ON public.bundle_audits TO service_role;

NOTIFY pgrst, 'reload schema';
