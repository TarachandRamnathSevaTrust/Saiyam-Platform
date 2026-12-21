-- ==============================================================================
-- ATOMIC CASCADE DELETE FOR ORGANIZATION & ALL ASSOCIATED FIELD DATA
-- Allows TRUST_ADMIN to permanently delete a partner organization along with
-- its Field Trainers, Coordinators, Schools, Students, Assessments, Sessions,
-- Media, Documents, Bundle Audits, and Auth accounts.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.admin_delete_organization_and_data(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_org_code TEXT;
    v_user_ids UUID[];
BEGIN
    IF NOT public.is_trust_admin() THEN
        RAISE EXCEPTION 'Unauthorized: only Trust Admin can delete organizations and associated data.';
    END IF;

    SELECT code INTO v_org_code
    FROM public.organizations
    WHERE id = p_org_id;

    IF v_org_code IS NULL THEN
        RAISE EXCEPTION 'Organization not found.';
    END IF;

    IF UPPER(TRIM(v_org_code)) = 'TRST_DIRECT' THEN
        RAISE EXCEPTION 'Cannot delete the primary in-house TRUST organization (TRST_DIRECT).';
    END IF;

    -- 1. Collect all non-admin user/profile IDs tied to this organization
    SELECT ARRAY_AGG(DISTINCT u_id) INTO v_user_ids
    FROM (
        SELECT id AS u_id FROM public.profiles
        WHERE role IS DISTINCT FROM 'TRUST_ADMIN'
          AND (
            organization_id = p_org_id
            OR UPPER(TRIM(COALESCE(organization_code, ''))) = UPPER(TRIM(v_org_code))
          )
        UNION
        SELECT auth_user_id AS u_id FROM public.profiles
        WHERE auth_user_id IS NOT NULL
          AND role IS DISTINCT FROM 'TRUST_ADMIN'
          AND (
            organization_id = p_org_id
            OR UPPER(TRIM(COALESCE(organization_code, ''))) = UPPER(TRIM(v_org_code))
          )
    ) sub
    WHERE u_id IS NOT NULL;

    -- 2. Delete all schools belonging to this organization (cascades students, assessments, session_logs, media, documents, bundle_audits)
    DELETE FROM public.schools
    WHERE organization_id = p_org_id
       OR UPPER(TRIM(COALESCE(organization_code, ''))) = UPPER(TRIM(v_org_code))
       OR (v_user_ids IS NOT NULL AND assigned_trainer_id = ANY(v_user_ids));

    -- 3. Clear residual audit/creator references for deleted users
    IF v_user_ids IS NOT NULL AND array_length(v_user_ids, 1) > 0 THEN
        UPDATE public.schools SET created_by = NULL WHERE created_by = ANY(v_user_ids);
        UPDATE public.students SET created_by = NULL WHERE created_by = ANY(v_user_ids);
        UPDATE public.assessments SET recorded_by = NULL WHERE recorded_by = ANY(v_user_ids);
        UPDATE public.session_logs SET conducted_by = NULL WHERE conducted_by = ANY(v_user_ids);
        UPDATE public.school_documents SET uploaded_by = NULL WHERE uploaded_by = ANY(v_user_ids);
    END IF;

    UPDATE public.organizations
    SET coordinator_user_id = NULL
    WHERE id = p_org_id;

    -- 4. Delete non-admin profiles & auth.users belonging to this org
    IF v_user_ids IS NOT NULL AND array_length(v_user_ids, 1) > 0 THEN
        DELETE FROM public.profiles
        WHERE role IS DISTINCT FROM 'TRUST_ADMIN'
          AND (id = ANY(v_user_ids) OR auth_user_id = ANY(v_user_ids));

        DELETE FROM auth.users
        WHERE id = ANY(v_user_ids);
    END IF;

    -- 5. Delete the organization itself
    DELETE FROM public.organizations WHERE id = p_org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_organization_and_data(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization_and_data(UUID) TO authenticated;
