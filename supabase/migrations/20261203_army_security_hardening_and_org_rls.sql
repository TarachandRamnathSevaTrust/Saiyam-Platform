-- ==============================================================================
-- SAIYAM PLATFORM: SECURITY HARDENING & ORG COORDINATOR RLS FIX
-- 1. Fixes privilege escalation in is_trust_admin() (drops user_metadata check)
-- 2. Restores strict WITH CHECK on profiles self-updates (prevents role elevation)
-- 3. Resolves Org Coordinator scope via profiles AND organizations (case-insensitive)
-- 4. Backfills missing organization_id on schools & updates all child table RLS
-- 5. Secures storage bucket policies to authenticated users only
-- ==============================================================================

SET search_path = public, auth;

-- 1. BACKFILL MISSING organization_id ON SCHOOLS FROM organization_code
UPDATE public.schools s
SET organization_id = o.id
FROM public.organizations o
WHERE s.organization_id IS NULL
  AND s.organization_code IS NOT NULL
  AND UPPER(TRIM(s.organization_code)) = UPPER(TRIM(o.code));

-- Also ensure profiles linked via organizations.coordinator_user_id/email have org fields synced
UPDATE public.profiles p
SET organization_id = COALESCE(p.organization_id, o.id),
    organization_code = COALESCE(NULLIF(TRIM(p.organization_code), ''), o.code),
    role = COALESCE(p.role, 'ORG_COORDINATOR')
FROM public.organizations o
WHERE (
    o.coordinator_user_id = p.id::text
    OR o.coordinator_user_id = p.auth_user_id::text
    OR (o.coordinator_email IS NOT NULL AND LOWER(TRIM(o.coordinator_email)) = LOWER(TRIM(p.email)))
)
AND (p.organization_id IS NULL OR NULLIF(TRIM(p.organization_code), '') IS NULL);

-- 2. ENSURE ALL TABLES HAVE RLS ENABLED & REMOVE INSECURE "Allow all" POLICIES
DROP POLICY IF EXISTS "Allow all for organizations" ON public.organizations;
DROP POLICY IF EXISTS "Allow all for schools" ON public.schools;
DROP POLICY IF EXISTS "Allow all for students" ON public.students;
DROP POLICY IF EXISTS "Allow all for assessments" ON public.assessments;
DROP POLICY IF EXISTS "Allow all for assessment_responses" ON public.assessment_responses;
DROP POLICY IF EXISTS "Allow all for session_logs" ON public.session_logs;
DROP POLICY IF EXISTS "Allow all for session_media" ON public.session_media;
DROP POLICY IF EXISTS "Allow all for school_documents" ON public.school_documents;
DROP POLICY IF EXISTS "Allow all for profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow all for questions" ON public.questions;
DROP POLICY IF EXISTS "Allow all for curriculum_sessions" ON public.curriculum_sessions;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_sessions ENABLE ROW LEVEL SECURITY;

ALTER VIEW IF EXISTS public.school_impact_summary_view SET (security_invoker = true);

-- 3. HARDENED SECURITY DEFINER HELPER FUNCTIONS (NEVER TRUST user_metadata)
CREATE OR REPLACE FUNCTION public.is_trust_admin()
RETURNS BOOLEAN AS $$
BEGIN
    -- Only check server-controlled app_metadata or verified profiles row
    IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'TRUST_ADMIN' THEN
        RETURN TRUE;
    END IF;

    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE (id = auth.uid() OR auth_user_id = auth.uid())
          AND is_active = TRUE
          AND UPPER(TRIM(COALESCE(role, ''))) = 'TRUST_ADMIN'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
BEGIN
    RETURN (
        SELECT UPPER(TRIM(COALESCE(role, '')))
        FROM public.profiles
        WHERE (id = auth.uid() OR auth_user_id = auth.uid())
          AND is_active = TRUE
        LIMIT 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID AS $$
DECLARE
    v_org_id UUID;
BEGIN
    SELECT organization_id INTO v_org_id
    FROM public.profiles
    WHERE (id = auth.uid() OR auth_user_id = auth.uid())
    LIMIT 1;

    IF v_org_id IS NOT NULL THEN
        RETURN v_org_id;
    END IF;

    -- Fallback: resolve from organizations table if coordinator_user_id / email matches
    SELECT o.id INTO v_org_id
    FROM public.organizations o
    WHERE o.coordinator_user_id = auth.uid()::text
       OR LOWER(TRIM(COALESCE(o.coordinator_email, ''))) = LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')))
    LIMIT 1;

    RETURN v_org_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_user_org_code()
RETURNS TEXT AS $$
DECLARE
    v_org_code TEXT;
BEGIN
    SELECT UPPER(TRIM(COALESCE(organization_code, ''))) INTO v_org_code
    FROM public.profiles
    WHERE (id = auth.uid() OR auth_user_id = auth.uid())
    LIMIT 1;

    IF NULLIF(v_org_code, '') IS NOT NULL THEN
        RETURN v_org_code;
    END IF;

    -- Fallback: resolve via current_user_org_id()
    SELECT UPPER(TRIM(o.code)) INTO v_org_code
    FROM public.organizations o
    WHERE o.id = public.current_user_org_id()
    LIMIT 1;

    RETURN NULLIF(v_org_code, '');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_access_school(p_school_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF public.is_trust_admin() THEN
        RETURN TRUE;
    END IF;

    RETURN EXISTS (
        SELECT 1 FROM public.schools s
        WHERE s.id = p_school_id
          AND (
              s.assigned_trainer_id = auth.uid()
              OR s.assigned_trainer_id IN (
                  SELECT p.id FROM public.profiles p WHERE p.auth_user_id = auth.uid()
              )
              OR (
                  public.current_user_org_code() IS NOT NULL
                  AND UPPER(TRIM(COALESCE(s.organization_code, ''))) = public.current_user_org_code()
              )
              OR (
                  public.current_user_org_id() IS NOT NULL
                  AND s.organization_id = public.current_user_org_id()
              )
          )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 4. PROFILES POLICIES (PREVENT SELF ROLE/ORG ESCALATION)
DROP POLICY IF EXISTS "Profiles self view" ON public.profiles;
DROP POLICY IF EXISTS "Profiles view policy" ON public.profiles;
CREATE POLICY "Profiles view policy" ON public.profiles
    FOR SELECT TO authenticated
    USING (
        public.is_trust_admin()
        OR auth.uid() = id
        OR auth.uid() = auth_user_id
        OR (
            public.current_user_org_code() IS NOT NULL
            AND UPPER(TRIM(COALESCE(organization_code, ''))) = public.current_user_org_code()
        )
        OR (
            public.current_user_org_id() IS NOT NULL
            AND organization_id = public.current_user_org_id()
        )
    );

DROP POLICY IF EXISTS "Profiles self update basic" ON public.profiles;
CREATE POLICY "Profiles self update basic" ON public.profiles
    FOR UPDATE TO authenticated
    USING (
        public.is_trust_admin()
        OR auth.uid() = id
        OR auth.uid() = auth_user_id
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            (auth.uid() = id OR auth.uid() = auth_user_id)
            AND role IS NOT DISTINCT FROM (
                SELECT p.role FROM public.profiles p
                WHERE (p.id = auth.uid() OR p.auth_user_id = auth.uid())
                LIMIT 1
            )
            AND organization_id IS NOT DISTINCT FROM (
                SELECT p.organization_id FROM public.profiles p
                WHERE (p.id = auth.uid() OR p.auth_user_id = auth.uid())
                LIMIT 1
            )
            AND organization_code IS NOT DISTINCT FROM (
                SELECT p.organization_code FROM public.profiles p
                WHERE (p.id = auth.uid() OR p.auth_user_id = auth.uid())
                LIMIT 1
            )
            AND is_active IS NOT DISTINCT FROM (
                SELECT p.is_active FROM public.profiles p
                WHERE (p.id = auth.uid() OR p.auth_user_id = auth.uid())
                LIMIT 1
            )
        )
    );

DROP POLICY IF EXISTS "Profiles admin manage" ON public.profiles;
CREATE POLICY "Profiles admin manage" ON public.profiles
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());

-- 5. ORGANIZATIONS POLICIES
DROP POLICY IF EXISTS "Organizations viewable by all authenticated" ON public.organizations;
CREATE POLICY "Organizations viewable by all authenticated" ON public.organizations
    FOR SELECT TO authenticated
    USING (
        public.is_trust_admin()
        OR id = public.current_user_org_id()
        OR UPPER(TRIM(code)) = public.current_user_org_code()
        OR coordinator_user_id = auth.uid()::text
        OR LOWER(TRIM(COALESCE(coordinator_email, ''))) = LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')))
    );

DROP POLICY IF EXISTS "Organizations managed by Trust Admin" ON public.organizations;
CREATE POLICY "Organizations managed by Trust Admin" ON public.organizations
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());

-- 6. SCHOOLS & CHILD PII TABLES (USING can_access_school)
DROP POLICY IF EXISTS "Schools access policy" ON public.schools;
CREATE POLICY "Schools access policy" ON public.schools
    FOR SELECT TO authenticated
    USING (public.can_access_school(id));

DROP POLICY IF EXISTS "Schools write policy" ON public.schools;
CREATE POLICY "Schools write policy" ON public.schools
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER', 'ORG_COORDINATOR')
            AND public.can_access_school(id)
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER', 'ORG_COORDINATOR')
            AND (
                assigned_trainer_id = auth.uid()
                OR assigned_trainer_id IN (SELECT p.id FROM public.profiles p WHERE p.auth_user_id = auth.uid())
                OR (public.current_user_org_code() IS NOT NULL AND UPPER(TRIM(COALESCE(organization_code, ''))) = public.current_user_org_code())
                OR (public.current_user_org_id() IS NOT NULL AND organization_id = public.current_user_org_id())
            )
        )
    );

-- STUDENTS
DROP POLICY IF EXISTS "Students access policy" ON public.students;
CREATE POLICY "Students access policy" ON public.students
    FOR SELECT TO authenticated
    USING (public.can_access_school(school_id));

DROP POLICY IF EXISTS "Students write policy" ON public.students;
CREATE POLICY "Students write policy" ON public.students
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    );

-- ASSESSMENTS
DROP POLICY IF EXISTS "Assessments access policy" ON public.assessments;
CREATE POLICY "Assessments access policy" ON public.assessments
    FOR SELECT TO authenticated
    USING (
        public.is_trust_admin()
        OR EXISTS (
            SELECT 1 FROM public.students st
            WHERE st.id = assessments.student_id
              AND public.can_access_school(st.school_id)
        )
    );

DROP POLICY IF EXISTS "Assessments write policy" ON public.assessments;
CREATE POLICY "Assessments write policy" ON public.assessments
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.students st
                WHERE st.id = assessments.student_id
                  AND public.can_access_school(st.school_id)
            )
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.students st
                WHERE st.id = assessments.student_id
                  AND public.can_access_school(st.school_id)
            )
        )
    );

-- ASSESSMENT RESPONSES
DROP POLICY IF EXISTS "Responses access policy" ON public.assessment_responses;
DROP POLICY IF EXISTS "Assessment responses access policy" ON public.assessment_responses;
CREATE POLICY "Assessment responses access policy" ON public.assessment_responses
    FOR SELECT TO authenticated
    USING (
        public.is_trust_admin()
        OR EXISTS (
            SELECT 1 FROM public.assessments a
            JOIN public.students st ON st.id = a.student_id
            WHERE a.id = assessment_responses.assessment_id
              AND public.can_access_school(st.school_id)
        )
    );

DROP POLICY IF EXISTS "Assessment responses write policy" ON public.assessment_responses;
CREATE POLICY "Assessment responses write policy" ON public.assessment_responses
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.assessments a
                JOIN public.students st ON st.id = a.student_id
                WHERE a.id = assessment_responses.assessment_id
                  AND public.can_access_school(st.school_id)
            )
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.assessments a
                JOIN public.students st ON st.id = a.student_id
                WHERE a.id = assessment_responses.assessment_id
                  AND public.can_access_school(st.school_id)
            )
        )
    );

-- SESSION LOGS
DROP POLICY IF EXISTS "Session logs access policy" ON public.session_logs;
CREATE POLICY "Session logs access policy" ON public.session_logs
    FOR SELECT TO authenticated
    USING (public.can_access_school(school_id));

DROP POLICY IF EXISTS "Session logs write policy" ON public.session_logs;
CREATE POLICY "Session logs write policy" ON public.session_logs
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    );

-- SESSION MEDIA (Now honors full org/school scope via can_access_school)
DROP POLICY IF EXISTS "Session media access policy" ON public.session_media;
CREATE POLICY "Session media access policy" ON public.session_media
    FOR SELECT TO authenticated
    USING (
        public.is_trust_admin()
        OR EXISTS (
            SELECT 1 FROM public.session_logs sl
            WHERE sl.id = session_media.session_log_id
              AND public.can_access_school(sl.school_id)
        )
    );

DROP POLICY IF EXISTS "Session media write policy" ON public.session_media;
CREATE POLICY "Session media write policy" ON public.session_media
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.session_logs sl
                WHERE sl.id = session_media.session_log_id
                  AND public.can_access_school(sl.school_id)
            )
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND EXISTS (
                SELECT 1 FROM public.session_logs sl
                WHERE sl.id = session_media.session_log_id
                  AND public.can_access_school(sl.school_id)
            )
        )
    );

-- SCHOOL DOCUMENTS (Now checks both organization_id and organization_code via can_access_school)
DROP POLICY IF EXISTS "School documents access policy" ON public.school_documents;
CREATE POLICY "School documents access policy" ON public.school_documents
    FOR SELECT TO authenticated
    USING (public.can_access_school(school_id));

DROP POLICY IF EXISTS "School documents write policy" ON public.school_documents;
CREATE POLICY "School documents write policy" ON public.school_documents
    FOR ALL TO authenticated
    USING (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    )
    WITH CHECK (
        public.is_trust_admin()
        OR (
            public.current_user_role() IN ('FIELD_TRAINER', 'HEAD_TRAINER')
            AND public.can_access_school(school_id)
        )
    );

-- 7. STORAGE BUCKET SECURITY (AUTHENTICATED USERS ONLY, PRIVATE BUCKET RECOMMENDED)
UPDATE storage.buckets
SET public = false,
    file_size_limit = 5242880, -- 5 MB
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
WHERE id = 'saiyam-media';

DROP POLICY IF EXISTS "Public Access for saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Upload Access for saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Update Access for saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated read saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated update saiyam-media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated delete saiyam-media" ON storage.objects;

CREATE POLICY "Authenticated read saiyam-media" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'saiyam-media');

CREATE POLICY "Authenticated upload saiyam-media" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'saiyam-media');

CREATE POLICY "Authenticated update saiyam-media" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'saiyam-media')
    WITH CHECK (bucket_id = 'saiyam-media');

CREATE POLICY "Authenticated delete saiyam-media" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'saiyam-media' AND public.is_trust_admin());

-- 8. MASTER CURRICULUM & QUESTIONS (READABLE BY ALL AUTHENTICATED USERS, TRUST_ADMIN MANAGED)
DROP POLICY IF EXISTS "Questions readable by authenticated" ON public.questions;
CREATE POLICY "Questions readable by authenticated" ON public.questions
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Questions managed by Trust Admin" ON public.questions;
CREATE POLICY "Questions managed by Trust Admin" ON public.questions
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());

DROP POLICY IF EXISTS "Curriculum modules readable" ON public.curriculum_modules;
CREATE POLICY "Curriculum modules readable" ON public.curriculum_modules
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Curriculum modules managed by Trust Admin" ON public.curriculum_modules;
CREATE POLICY "Curriculum modules managed by Trust Admin" ON public.curriculum_modules
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());

DROP POLICY IF EXISTS "Curriculum readable by authenticated" ON public.curriculum_sessions;
DROP POLICY IF EXISTS "Curriculum sessions readable" ON public.curriculum_sessions;
CREATE POLICY "Curriculum sessions readable" ON public.curriculum_sessions
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Curriculum sessions managed by Trust Admin" ON public.curriculum_sessions;
CREATE POLICY "Curriculum sessions managed by Trust Admin" ON public.curriculum_sessions
    FOR ALL TO authenticated
    USING (public.is_trust_admin())
    WITH CHECK (public.is_trust_admin());
