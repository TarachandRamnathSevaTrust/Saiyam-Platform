-- ==============================================================================
-- SAIYAM PLATFORM: ADMIN CREATE FIELD TRAINER RPC (NO EMAIL / NO RATE LIMIT)
-- Allows TRUST_ADMIN to create a pre-confirmed Field Trainer in auth.users
-- and public.profiles directly without triggering Supabase signup emails.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.admin_create_trainer_user(
    p_email TEXT,
    p_password TEXT,
    p_full_name TEXT,
    p_phone TEXT DEFAULT NULL,
    p_organization_id UUID DEFAULT NULL,
    p_organization_code TEXT DEFAULT NULL,
    p_financial_year TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_email TEXT := lower(trim(p_email));
    v_full_name TEXT := trim(p_full_name);
    v_user_id UUID;
    v_instance_id UUID;
    v_existing_role TEXT;
BEGIN
    IF NOT public.is_trust_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only TRUST_ADMIN can create Field Trainers.';
    END IF;

    IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Invalid email address: %', p_email;
    END IF;

    IF p_password IS NULL OR length(trim(p_password)) < 6 THEN
        RAISE EXCEPTION 'Password must be at least 6 characters.';
    END IF;

    IF v_full_name = '' THEN
        RAISE EXCEPTION 'Full name is required.';
    END IF;

    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;
    IF v_user_id IS NOT NULL THEN
        SELECT role INTO v_existing_role FROM public.profiles WHERE id = v_user_id;
        IF v_existing_role IS NOT NULL THEN
            RAISE EXCEPTION 'User % already exists with role %.', v_email, v_existing_role;
        END IF;
    ELSE
        SELECT id INTO v_instance_id FROM auth.instances LIMIT 1;
        v_user_id := gen_random_uuid();

        INSERT INTO auth.users (
            instance_id,
            id,
            aud,
            role,
            email,
            encrypted_password,
            email_confirmed_at,
            raw_app_meta_data,
            raw_user_meta_data,
            created_at,
            updated_at,
            confirmation_token,
            recovery_token,
            email_change_token_new,
            email_change
        )
        VALUES (
            COALESCE(v_instance_id, '00000000-0000-0000-0000-000000000000'::uuid),
            v_user_id,
            'authenticated',
            'authenticated',
            v_email,
            crypt(trim(p_password), gen_salt('bf')),
            NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            jsonb_build_object(
                'full_name', v_full_name,
                'role', 'FIELD_TRAINER',
                'organization_id', p_organization_id
            ),
            NOW(),
            NOW(),
            '',
            '',
            '',
            ''
        );

        INSERT INTO auth.identities (
            id,
            user_id,
            identity_data,
            provider,
            provider_id,
            last_sign_in_at,
            created_at,
            updated_at
        )
        VALUES (
            gen_random_uuid(),
            v_user_id,
            jsonb_build_object('sub', v_user_id::text, 'email', v_email),
            'email',
            v_user_id::text,
            NOW(),
            NOW(),
            NOW()
        )
        ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO public.profiles (
        id,
        auth_user_id,
        email,
        full_name,
        role,
        phone,
        organization_id,
        organization_code,
        financial_year,
        is_active,
        created_at,
        updated_at
    )
    VALUES (
        v_user_id,
        v_user_id,
        v_email,
        v_full_name,
        'FIELD_TRAINER',
        NULLIF(trim(COALESCE(p_phone, '')), ''),
        p_organization_id,
        NULLIF(upper(trim(COALESCE(p_organization_code, ''))), ''),
        NULLIF(trim(COALESCE(p_financial_year, '')), ''),
        TRUE,
        NOW(),
        NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
        auth_user_id = EXCLUDED.auth_user_id,
        email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        role = 'FIELD_TRAINER',
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        organization_id = COALESCE(EXCLUDED.organization_id, public.profiles.organization_id),
        organization_code = COALESCE(EXCLUDED.organization_code, public.profiles.organization_code),
        financial_year = COALESCE(EXCLUDED.financial_year, public.profiles.financial_year),
        is_active = TRUE,
        updated_at = NOW();

    RETURN jsonb_build_object(
        'id', v_user_id,
        'auth_user_id', v_user_id,
        'email', v_email,
        'full_name', v_full_name,
        'role', 'FIELD_TRAINER',
        'phone', NULLIF(trim(COALESCE(p_phone, '')), ''),
        'organization_id', p_organization_id,
        'organization_code', NULLIF(upper(trim(COALESCE(p_organization_code, ''))), ''),
        'financial_year', NULLIF(trim(COALESCE(p_financial_year, '')), ''),
        'is_active', TRUE
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_trainer_user(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_trainer_user(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated;
