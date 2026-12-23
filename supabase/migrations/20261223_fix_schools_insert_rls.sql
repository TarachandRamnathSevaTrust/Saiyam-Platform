-- ==============================================================================
-- SAIYAM PLATFORM: FIX SCHOOLS INSERT / WRITE RLS & ADD REGISTER RPC
-- 1. Fixes RLS policies on public.schools for FIELD_TRAINER / HEAD_TRAINER / ORG_COORDINATOR.
-- 2. Adds public.create_school_for_trainer(...) SECURITY DEFINER RPC so school
--    registration works reliably without RLS / RETURNING conflicts.
-- ==============================================================================

SET search_path = public, auth;

-- 1. Ensure all profiles have is_active = TRUE unless explicitly disabled
UPDATE public.profiles
SET is_active = TRUE
WHERE is_active IS NULL;

-- 2. Harden current_user_role()
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
DECLARE
    v_role TEXT;
BEGIN
    SELECT UPPER(TRIM(COALESCE(role, ''))) INTO v_role
    FROM public.profiles
    WHERE (
        id = auth.uid()
        OR auth_user_id = auth.uid()
        OR LOWER(TRIM(COALESCE(email, ''))) = LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')))
    )
      AND COALESCE(is_active, TRUE) = TRUE
    ORDER BY (id = auth.uid() OR auth_user_id = auth.uid()) DESC
    LIMIT 1;

    IF NULLIF(v_role, '') IS NOT NULL THEN
        RETURN v_role;
    END IF;

    RETURN NULLIF(UPPER(TRIM(COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', ''))), '');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 3. SECURITY DEFINER helper for school INSERT check
CREATE OR REPLACE FUNCTION public.can_insert_school(
    p_assigned_trainer_id UUID,
    p_org_code TEXT,
    p_org_id UUID
)
RETURNS BOOLEAN AS $$
DECLARE
    v_role TEXT;
    v_profile_id UUID;
    v_profile_org_id UUID;
    v_profile_org_code TEXT;
BEGIN
    IF public.is_trust_admin() THEN
        RETURN TRUE;
    END IF;

    SELECT
        UPPER(TRIM(COALESCE(role, ''))),
        id,
        organization_id,
        UPPER(TRIM(COALESCE(organization_code, '')))
    INTO v_role, v_profile_id, v_profile_org_id, v_profile_org_code
    FROM public.profiles
    WHERE (
        id = auth.uid()
        OR auth_user_id = auth.uid()
        OR LOWER(TRIM(COALESCE(email, ''))) = LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')))
    )
      AND COALESCE(is_active, TRUE) = TRUE
    ORDER BY (id = auth.uid() OR auth_user_id = auth.uid()) DESC
    LIMIT 1;

    IF v_role NOT IN ('FIELD_TRAINER', 'HEAD_TRAINER', 'ORG_COORDINATOR') THEN
        RETURN FALSE;
    END IF;

    RETURN (
        p_assigned_trainer_id = auth.uid()
        OR (v_profile_id IS NOT NULL AND p_assigned_trainer_id = v_profile_id)
        OR (v_profile_org_code <> '' AND UPPER(TRIM(COALESCE(p_org_code, ''))) = v_profile_org_code)
        OR (v_profile_org_id IS NOT NULL AND p_org_id = v_profile_org_id)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 4. Drop all existing policies on public.schools
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'schools'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.schools', pol.policyname);
    END LOOP;
END $$;

-- 5. Recreate clean SELECT, INSERT, UPDATE, DELETE policies on public.schools
CREATE POLICY "Schools select policy" ON public.schools
    FOR SELECT TO authenticated
    USING (public.can_access_school(id));

CREATE POLICY "Schools insert policy" ON public.schools
    FOR INSERT TO authenticated
    WITH CHECK (public.can_insert_school(assigned_trainer_id, organization_code, organization_id));

CREATE POLICY "Schools update policy" ON public.schools
    FOR UPDATE TO authenticated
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
            AND public.can_access_school(id)
        )
    );

CREATE POLICY "Schools delete policy" ON public.schools
    FOR DELETE TO authenticated
    USING (public.is_trust_admin());

-- 6. Atomic SECURITY DEFINER RPC for registering a school (handles role & org resolution safely)
CREATE OR REPLACE FUNCTION public.create_school_for_trainer(
    p_name TEXT,
    p_village TEXT,
    p_taluka TEXT,
    p_district TEXT,
    p_pin_code TEXT,
    p_program_start_date DATE,
    p_representative_name TEXT,
    p_representative_contact TEXT DEFAULT NULL,
    p_financial_year TEXT DEFAULT '2026-27',
    p_organization_id UUID DEFAULT NULL,
    p_organization_code TEXT DEFAULT 'TRST_DIRECT',
    p_assigned_trainer_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT;
    v_profile_id UUID;
    v_profile_org_id UUID;
    v_profile_org_code TEXT;
    v_org_id UUID;
    v_org_code TEXT;
    v_trainer_id UUID;
    v_school RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Session expired. Please sign out and sign in again.';
    END IF;

    SELECT
        UPPER(TRIM(COALESCE(role, ''))),
        id,
        organization_id,
        UPPER(TRIM(COALESCE(organization_code, '')))
    INTO v_role, v_profile_id, v_profile_org_id, v_profile_org_code
    FROM public.profiles
    WHERE (
        id = v_uid
        OR auth_user_id = v_uid
        OR LOWER(TRIM(COALESCE(email, ''))) = LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')))
    )
      AND COALESCE(is_active, TRUE) = TRUE
    ORDER BY (id = v_uid OR auth_user_id = v_uid) DESC
    LIMIT 1;

    IF v_role IS NULL OR v_role NOT IN ('TRUST_ADMIN', 'FIELD_TRAINER', 'HEAD_TRAINER', 'ORG_COORDINATOR') THEN
        RAISE EXCEPTION 'Unauthorized: your account does not have permission to register schools (role=%).', COALESCE(v_role, 'NONE');
    END IF;

    v_org_code := COALESCE(NULLIF(UPPER(TRIM(COALESCE(p_organization_code, ''))), ''), NULLIF(v_profile_org_code, ''), 'TRST_DIRECT');
    v_org_id := COALESCE(p_organization_id, v_profile_org_id);
    IF v_org_id IS NULL THEN
        SELECT id INTO v_org_id FROM public.organizations WHERE UPPER(TRIM(code)) = v_org_code LIMIT 1;
    END IF;

    v_trainer_id := COALESCE(p_assigned_trainer_id, v_profile_id, v_uid);

    INSERT INTO public.schools (
        financial_year,
        organization_id,
        organization_code,
        name,
        village,
        taluka,
        district,
        pin_code,
        program_start_date,
        representative_name,
        representative_contact,
        assigned_trainer_id,
        created_by
    )
    VALUES (
        COALESCE(NULLIF(TRIM(p_financial_year), ''), '2026-27'),
        v_org_id,
        v_org_code,
        TRIM(p_name),
        TRIM(p_village),
        TRIM(p_taluka),
        TRIM(p_district),
        COALESCE(NULLIF(TRIM(p_pin_code), ''), '411001'),
        p_program_start_date,
        TRIM(p_representative_name),
        NULLIF(TRIM(COALESCE(p_representative_contact, '')), ''),
        v_trainer_id,
        COALESCE(v_profile_id, v_uid)
    )
    RETURNING * INTO v_school;

    RETURN to_jsonb(v_school);
END;
$$;

REVOKE ALL ON FUNCTION public.create_school_for_trainer(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_school_for_trainer(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, UUID, TEXT, UUID) TO authenticated;
