import { supabase, isSupabaseConfigured, createIsolatedAuthClient } from './supabase';
import { getCurrentFinancialYear } from './formatters';
import { isValidUuid, normalizeOrgCode, isSafeMediaUrl } from './security';
import {
  School,
  Student,
  Question,
  PaperType,
  SessionLog,
  Organization,
  UserProfile,
  CurriculumModule,
  CurriculumSession,
  SchoolDocument,
  BundleAuditRecord,
} from '@saiyam/shared';

/**
 * Saiyam Data Service Layer:
 * Automatically uses Supabase PostgreSQL when credentials (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
 * are configured. Gracefully handles errors and offline fallbacks.
 */

let bundleAuditsTableMissing = false;

export const apiService = {
  // Paginated fetch helper to avoid Supabase's default 1000-row ceiling
  async fetchAllPaginated<T = any>(
    queryBuilder: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
  ): Promise<T[]> {
    const pageSize = 1000;
    const allRows: T[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await queryBuilder(from, from + pageSize - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    return allRows;
  },

  // Keyset (cursor) pagination by primary key `id` to avoid slow OFFSET scans + RLS timeouts
  async fetchAllKeyset<T extends { id: string }>(
    queryBuilder: (lastId: string | null, limit: number) => PromiseLike<{ data: T[] | null; error: any }>,
    pageSize = 500
  ): Promise<T[]> {
    const allRows: T[] = [];
    let lastId: string | null = null;

    while (true) {
      const { data, error } = await queryBuilder(lastId, pageSize);
      if (error) throw error;
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      lastId = data[data.length - 1].id;
    }

    return allRows;
  },

  // Safely resolve authenticated profile without unescaped string interpolation in .or()
  async fetchProfileForAuthUser(authUserId: string, email: string): Promise<any | null> {
    if (!supabase) return null;

    if (isValidUuid(authUserId)) {
      const { data: byId } = await supabase
        .from('profiles')
        .select('*')
        .or(`id.eq.${authUserId},auth_user_id.eq.${authUserId}`)
        .maybeSingle();
      if (byId) return byId;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail) {
      const { data: byEmail } = await supabase
        .from('profiles')
        .select('*')
        .eq('email', cleanEmail)
        .maybeSingle();
      if (byEmail) return byEmail;
    }

    return null;
  },

  // Check if live Supabase backend is configured
  isConnected(): boolean {
    return isSupabaseConfigured && Boolean(supabase);
  },

  // ============================================================================
  // SUPABASE AUTH (ईमेल व पासवर्ड थेट लॉगिन)
  // ============================================================================
  async getCurrentSessionUser(): Promise<UserProfile | null> {
    if (!supabase) return null;
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      if (error || !session?.user) return null;

      const cleanEmail = (session.user.email || '').trim().toLowerCase();
      const profileRow = await this.fetchProfileForAuthUser(session.user.id, cleanEmail);

      if (profileRow) {
        return {
          id: profileRow.id,
          authUserId: profileRow.auth_user_id || profileRow.id,
          fullName: profileRow.full_name || profileRow.email,
          email: profileRow.email,
          role: (profileRow.role as any) || undefined,
          phone: profileRow.phone || undefined,
          organizationId: profileRow.organization_id || undefined,
          organizationCode: profileRow.organization_code ? normalizeOrgCode(profileRow.organization_code) : undefined,
          financialYear: profileRow.financial_year || undefined,
          isActive: profileRow.is_active ?? true,
          createdAt: profileRow.created_at,
        };
      }

      return {
        id: session.user.id,
        authUserId: session.user.id,
        fullName:
          session.user.user_metadata?.full_name ||
          session.user.email?.split('@')[0] ||
          'User',
        email: session.user.email || '',
        // Never blindly trust self-editable user_metadata role if profile isn't loaded
        role: undefined,
        isActive: true,
        createdAt: session.user.created_at,
      };
    } catch {
      return null;
    }
  },

  async signIn(
    email: string,
    password: string
  ): Promise<{ user: UserProfile | null; error: string | null }> {
    if (!supabase) return { user: null, error: 'Supabase client not initialized' };
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim(),
      });

      if (error) {
        return { user: null, error: error.message };
      }

      if (!data.user) {
        return { user: null, error: 'User not returned from Supabase Auth.' };
      }

      // Fetch matching profile from public.profiles
      const cleanEmail = (data.user.email || email).trim().toLowerCase();
      const profileRow = await this.fetchProfileForAuthUser(data.user.id, cleanEmail);

      if (profileRow) {
        return {
          user: {
            id: profileRow.id,
            authUserId: profileRow.auth_user_id || profileRow.id,
            fullName: profileRow.full_name || profileRow.email,
            email: profileRow.email,
            role: (profileRow.role as any) || undefined,
            phone: profileRow.phone || undefined,
            organizationId: profileRow.organization_id || undefined,
            organizationCode: profileRow.organization_code ? normalizeOrgCode(profileRow.organization_code) : undefined,
            financialYear: profileRow.financial_year || undefined,
            isActive: profileRow.is_active ?? true,
            createdAt: profileRow.created_at,
          },
          error: null,
        };
      }

      // Fallback if profile row is slightly delayed (never trust user_metadata role)
      return {
        user: {
          id: data.user.id,
          authUserId: data.user.id,
          fullName: data.user.user_metadata?.full_name || data.user.email?.split('@')[0] || 'User',
          email: data.user.email || email,
          role: undefined,
          isActive: true,
          createdAt: data.user.created_at,
        },
        error: null,
      };
    } catch (err: any) {
      return { user: null, error: err.message || 'Authentication error' };
    }
  },

  async createTrainerUser(data: {
    fullName: string;
    email: string;
    password?: string;
    phone?: string;
    organizationId?: string;
    organizationCode?: string;
    financialYear?: string;
  }): Promise<{ user: UserProfile | null; error: string | null }> {
    if (!supabase) return { user: null, error: 'Supabase client not initialized' };
    try {
      const cleanEmail = data.email.trim().toLowerCase();
      const cleanPassword = data.password?.trim() || '';

      if (!cleanPassword || cleanPassword.length < 6) {
        return {
          user: null,
          error: 'Password must be at least 6 characters long for Supabase Auth.',
        };
      }

      // 0. Try atomic TRUST_ADMIN RPC first (creates pre-confirmed user with zero emails/rate limits)
      const { data: rpcUser, error: rpcError } = await supabase.rpc('admin_create_trainer_user', {
        p_email: cleanEmail,
        p_password: cleanPassword,
        p_full_name: data.fullName.trim(),
        p_phone: data.phone?.trim() || null,
        p_organization_id: isValidUuid(data.organizationId) ? data.organizationId : null,
        p_organization_code: normalizeOrgCode(data.organizationCode) || null,
        p_financial_year: data.financialYear || getCurrentFinancialYear(),
      });

      if (!rpcError && rpcUser) {
        const u = rpcUser as Record<string, unknown>;
        return {
          user: {
            id: String(u.id),
            authUserId: String(u.auth_user_id || u.id),
            fullName: String(u.full_name || data.fullName.trim()),
            email: String(u.email || cleanEmail),
            role: 'FIELD_TRAINER',
            phone: u.phone ? String(u.phone) : data.phone?.trim() || undefined,
            organizationId: u.organization_id ? String(u.organization_id) : data.organizationId,
            organizationCode: u.organization_code
              ? normalizeOrgCode(String(u.organization_code))
              : normalizeOrgCode(data.organizationCode) || undefined,
            financialYear: u.financial_year
              ? String(u.financial_year)
              : data.financialYear || getCurrentFinancialYear(),
            isActive: true,
            createdAt: new Date().toISOString().split('T')[0],
          },
          error: null,
        };
      }

      if (rpcError) {
        const msg = rpcError.message || '';
        const isMissingRpc =
          rpcError.code === 'PGRST202' ||
          msg.toLowerCase().includes('could not find the function') ||
          msg.toLowerCase().includes('does not exist');
        if (!isMissingRpc) {
          return { user: null, error: msg };
        }
      }

      // Use isolated auth client without session persistence so the active
      // admin session in localStorage is not hijacked or replaced.
      const authClient = createIsolatedAuthClient() || supabase;

      // 1. Directly create/register user in Supabase Auth (auth.users) with the entered password
      let authUserId: string | null = null;
      let alreadyRegistered = false;

      const { data: authData, error: authError } = await authClient.auth.signUp({
        email: cleanEmail,
        password: cleanPassword,
        options: {
          data: {
            full_name: data.fullName.trim(),
            role: 'FIELD_TRAINER',
            organization_id: data.organizationId || null,
          },
        },
      });

      if (authError) {
        if (authError.message.toLowerCase().includes('already registered')) {
          alreadyRegistered = true;
        } else {
          // Return the real Supabase Auth error (e.g., rate limit, weak password, invalid email)
          return { user: null, error: `Supabase Auth error: ${authError.message}` };
        }
      }

      if (authData?.user?.id) {
        authUserId = authData.user.id;
      }

      // If user was already registered in auth, look up their ID from profiles
      if (!authUserId) {
        const { data: existingProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (existingProfile) {
          const existingRole = existingProfile.role as string | null;
          const existingOrg = existingProfile.organization_code as string | null;

          // Never hijack or overwrite users who already hold a role or belong to another org
          if (existingRole) {
            return {
              user: null,
              error: `User ${cleanEmail} is already assigned role "${existingRole}"${existingOrg ? ` in organization "${existingOrg}"` : ''}. Please use a separate email for a new trainer.`,
            };
          }
          if (existingOrg && data.organizationCode && existingOrg !== data.organizationCode) {
            return {
              user: null,
              error: `User ${cleanEmail} already belongs to organization "${existingOrg}" and cannot be assigned to "${data.organizationCode}".`,
            };
          }
          authUserId = existingProfile.id;
        } else {
          return {
            user: null,
            error: 'User already exists in Supabase Auth, but matching profile was not found. Please use a different email or manage via Supabase dashboard.',
          };
        }
      }

      // 2. Ensure public.profiles has organization, phone, and metadata linked to that real Supabase Auth user ID
      const { data: profileRow, error: profileError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: authUserId,
            auth_user_id: authUserId,
            email: cleanEmail,
            full_name: data.fullName.trim(),
            phone: data.phone?.trim() || null,
            organization_id: data.organizationId || null,
            organization_code: data.organizationCode || null,
            financial_year: data.financialYear || null,
            role: 'FIELD_TRAINER',
            is_active: true,
          },
          { onConflict: 'id' }
        )
        .select()
        .single();

      if (profileError) {
        console.warn('Profile upsert note:', profileError);
      }

      const finalUser: UserProfile = {
        id: profileRow?.id || authUserId,
        authUserId: profileRow?.auth_user_id || authUserId,
        fullName: data.fullName.trim(),
        email: cleanEmail,
        phone: data.phone?.trim(),
        organizationId: data.organizationId,
        organizationCode: data.organizationCode,
        financialYear: profileRow?.financial_year || data.financialYear,
        role: 'FIELD_TRAINER',
        isActive: true,
        createdAt: profileRow?.created_at || new Date().toISOString(),
      };

      const needsEmailConfirm = Boolean(
        authData?.user && !authData.session && !authData.user.email_confirmed_at
      );

      return {
        user: finalUser,
        error: alreadyRegistered
          ? 'User already exists in Supabase Auth. Profile linked to organization.'
          : needsEmailConfirm
          ? 'Trainer account created, but Supabase Auth requires email confirmation before password login. Disable "Confirm email" in Supabase Auth → Providers → Email (or confirm the user in Supabase Users).'
          : null,
      };
    } catch (err: any) {
      console.warn('createTrainerUser error:', err);
      return { user: null, error: err.message || 'Failed to create trainer user in Supabase Auth' };
    }
  },

  async signOut(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut();
    }
  },

  // ============================================================================
  // PROFILES / BACKEND USERS (प्रशासक, समन्वयक, प्रशिक्षक प्रोफाइल)
  // ============================================================================
  async getProfiles(): Promise<UserProfile[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        authUserId: row.auth_user_id || row.id,
        fullName: row.full_name || row.email,
        email: row.email,
        role: (row.role as any) || undefined,
        phone: row.phone || undefined,
        organizationId: row.organization_id || undefined,
        organizationCode: row.organization_code || undefined,
        financialYear: row.financial_year || undefined,
        isActive: row.is_active ?? true,
        createdAt: row.created_at || new Date().toISOString().split('T')[0],
      }));
    } catch (err) {
      console.warn('Supabase fetch profiles error:', err);
      return null;
    }
  },

  async updateProfile(id: string, updates: Partial<UserProfile>): Promise<boolean> {
    if (!supabase) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.fullName !== undefined) payload.full_name = updates.fullName;
      if (updates.role !== undefined) payload.role = updates.role;
      if (updates.phone !== undefined) payload.phone = updates.phone;
      if (updates.organizationCode !== undefined) payload.organization_code = updates.organizationCode;
      if (updates.organizationId !== undefined) payload.organization_id = updates.organizationId;
      if (updates.financialYear !== undefined) payload.financial_year = updates.financialYear || null;
      if (updates.isActive !== undefined) payload.is_active = updates.isActive;

      if (!isValidUuid(id)) return false;

      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .or(`id.eq.${id},auth_user_id.eq.${id}`);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase update profile error:', err);
      return false;
    }
  },

  async deleteTrainerAndAllData(
    trainerId: string,
    authUserId?: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: true };
    try {
      const candidateIds = Array.from(
        new Set([trainerId, authUserId].filter((v): v is string => Boolean(v && isValidUuid(v))))
      );
      if (candidateIds.length === 0) return { ok: true };

      // 1. Prefer atomic SECURITY DEFINER RPC (cleans schools -> cascades, profiles, and auth.users)
      const { error: rpcError } = await supabase.rpc('admin_delete_trainer_and_data', {
        p_trainer_id: candidateIds[0],
      });
      if (!rpcError) {
        return { ok: true };
      }

      // 2. Fallback when RPC migration has not been applied yet:
      //    Delete assigned schools (cascades students, assessments, session_logs, media, documents, bundle_audits)
      const idFilter = candidateIds.map((id) => `assigned_trainer_id.eq.${id}`).join(',');
      const orphanFilter = candidateIds
        .map((id) => `and(assigned_trainer_id.is.null,created_by.eq.${id})`)
        .join(',');

      const { error: schoolsErr } = await supabase
        .from('schools')
        .delete()
        .or(`${idFilter},${orphanFilter}`);
      if (schoolsErr) throw schoolsErr;

      // Clear residual audit/creator references so profile delete cannot fail on FK constraints
      await Promise.all([
        supabase.from('schools').update({ created_by: null }).in('created_by', candidateIds),
        supabase.from('students').update({ created_by: null }).in('created_by', candidateIds),
        supabase.from('assessments').update({ recorded_by: null }).in('recorded_by', candidateIds),
        supabase.from('session_logs').update({ conducted_by: null }).in('conducted_by', candidateIds),
        supabase.from('school_documents').update({ uploaded_by: null }).in('uploaded_by', candidateIds),
        supabase
          .from('organizations')
          .update({ coordinator_user_id: null })
          .in('coordinator_user_id', candidateIds),
      ]);

      const profileFilter = candidateIds
        .flatMap((id) => [`id.eq.${id}`, `auth_user_id.eq.${id}`])
        .join(',');
      const { error: profileErr } = await supabase.from('profiles').delete().or(profileFilter);
      if (profileErr) throw profileErr;

      return { ok: true };
    } catch (err: any) {
      console.warn('Supabase deleteTrainerAndAllData error:', err);
      return {
        ok: false,
        error: err?.message || 'Failed to delete trainer and associated data from Supabase.',
      };
    }
  },

  // ============================================================================
  // ORGANIZATIONS (संस्था व्यवस्थापन)
  // ============================================================================
  async getOrganizations(): Promise<Organization[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('organizations')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        code: row.code,
        nameMr: row.name_mr || row.name_en,
        nameEn: row.name_en || row.name_mr,
        orgType: row.org_type || 'PARTNER_NGO',
        description: row.description || '',
        contactPerson: row.contact_person || '',
        contactPhone: row.contact_phone || '',
        contactEmail: row.contact_email || '',
        coordinatorUserId: row.coordinator_user_id || undefined,
        coordinatorUserName: row.coordinator_name || undefined,
        coordinatorEmail: row.coordinator_email || undefined,
        isActive: row.is_active ?? true,
        createdAt: row.created_at || new Date().toISOString().split('T')[0],
      }));
    } catch (err) {
      console.warn('Supabase fetch organizations error:', err);
      return null;
    }
  },

  async createOrganization(
    org: Omit<Organization, 'id' | 'createdAt' | 'isActive'>
  ): Promise<Organization | null> {
    if (!supabase) return null;
    try {
      // 1. Try inserting with coordinator columns
      const fullPayload: Record<string, any> = {
        code: org.code,
        name_mr: org.nameMr,
        name_en: org.nameEn || org.nameMr,
        org_type: org.orgType || 'PARTNER_NGO',
        description: org.description || '',
        contact_person: org.contactPerson || '',
        contact_phone: org.contactPhone || '',
        contact_email: org.contactEmail || '',
        is_active: true,
      };

      if (org.coordinatorUserId) fullPayload.coordinator_user_id = org.coordinatorUserId;
      if (org.coordinatorUserName) fullPayload.coordinator_name = org.coordinatorUserName;
      if (org.coordinatorEmail) fullPayload.coordinator_email = org.coordinatorEmail;

      let { data, error } = await supabase
        .from('organizations')
        .insert(fullPayload)
        .select()
        .single();

      // Fallback: If coordinator columns don't exist yet in Supabase table before SQL patch is run
      if (error && error.message?.includes('column')) {
        const standardPayload = {
          code: org.code,
          name_mr: org.nameMr,
          name_en: org.nameEn || org.nameMr,
          org_type: org.orgType || 'PARTNER_NGO',
          description: org.description || '',
          contact_person: org.contactPerson || '',
          contact_phone: org.contactPhone || '',
          contact_email: org.contactEmail || '',
          is_active: true,
        };
        const retryResult = await supabase
          .from('organizations')
          .insert(standardPayload)
          .select()
          .single();
        data = retryResult.data;
        error = retryResult.error;
      }

      if (error) throw error;
      if (!data) return null;

      return {
        id: data.id,
        code: data.code,
        nameMr: data.name_mr,
        nameEn: data.name_en,
        orgType: data.org_type,
        description: data.description,
        contactPerson: data.contact_person,
        contactPhone: data.contact_phone,
        contactEmail: data.contact_email,
        coordinatorUserId: data.coordinator_user_id || org.coordinatorUserId,
        coordinatorUserName: data.coordinator_name || org.coordinatorUserName,
        coordinatorEmail: data.coordinator_email || org.coordinatorEmail,
        isActive: data.is_active ?? true,
        createdAt: data.created_at,
      };
    } catch (err) {
      console.warn('Supabase create organization error:', err);
      return null;
    }
  },

  async updateOrganization(id: string, updates: Partial<Organization>): Promise<boolean> {
    if (!supabase) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.nameMr !== undefined) payload.name_mr = updates.nameMr;
      if (updates.nameEn !== undefined) payload.name_en = updates.nameEn;
      if (updates.code !== undefined) payload.code = updates.code;
      if (updates.orgType !== undefined) payload.org_type = updates.orgType;
      if (updates.description !== undefined) payload.description = updates.description;
      if (updates.contactPerson !== undefined) payload.contact_person = updates.contactPerson;
      if (updates.contactPhone !== undefined) payload.contact_phone = updates.contactPhone;
      if (updates.contactEmail !== undefined) payload.contact_email = updates.contactEmail;
      if (updates.coordinatorUserId !== undefined) payload.coordinator_user_id = updates.coordinatorUserId;
      if (updates.coordinatorUserName !== undefined) payload.coordinator_name = updates.coordinatorUserName;
      if (updates.coordinatorEmail !== undefined) payload.coordinator_email = updates.coordinatorEmail;

      const { error } = await supabase.from('organizations').update(payload).eq('id', id);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase update organization error:', err);
      return false;
    }
  },

  async deleteOrganization(
    id: string,
    orgCode?: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: false, error: 'Supabase client not initialized' };
    try {
      if (!isValidUuid(id)) {
        return { ok: false, error: 'Invalid organization ID.' };
      }

      // 1. Prefer atomic SECURITY DEFINER RPC when migration is applied
      const { error: rpcError } = await supabase.rpc('admin_delete_organization_and_data', {
        p_org_id: id,
      });
      if (!rpcError) {
        return { ok: true };
      }

      // 2. Fallback: cascade delete schools, clear refs, delete non-admin profiles, then delete org
      let resolvedCode = orgCode ? normalizeOrgCode(orgCode) : '';
      if (!resolvedCode) {
        const { data: orgRow } = await supabase
          .from('organizations')
          .select('code')
          .eq('id', id)
          .maybeSingle();
        resolvedCode = orgRow?.code ? normalizeOrgCode(orgRow.code) : '';
      }

      if (resolvedCode === 'TRST_DIRECT') {
        return { ok: false, error: 'Cannot delete primary in-house organization (TRST_DIRECT).' };
      }

      // Find all non-admin profiles linked to this organization
      const orgFilter = resolvedCode
        ? `organization_id.eq.${id},organization_code.eq.${resolvedCode}`
        : `organization_id.eq.${id}`;
      const { data: orgProfiles } = await supabase
        .from('profiles')
        .select('id, auth_user_id, role')
        .or(orgFilter);

      const nonAdminProfileIds = Array.from(
        new Set(
          (orgProfiles || [])
            .filter((p) => p.role !== 'TRUST_ADMIN')
            .flatMap((p) => [p.id, p.auth_user_id])
            .filter((v): v is string => Boolean(v && isValidUuid(v)))
        )
      );

      // Delete all schools linked to this organization (cascades students, assessments, sessions, media, docs, audits)
      const schoolFilter =
        nonAdminProfileIds.length > 0
          ? `${orgFilter},assigned_trainer_id.in.(${nonAdminProfileIds.join(',')})`
          : orgFilter;
      const { error: schoolsErr } = await supabase.from('schools').delete().or(schoolFilter);
      if (schoolsErr) throw schoolsErr;

      // Clear residual creator/audit references before deleting profiles
      if (nonAdminProfileIds.length > 0) {
        await Promise.all([
          supabase.from('schools').update({ created_by: null }).in('created_by', nonAdminProfileIds),
          supabase.from('students').update({ created_by: null }).in('created_by', nonAdminProfileIds),
          supabase.from('assessments').update({ recorded_by: null }).in('recorded_by', nonAdminProfileIds),
          supabase.from('session_logs').update({ conducted_by: null }).in('conducted_by', nonAdminProfileIds),
          supabase.from('school_documents').update({ uploaded_by: null }).in('uploaded_by', nonAdminProfileIds),
        ]);

        const { error: profErr } = await supabase
          .from('profiles')
          .delete()
          .neq('role', 'TRUST_ADMIN')
          .or(orgFilter);
        if (profErr) throw profErr;
      }

      // Clear coordinator reference and delete the organization
      await supabase.from('organizations').update({ coordinator_user_id: null }).eq('id', id);
      const { error: orgErr } = await supabase.from('organizations').delete().eq('id', id);
      if (orgErr) throw orgErr;

      return { ok: true };
    } catch (err: any) {
      console.warn('Supabase delete organization error:', err);
      return {
        ok: false,
        error: err?.message || 'Failed to delete organization and its data from Supabase.',
      };
    }
  },

  // ============================================================================
  // SCHOOLS (शाळा व्यवस्थापन)
  // ============================================================================
  async getSchools(): Promise<School[] | null> {
    if (!supabase) return null;
    try {
      const client = supabase;
      const data = await this.fetchAllPaginated((from, to) =>
        client.from('schools').select('*').order('created_at', { ascending: false }).range(from, to)
      );

      return data.map((row) => ({
        id: row.id,
        financialYear: row.financial_year || '2025-26',
        organizationId: row.organization_id || undefined,
        organizationCode: normalizeOrgCode(row.organization_code) || 'TRST_DIRECT',
        name: row.name,
        village: row.village,
        taluka: row.taluka,
        district: row.district,
        pinCode: row.pin_code,
        programStartDate: row.program_start_date,
        representativeName: row.representative_name,
        representativeContact: row.representative_contact,
        assignedTrainerId: row.assigned_trainer_id,
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn('Supabase fetch schools error:', err);
      return null;
    }
  },

  async createSchoolDetailed(
    school: Omit<School, 'id' | 'createdAt'>
  ): Promise<{ school: School | null; error?: string }> {
    if (!supabase) return { school: null, error: 'Supabase not connected.' };
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        return {
          school: null,
          error: 'Your login session expired. Please sign out and sign in again.',
        };
      }

      // 1. Try atomic SECURITY DEFINER RPC first (bypasses RLS/RETURNING conflicts)
      const { data: rpcSchool, error: rpcError } = await supabase.rpc(
        'create_school_for_trainer',
        {
          p_name: school.name,
          p_village: school.village,
          p_taluka: school.taluka,
          p_district: school.district,
          p_pin_code: school.pinCode || '411001',
          p_program_start_date: school.programStartDate,
          p_representative_name: school.representativeName,
          p_representative_contact: school.representativeContact || null,
          p_financial_year: school.financialYear || getCurrentFinancialYear(),
          p_organization_id: isValidUuid(school.organizationId) ? school.organizationId : null,
          p_organization_code: normalizeOrgCode(school.organizationCode) || 'TRST_DIRECT',
          p_assigned_trainer_id: isValidUuid(school.assignedTrainerId)
            ? school.assignedTrainerId
            : null,
        }
      );

      if (!rpcError && rpcSchool) {
        const data = rpcSchool as Record<string, unknown>;
        return {
          school: {
            id: String(data.id),
            financialYear:
              String(data.financial_year || school.financialYear || getCurrentFinancialYear()),
            organizationId: data.organization_id ? String(data.organization_id) : school.organizationId,
            organizationCode:
              normalizeOrgCode(data.organization_code ? String(data.organization_code) : undefined) ||
              normalizeOrgCode(school.organizationCode) ||
              'TRST_DIRECT',
            name: String(data.name),
            village: String(data.village),
            taluka: String(data.taluka),
            district: String(data.district),
            pinCode: String(data.pin_code || '411001'),
            programStartDate: String(data.program_start_date),
            representativeName: String(data.representative_name),
            representativeContact: data.representative_contact
              ? String(data.representative_contact)
              : undefined,
            assignedTrainerId: data.assigned_trainer_id
              ? String(data.assigned_trainer_id)
              : undefined,
            createdAt: String(data.created_at || new Date().toISOString()),
          },
        };
      }

      if (rpcError) {
        const rpcMsg = rpcError.message || '';
        const isMissingRpc =
          rpcError.code === 'PGRST202' ||
          rpcMsg.toLowerCase().includes('could not find the function') ||
          rpcMsg.toLowerCase().includes('does not exist');
        if (!isMissingRpc) {
          if (rpcError.code === '23505') {
            return {
              school: null,
              error:
                'A school with this name and taluka is already registered in this Financial Year.',
            };
          }
          return { school: null, error: rpcMsg };
        }
      }

      // 2. Fallback to direct table INSERT if RPC is not installed yet
      const insertPayload: Record<string, unknown> = {
        financial_year: school.financialYear || getCurrentFinancialYear(),
        organization_code: normalizeOrgCode(school.organizationCode) || 'TRST_DIRECT',
        name: school.name,
        village: school.village,
        taluka: school.taluka,
        district: school.district,
        pin_code: school.pinCode || '411001',
        program_start_date: school.programStartDate,
        representative_name: school.representativeName,
        representative_contact: school.representativeContact || null,
        assigned_trainer_id: isValidUuid(school.assignedTrainerId)
          ? school.assignedTrainerId
          : null,
      };
      if (isValidUuid(school.organizationId)) {
        insertPayload.organization_id = school.organizationId;
      }

      const { data, error } = await supabase
        .from('schools')
        .insert(insertPayload)
        .select()
        .single();

      if (error) {
        const msg = error.message || 'Database rejected school registration.';
        if (error.code === '23505') {
          return {
            school: null,
            error: 'A school with this name and taluka is already registered in this Financial Year.',
          };
        }
        return { school: null, error: msg };
      }

      return {
        school: {
          id: data.id,
          financialYear: data.financial_year || school.financialYear || getCurrentFinancialYear(),
          organizationId: data.organization_id || school.organizationId,
          organizationCode:
            normalizeOrgCode(data.organization_code) ||
            normalizeOrgCode(school.organizationCode) ||
            'TRST_DIRECT',
          name: data.name,
          village: data.village,
          taluka: data.taluka,
          district: data.district,
          pinCode: data.pin_code,
          programStartDate: data.program_start_date,
          representativeName: data.representative_name,
          representativeContact: data.representative_contact,
          assignedTrainerId: data.assigned_trainer_id,
          createdAt: data.created_at,
        },
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save school in Supabase.';
      console.warn('Supabase insert school error:', err);
      return { school: null, error: msg };
    }
  },

  async createSchool(school: Omit<School, 'id' | 'createdAt'>): Promise<School | null> {
    const res = await this.createSchoolDetailed(school);
    return res.school;
  },

  async updateSchool(schoolId: string, updates: Partial<School>): Promise<boolean> {
    if (!supabase) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.village !== undefined) payload.village = updates.village;
      if (updates.taluka !== undefined) payload.taluka = updates.taluka;
      if (updates.district !== undefined) payload.district = updates.district;
      if (updates.pinCode !== undefined) payload.pin_code = updates.pinCode;
      if (updates.programStartDate !== undefined) payload.program_start_date = updates.programStartDate;
      if (updates.representativeName !== undefined) payload.representative_name = updates.representativeName;
      if (updates.representativeContact !== undefined) payload.representative_contact = updates.representativeContact;
      if (updates.assignedTrainerId !== undefined) payload.assigned_trainer_id = updates.assignedTrainerId || null;
      if (updates.organizationCode !== undefined) payload.organization_code = updates.organizationCode;

      const { error } = await supabase
        .from('schools')
        .update(payload)
        .eq('id', schoolId);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase update school error:', err);
      return false;
    }
  },

  async deleteSchool(schoolId: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase
        .from('schools')
        .delete()
        .eq('id', schoolId);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase delete school error:', err);
      return false;
    }
  },

  // ============================================================================
  // QUESTIONS (Dynamic ~90 questions per paper)
  // ============================================================================
  async getQuestions(paperType?: PaperType): Promise<Question[] | null> {
    if (!supabase) return null;
    try {
      let query = supabase.from('questions').select('*').order('question_number', { ascending: true });
      if (paperType) {
        query = query.eq('paper_type', paperType);
      }
      const { data, error } = await query;
      if (error) throw error;

      return (data || []).map((row) => ({
        id: row.id,
        paperType: row.paper_type as PaperType,
        questionNumber: row.question_number,
        textMr: row.text_mr,
        textEn: row.text_en,
        options: row.options || [],
        correctOptionCode: row.correct_option,
        category: row.category,
        marks: Number(row.marks) || 1,
        scoringRubric: row.scoring_rubric || undefined,
      }));
    } catch (err) {
      console.warn('Supabase fetch questions error:', err);
      return null;
    }
  },

  // ============================================================================
  // STUDENTS (विद्यार्थी यादी)
  // ============================================================================
  async getAllStudents(): Promise<Student[] | null> {
    if (!supabase) return null;
    try {
      const client = supabase;
      const data = await this.fetchAllKeyset((lastId, limit) => {
        let query = client
          .from('students')
          .select(
            'id, school_id, financial_year, bundle_sequence_no, full_name, gender, standard, division, created_at'
          )
          .order('id', { ascending: true })
          .limit(limit);
        if (lastId) {
          query = query.gt('id', lastId);
        }
        return query;
      }, 500);

      return data
        .map((row) => ({
          id: row.id,
          schoolId: row.school_id,
          financialYear: row.financial_year || '2025-26',
          bundleSequenceNo: row.bundle_sequence_no,
          fullName: row.full_name,
          gender: row.gender,
          standard: row.standard,
          division: row.division,
          createdAt: row.created_at,
        }))
        .sort((a, b) => (a.bundleSequenceNo || 0) - (b.bundleSequenceNo || 0));
    } catch (err) {
      console.warn('Supabase fetch all students error:', err);
      return null;
    }
  },

  async getStudentsBySchoolIds(schoolIds: string[]): Promise<Student[] | null> {
    if (!supabase) return null;
    if (schoolIds.length === 0) return [];
    try {
      const client = supabase;
      const chunks: string[][] = [];
      for (let i = 0; i < schoolIds.length; i += 50) {
        chunks.push(schoolIds.slice(i, i + 50));
      }

      const chunkResults = await Promise.all(
        chunks.map((chunk) =>
          this.fetchAllKeyset((lastId, limit) => {
            let query = client
              .from('students')
              .select(
                'id, school_id, financial_year, bundle_sequence_no, full_name, gender, standard, division, created_at'
              )
              .in('school_id', chunk)
              .order('id', { ascending: true })
              .limit(limit);
            if (lastId) {
              query = query.gt('id', lastId);
            }
            return query;
          }, 500)
        )
      );

      return chunkResults
        .flat()
        .map((row) => ({
          id: row.id,
          schoolId: row.school_id,
          financialYear: row.financial_year || '2025-26',
          bundleSequenceNo: row.bundle_sequence_no,
          fullName: row.full_name,
          gender: row.gender,
          standard: row.standard,
          division: row.division,
          createdAt: row.created_at,
        }))
        .sort((a, b) => (a.bundleSequenceNo || 0) - (b.bundleSequenceNo || 0));
    } catch (err) {
      console.warn('Supabase fetch scoped students error:', err);
      return null;
    }
  },

  async getStudentsBySchool(schoolId: string): Promise<Student[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .eq('school_id', schoolId)
        .order('bundle_sequence_no', { ascending: true });

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        schoolId: row.school_id,
        financialYear: row.financial_year || '2025-26',
        bundleSequenceNo: row.bundle_sequence_no,
        fullName: row.full_name,
        gender: row.gender,
        standard: row.standard,
        division: row.division,
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn('Supabase fetch students error:', err);
      return null;
    }
  },

  async createStudent(student: Omit<Student, 'id' | 'createdAt'>): Promise<Student | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('students')
        .insert({
          school_id: student.schoolId,
          financial_year: student.financialYear || getCurrentFinancialYear(),
          bundle_sequence_no: student.bundleSequenceNo,
          full_name: student.fullName,
          gender: student.gender,
          standard: student.standard,
          division: student.division,
        })
        .select()
        .single();

      if (error) throw error;
      return {
        id: data.id,
        schoolId: data.school_id,
        financialYear: data.financial_year || getCurrentFinancialYear(),
        bundleSequenceNo: data.bundle_sequence_no,
        fullName: data.full_name,
        gender: data.gender,
        standard: data.standard,
        division: data.division,
        createdAt: data.created_at,
      };
    } catch (err) {
      console.warn('Supabase create student error:', err);
      return null;
    }
  },

  async updateStudent(id: string, updates: Partial<Student>): Promise<boolean> {
    if (!supabase) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.fullName !== undefined) payload.full_name = updates.fullName;
      if (updates.gender !== undefined) payload.gender = updates.gender;
      if (updates.standard !== undefined) payload.standard = updates.standard;
      if (updates.division !== undefined) payload.division = updates.division;
      if (updates.bundleSequenceNo !== undefined) payload.bundle_sequence_no = updates.bundleSequenceNo;

      const { error } = await supabase.from('students').update(payload).eq('id', id);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase update student error:', err);
      return false;
    }
  },

  async deleteStudent(id: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('students').delete().eq('id', id);
      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('Supabase delete student error:', err);
      return false;
    }
  },

  // ============================================================================
  // SESSION LOGS (सत्र नोंदी)
  // ============================================================================
  async getSessionLogs(schoolId?: string, includeMediaUrls = true): Promise<SessionLog[] | null> {
    if (!supabase) return null;
    try {
      const client = supabase;
      const selectClause = includeMediaUrls
        ? '*, session_media(*)'
        : '*, session_media(id, session_log_id, media_type, file_name, file_size_bytes, uploaded_at)';
      const data = await this.fetchAllKeyset((lastId, limit) => {
        let query = client
          .from('session_logs')
          .select(selectClause)
          .order('id', { ascending: true })
          .limit(limit);

        if (schoolId) {
          query = query.eq('school_id', schoolId);
        }
        if (lastId) {
          query = query.gt('id', lastId);
        }
        return query;
      }, 500);

      data.sort((a: any, b: any) =>
        String(b.conducted_date || '').localeCompare(String(a.conducted_date || ''))
      );

      return data.map((row: any) => ({
        id: row.id,
        schoolId: row.school_id,
        financialYear: row.financial_year || '2025-26',
        standard: (row.standard || '8').toString().trim(),
        division: (row.division || 'A').toString().trim().toUpperCase(),
        sessionNumber: row.session_number,
        conductedDate: row.conducted_date || new Date().toISOString().split('T')[0],
        durationMinutes: row.duration_minutes || 45,
        totalAttendance: row.total_attendance || ((row.girls_present || 0) + (row.boys_present || 0)),
        girlsPresent: row.girls_present || 0,
        boysPresent: row.boys_present || 0,
        toolsUsed: row.tools_used || 'फलक, पेन',
        specialNotes: row.special_notes || '',
        conductedBy: row.conducted_by,
        media: (row.session_media || [])
          .filter((m: any) =>
            includeMediaUrls
              ? isSafeMediaUrl(m.file_url) && !m.file_url.includes('example.com')
              : true
          )
          .map((m: any) => ({
            id: m.id,
            sessionLogId: m.session_log_id,
            mediaType: m.media_type,
            fileUrl: includeMediaUrls ? m.file_url : '',
            fileName: m.file_name,
            fileSizeBytes: m.file_size_bytes,
            uploadedAt: m.uploaded_at,
          })),
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn('Supabase fetch session logs error:', err);
      return null;
    }
  },

  async getSessionMediaByLogId(sessionLogId: string): Promise<SessionLog['media']> {
    if (!supabase || !isValidUuid(sessionLogId)) return [];
    try {
      const { data, error } = await supabase
        .from('session_media')
        .select('*')
        .eq('session_log_id', sessionLogId);

      if (error || !data) return [];
      return data
        .filter((m: any) => isSafeMediaUrl(m.file_url) && !m.file_url.includes('example.com'))
        .map((m: any) => ({
          id: m.id,
          sessionLogId: m.session_log_id,
          mediaType: m.media_type,
          fileUrl: m.file_url,
          fileName: m.file_name,
          fileSizeBytes: m.file_size_bytes,
          uploadedAt: m.uploaded_at,
        }));
    } catch {
      return [];
    }
  },

  async createSessionLog(log: Omit<SessionLog, 'id' | 'createdAt'>): Promise<SessionLog | null> {
    if (!supabase) return null;
    try {
      const isValidUuid = (val?: string) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      const cleanStandard = (log.standard || '8').toString().trim();
      const cleanDivision = (log.division || 'A').toString().trim().toUpperCase();

      // Use upsert on unique constraint (school_id, financial_year, standard, division, session_number)
      // to seamlessly support both insert and update per class/division without 409 unique constraint errors
      const { data, error } = await supabase
        .from('session_logs')
        .upsert(
          {
            school_id: log.schoolId,
            financial_year: log.financialYear || getCurrentFinancialYear(),
            standard: cleanStandard,
            division: cleanDivision,
            session_number: log.sessionNumber,
            conducted_date: log.conductedDate,
            duration_minutes: log.durationMinutes,
            total_attendance: log.totalAttendance,
            girls_present: log.girlsPresent,
            boys_present: log.boysPresent,
            tools_used: log.toolsUsed,
            special_notes: log.specialNotes,
            conducted_by: isValidUuid(log.conductedBy) ? log.conductedBy : null,
          },
          { onConflict: 'school_id,financial_year,standard,division,session_number' }
        )
        .select()
        .single();

      if (error) {
        const msg = error.message || '';
        if (
          error.code === '42P10' ||
          error.code === 'PGRST204' ||
          msg.includes('ON CONFLICT') ||
          msg.includes('standard') ||
          msg.includes('division')
        ) {
          throw new Error(
            `Database migration required: please run supabase/migrations/20261208_classwise_session_logs.sql in Supabase SQL Editor (${msg})`
          );
        }
        throw new Error(msg || 'Failed to save session log');
      }

      // Sync photos to session_media table if provided
      let savedMedia = log.media || [];
      if (log.media && log.media.length > 0) {
        const { error: deleteMediaError } = await supabase
          .from('session_media')
          .delete()
          .eq('session_log_id', data.id);
        if (deleteMediaError) {
          console.warn('Failed to clear old session media proofs:', deleteMediaError);
        }

        const mediaRows = log.media.map((m, idx) => ({
          session_log_id: data.id,
          media_type: m.mediaType || 'PHOTO',
          file_url: m.fileUrl,
          file_name: m.fileName || `session_${log.sessionNumber}_photo_${idx + 1}.jpg`,
          uploaded_at: m.uploadedAt || new Date().toISOString(),
        }));
        const { data: insertedMedia, error: insertMediaError } = await supabase
          .from('session_media')
          .insert(mediaRows)
          .select();
        if (insertMediaError) {
          throw new Error(`Session saved, but failed to save photos: ${insertMediaError.message}`);
        }
        if (insertedMedia) {
          savedMedia = insertedMedia.map((m: any) => ({
            id: m.id,
            sessionLogId: m.session_log_id,
            mediaType: m.media_type,
            fileUrl: m.file_url,
            fileName: m.file_name,
            fileSizeBytes: m.file_size_bytes,
            uploadedAt: m.uploaded_at,
          }));
        }
      }

      return {
        id: data.id,
        schoolId: data.school_id,
        financialYear: data.financial_year || getCurrentFinancialYear(),
        standard: (data.standard || cleanStandard).toString().trim(),
        division: (data.division || cleanDivision).toString().trim().toUpperCase(),
        sessionNumber: data.session_number,
        conductedDate: data.conducted_date,
        durationMinutes: data.duration_minutes,
        totalAttendance: data.total_attendance,
        girlsPresent: data.girls_present,
        boysPresent: data.boys_present,
        toolsUsed: data.tools_used,
        specialNotes: data.special_notes,
        conductedBy: data.conducted_by,
        media: savedMedia,
        createdAt: data.created_at,
      };
    } catch (err: any) {
      console.warn('Supabase create/upsert session log error:', err);
      throw err instanceof Error ? err : new Error(err?.message || 'Failed to save session log');
    }
  },

  // ============================================================================
  // ASSESSMENTS & RESPONSES (चाचण्या व उत्तरे)
  // ============================================================================
  async saveAssessment(
    studentId: string,
    paperType: PaperType,
    phase: 'PRE' | 'POST',
    scoreData: {
      totalQuestions: number;
      answeredCount: number;
      correctCount: number;
      scorePercentage: number;
      recordedBy?: string;
    },
    responses: { questionId: string; selectedOptionCode?: string; isCorrect?: boolean; pointsAwarded?: number }[]
  ): Promise<string | null> {
    if (!supabase) return null;
    try {
      const isValidUuid = (val?: string) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      if (!isValidUuid(studentId)) {
        console.warn('Cannot save assessment: studentId is not a valid UUID:', studentId);
        return null;
      }

      // Check if assessment record already exists for this student, paperType, and phase
      const { data: existing } = await supabase
        .from('assessments')
        .select('id')
        .eq('student_id', studentId)
        .eq('paper_type', paperType)
        .eq('phase', phase)
        .maybeSingle();

      let assessmentId: string;

      if (existing?.id) {
        assessmentId = existing.id;
        await supabase
          .from('assessments')
          .update({
            total_questions: scoreData.totalQuestions,
            answered_count: scoreData.answeredCount,
            correct_count: scoreData.correctCount,
            score_percentage: scoreData.scorePercentage,
            completed_at: new Date().toISOString(),
            recorded_by: isValidUuid(scoreData.recordedBy) ? scoreData.recordedBy : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', assessmentId);

        // Delete existing responses to replace with updated ones
        await supabase.from('assessment_responses').delete().eq('assessment_id', assessmentId);
      } else {
        const { data: created, error } = await supabase
          .from('assessments')
          .insert({
            student_id: studentId,
            paper_type: paperType,
            phase: phase,
            total_questions: scoreData.totalQuestions,
            answered_count: scoreData.answeredCount,
            correct_count: scoreData.correctCount,
            score_percentage: scoreData.scorePercentage,
            completed_at: new Date().toISOString(),
            recorded_by: isValidUuid(scoreData.recordedBy) ? scoreData.recordedBy : null,
          })
          .select('id')
          .single();

        if (error) throw error;
        assessmentId = created.id;
      }

      // Insert responses if valid question UUIDs
      const validResponses = responses.filter((r) => isValidUuid(r.questionId));
      if (validResponses.length > 0) {
        await supabase.from('assessment_responses').insert(
          validResponses.map((r) => ({
            assessment_id: assessmentId,
            question_id: r.questionId,
            selected_option: r.selectedOptionCode || null,
            is_correct: r.isCorrect ?? null,
            points_awarded: r.pointsAwarded ?? 0,
          }))
        );
      }

      return assessmentId;
    } catch (err) {
      console.warn('Supabase save assessment error:', err);
      return null;
    }
  },

  async deleteAssessmentsByScope(params: {
    schoolId: string;
    paperType: PaperType | 'ALL';
    phase: 'PRE' | 'POST' | 'BOTH';
    standard?: string;
    division?: string;
    financialYear?: string;
  }): Promise<{ ok: boolean; deletedCount: number; error?: string }> {
    if (!supabase) return { ok: false, deletedCount: 0, error: 'Supabase not connected.' };
    try {
      let studentQuery = supabase
        .from('students')
        .select('id')
        .eq('school_id', params.schoolId);
      if (params.financialYear && params.financialYear !== 'ALL') {
        studentQuery = studentQuery.eq('financial_year', params.financialYear);
      }
      if (params.standard) {
        studentQuery = studentQuery.eq('standard', params.standard);
      }
      if (params.division) {
        studentQuery = studentQuery.eq('division', params.division);
      }

      const { data: studentRows, error: studentErr } = await studentQuery;
      if (studentErr) throw studentErr;

      const studentIds = (studentRows || []).map((r: { id: string }) => r.id);
      if (studentIds.length === 0) {
        return { ok: true, deletedCount: 0 };
      }

      let totalDeleted = 0;
      const CHUNK_SIZE = 40;
      for (let i = 0; i < studentIds.length; i += CHUNK_SIZE) {
        const chunk = studentIds.slice(i, i + CHUNK_SIZE);
        let deleteQuery = supabase
          .from('assessments')
          .delete()
          .in('student_id', chunk);

        if (params.paperType !== 'ALL') {
          deleteQuery = deleteQuery.eq('paper_type', params.paperType);
        }

        if (params.phase !== 'BOTH') {
          deleteQuery = deleteQuery.eq('phase', params.phase);
        }

        const { data: deletedRows, error: deleteErr } = await deleteQuery.select('id');
        if (deleteErr) throw deleteErr;
        totalDeleted += (deletedRows || []).length;
      }

      return { ok: true, deletedCount: totalDeleted };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete paper assessments.';
      console.warn('Supabase deleteAssessmentsByScope error:', err);
      return { ok: false, deletedCount: 0, error: msg };
    }
  },

  async bulkUpsertStudents(
    studentsToUpsert: Array<Omit<Student, 'id' | 'createdAt'>>
  ): Promise<Student[]> {
    if (!supabase || studentsToUpsert.length === 0) return [];
    const results: Student[] = [];
    const CHUNK_SIZE = 100;

    for (let i = 0; i < studentsToUpsert.length; i += CHUNK_SIZE) {
      const chunk = studentsToUpsert.slice(i, i + CHUNK_SIZE);
      const payload = chunk.map((st) => ({
        school_id: st.schoolId,
        financial_year: st.financialYear || getCurrentFinancialYear(),
        bundle_sequence_no: st.bundleSequenceNo,
        full_name: st.fullName,
        gender: st.gender,
        standard: st.standard,
        division: st.division,
      }));

      const { data, error } = await supabase
        .from('students')
        .upsert(payload, {
          onConflict: 'school_id,financial_year,standard,division,bundle_sequence_no',
        })
        .select();

      if (error) {
        console.warn('Supabase bulkUpsertStudents chunk error:', error);
        continue;
      }

      for (const row of data || []) {
        results.push({
          id: row.id,
          schoolId: row.school_id,
          financialYear: row.financial_year || getCurrentFinancialYear(),
          bundleSequenceNo: row.bundle_sequence_no,
          fullName: row.full_name,
          gender: row.gender,
          standard: row.standard,
          division: row.division,
          createdAt: row.created_at,
        });
      }
    }
    return results;
  },

  async bulkSaveAssessments(
    items: Array<{
      studentId: string;
      paperType: PaperType;
      phase: 'PRE' | 'POST';
      totalQuestions: number;
      answeredCount: number;
      correctCount: number;
      scorePercentage: number;
      recordedBy?: string;
      responses: Array<{
        questionId: string;
        selectedOptionCode?: string;
        isCorrect?: boolean;
        pointsAwarded?: number;
      }>;
    }>
  ): Promise<{ savedCount: number; failedCount: number }> {
    if (!supabase || items.length === 0) return { savedCount: 0, failedCount: items.length };

    const validItems = items.filter((item) => isValidUuid(item.studentId));
    let savedCount = 0;
    let failedCount = items.length - validItems.length;
    const ASSESSMENT_CHUNK = 100;
    const nowIso = new Date().toISOString();

    for (let i = 0; i < validItems.length; i += ASSESSMENT_CHUNK) {
      const chunk = validItems.slice(i, i + ASSESSMENT_CHUNK);
      const assessmentPayload = chunk.map((item) => ({
        student_id: item.studentId,
        paper_type: item.paperType,
        phase: item.phase,
        total_questions: item.totalQuestions,
        answered_count: item.answeredCount,
        correct_count: item.correctCount,
        score_percentage: item.scorePercentage,
        completed_at: nowIso,
        recorded_by: isValidUuid(item.recordedBy) ? item.recordedBy : null,
        updated_at: nowIso,
      }));

      const { data: upsertedAssessments, error: assessErr } = await supabase
        .from('assessments')
        .upsert(assessmentPayload, {
          onConflict: 'student_id,paper_type,phase',
        })
        .select('id, student_id, paper_type, phase');

      if (assessErr || !upsertedAssessments) {
        console.warn('Supabase bulkSaveAssessments chunk error:', assessErr);
        failedCount += chunk.length;
        continue;
      }

      savedCount += upsertedAssessments.length;

      const assessmentIdByKey = new Map<string, string>();
      for (const row of upsertedAssessments) {
        assessmentIdByKey.set(`${row.student_id}::${row.paper_type}::${row.phase}`, row.id);
      }

      const assessmentIds = upsertedAssessments.map((r: { id: string }) => r.id);
      if (assessmentIds.length > 0) {
        await supabase
          .from('assessment_responses')
          .delete()
          .in('assessment_id', assessmentIds);
      }

      const allResponses: Array<{
        assessment_id: string;
        question_id: string;
        selected_option: string | null;
        is_correct: boolean | null;
        points_awarded: number;
      }> = [];

      for (const item of chunk) {
        const assessmentId = assessmentIdByKey.get(
          `${item.studentId}::${item.paperType}::${item.phase}`
        );
        if (!assessmentId) continue;
        for (const r of item.responses) {
          if (!isValidUuid(r.questionId)) continue;
          allResponses.push({
            assessment_id: assessmentId,
            question_id: r.questionId,
            selected_option: r.selectedOptionCode || null,
            is_correct: r.isCorrect ?? null,
            points_awarded: r.pointsAwarded ?? 0,
          });
        }
      }

      const RESP_CHUNK = 500;
      for (let j = 0; j < allResponses.length; j += RESP_CHUNK) {
        const respChunk = allResponses.slice(j, j + RESP_CHUNK);
        const { error: respErr } = await supabase
          .from('assessment_responses')
          .insert(respChunk);
        if (respErr) {
          console.warn('Supabase bulk assessment_responses insert error:', respErr);
        }
      }
    }

    return { savedCount, failedCount };
  },

  async getAllAssessmentsWithResponses(): Promise<
    Array<{
      id: string;
      studentId: string;
      paperType: PaperType;
      phase: 'PRE' | 'POST';
      totalQuestions: number;
      answeredCount: number;
      correctCount: number;
      scorePercentage: number;
      completedAt: string;
      recordedBy?: string;
      responses: Array<{
        questionId: string;
        selectedOptionCode?: string;
        isCorrect?: boolean;
        pointsAwarded?: number;
      }>;
    }> | null
  > {
    if (!supabase) return null;
    try {
      const client = supabase;
      const assessmentRows = await this.fetchAllKeyset((lastId, limit) => {
        let query = client
          .from('assessments')
          .select(
            'id, student_id, paper_type, phase, total_questions, answered_count, correct_count, score_percentage, completed_at, created_at, recorded_by'
          )
          .order('id', { ascending: true })
          .limit(limit);
        if (lastId) {
          query = query.gt('id', lastId);
        }
        return query;
      }, 500);
      if (!assessmentRows || assessmentRows.length === 0) return [];

      // Individual item responses are lazy-loaded on demand via getStudentAssessmentResponses()
      // inside AssessmentDataEntry and BundleAuditDesk so initial startup stays fast.
      return assessmentRows.map((row) => ({
        id: row.id,
        studentId: row.student_id,
        paperType: row.paper_type as PaperType,
        phase: row.phase as 'PRE' | 'POST',
        totalQuestions: row.total_questions,
        answeredCount: row.answered_count,
        correctCount: row.correct_count,
        scorePercentage: Number(row.score_percentage),
        completedAt: row.completed_at || row.created_at,
        recordedBy: row.recorded_by || undefined,
        responses: [],
      }));
    } catch (err) {
      console.warn('Supabase fetch assessments error:', err);
      return null;
    }
  },

  async getAssessmentsByStudentIds(studentIds: string[]): Promise<
    Array<{
      id: string;
      studentId: string;
      paperType: PaperType;
      phase: 'PRE' | 'POST';
      totalQuestions: number;
      answeredCount: number;
      correctCount: number;
      scorePercentage: number;
      completedAt: string;
      recordedBy?: string;
      responses: Array<{
        questionId: string;
        selectedOptionCode?: string;
        isCorrect?: boolean;
        pointsAwarded?: number;
      }>;
    }> | null
  > {
    if (!supabase) return null;
    if (studentIds.length === 0) return [];
    try {
      const client = supabase;
      const chunks: string[][] = [];
      for (let i = 0; i < studentIds.length; i += 150) {
        chunks.push(studentIds.slice(i, i + 150));
      }

      const chunkResults = await Promise.all(
        chunks.map((chunk) =>
          this.fetchAllKeyset((lastId, limit) => {
            let query = client
              .from('assessments')
              .select(
                'id, student_id, paper_type, phase, total_questions, answered_count, correct_count, score_percentage, completed_at, created_at, recorded_by'
              )
              .in('student_id', chunk)
              .order('id', { ascending: true })
              .limit(limit);
            if (lastId) {
              query = query.gt('id', lastId);
            }
            return query;
          }, 500)
        )
      );

      return chunkResults.flat().map((row) => ({
        id: row.id,
        studentId: row.student_id,
        paperType: row.paper_type as PaperType,
        phase: row.phase as 'PRE' | 'POST',
        totalQuestions: row.total_questions,
        answeredCount: row.answered_count,
        correctCount: row.correct_count,
        scorePercentage: Number(row.score_percentage),
        completedAt: row.completed_at || row.created_at,
        recordedBy: row.recorded_by || undefined,
        responses: [],
      }));
    } catch (err) {
      console.warn('Supabase fetch scoped assessments error:', err);
      return null;
    }
  },

  async getStudentAssessmentResponses(
    studentId: string,
    paperType: PaperType,
    phase: 'PRE' | 'POST'
  ): Promise<Record<string, string> | null> {
    if (!supabase) return null;
    try {
      const { data: assessment, error } = await supabase
        .from('assessments')
        .select('id')
        .eq('student_id', studentId)
        .eq('paper_type', paperType)
        .eq('phase', phase)
        .maybeSingle();

      if (error || !assessment) return null;

      const { data: responses, error: respError } = await supabase
        .from('assessment_responses')
        .select('question_id, selected_option')
        .eq('assessment_id', assessment.id);

      if (respError || !responses) return null;

      const map: Record<string, string> = {};
      responses.forEach((r) => {
        if (r.selected_option) {
          map[r.question_id] = r.selected_option;
        }
      });
      return map;
    } catch (err) {
      console.warn('Supabase fetch student responses error:', err);
      return null;
    }
  },

  // ============================================================================
  // CURRICULUM MODULES & SESSIONS (अभ्यासक्रम विभाग व २५ सत्रे)
  // ============================================================================
  async getCurriculumModules(): Promise<CurriculumModule[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('curriculum_modules')
        .select('*')
        .order('module_number', { ascending: true });

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        moduleNumber: row.module_number,
        nameMr: row.name_mr,
        nameEn: row.name_en,
        descriptionMr: row.description_mr,
        descriptionEn: row.description_en,
      }));
    } catch (err) {
      console.warn('Supabase fetch curriculum modules error (falling back to shared master):', err);
      return null;
    }
  },

  async getCurriculumSessions(): Promise<CurriculumSession[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('curriculum_sessions')
        .select('*')
        .order('session_number', { ascending: true });

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        sessionNumber: row.session_number,
        phaseNumber: row.phase_number,
        titleMr: row.title_mr || row.session_name_mr || `सत्र ${row.session_number}`,
        titleEn: row.title_en || row.session_name_en || `Session ${row.session_number}`,
        sessionNameMr: row.session_name_mr || row.title_mr,
        sessionNameEn: row.session_name_en || row.title_en,
        moduleNumber: row.module_number,
        moduleNameMr: row.module_name_mr,
        moduleNameEn: row.module_name_en,
        description: row.description || row.description_mr || row.description_en,
        descriptionMr: row.description_mr,
        descriptionEn: row.description_en,
      }));
    } catch (err) {
      console.warn('Supabase fetch curriculum sessions error (falling back to shared master):', err);
      return null;
    }
  },

  // ============================================================================
  // SCHOOL DOCUMENTS (शाळा कागदपत्रे - मुख्याध्यापक विनंती पत्र, सही व शिक्का)
  // ============================================================================
  async getAllSchoolDocumentsSummary(): Promise<SchoolDocument[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('school_documents')
        .select('id, school_id, financial_year, document_type, title, file_size_bytes, uploaded_by, uploaded_at')
        .order('uploaded_at', { ascending: false });

      if (error) {
        console.warn('Supabase fetch all school_documents summary error:', error);
        return null;
      }

      return (data || []).map((d: any) => ({
        id: d.id,
        schoolId: d.school_id,
        financialYear: d.financial_year,
        documentType: d.document_type,
        title: d.title,
        fileUrl: '',
        fileSizeBytes: d.file_size_bytes,
        uploadedBy: d.uploaded_by,
        uploadedAt: d.uploaded_at,
      }));
    } catch (err) {
      console.warn('Supabase getAllSchoolDocumentsSummary error:', err);
      return null;
    }
  },

  async getSchoolDocuments(schoolId: string): Promise<SchoolDocument[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('school_documents')
        .select('*')
        .eq('school_id', schoolId)
        .order('uploaded_at', { ascending: false });

      if (error) {
        console.warn('Supabase fetch school_documents error:', error);
        return null;
      }

      return (data || [])
        .filter((d: any) => isSafeMediaUrl(d.file_url))
        .map((d: any) => ({
          id: d.id,
          schoolId: d.school_id,
          financialYear: d.financial_year,
          documentType: d.document_type,
          title: d.title,
          fileUrl: d.file_url,
          fileSizeBytes: d.file_size_bytes,
          uploadedBy: d.uploaded_by,
          uploadedAt: d.uploaded_at,
        }));
    } catch (err) {
      console.warn('Supabase getSchoolDocuments error:', err);
      return null;
    }
  },

  async saveSchoolDocument(doc: {
    schoolId: string;
    financialYear?: string;
    documentType: 'REQUEST_LETTER' | 'STAMPED_COMPLETION_SHEET' | 'OTHER';
    title: string;
    fileUrl: string;
    fileSizeBytes?: number;
    uploadedBy?: string;
  }): Promise<SchoolDocument | null> {
    if (!supabase) return null;
    if (!isSafeMediaUrl(doc.fileUrl)) {
      console.warn('Rejected unsafe document payload URL');
      return null;
    }
    try {
      // First delete existing doc of same type for this school
      await supabase
        .from('school_documents')
        .delete()
        .eq('school_id', doc.schoolId)
        .eq('document_type', doc.documentType);

      const { data, error } = await supabase
        .from('school_documents')
        .insert({
          school_id: doc.schoolId,
          financial_year: doc.financialYear || getCurrentFinancialYear(),
          document_type: doc.documentType,
          title: doc.title,
          file_url: doc.fileUrl,
          file_size_bytes: doc.fileSizeBytes || null,
          uploaded_by: doc.uploadedBy || null,
        })
        .select()
        .single();

      if (error) {
        console.warn('Supabase saveSchoolDocument error:', error);
        return null;
      }

      return {
        id: data.id,
        schoolId: data.school_id,
        financialYear: data.financial_year,
        documentType: data.document_type,
        title: data.title,
        fileUrl: data.file_url,
        fileSizeBytes: data.file_size_bytes,
        uploadedBy: data.uploaded_by,
        uploadedAt: data.uploaded_at,
      };
    } catch (err) {
      console.warn('Supabase saveSchoolDocument exception:', err);
      return null;
    }
  },

  async deleteSchoolDocument(schoolId: string, documentType: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase
        .from('school_documents')
        .delete()
        .eq('school_id', schoolId)
        .eq('document_type', documentType);
      return !error;
    } catch (err) {
      console.warn('Supabase deleteSchoolDocument exception:', err);
      return false;
    }
  },

  // ============================================================================
  // ADMIN BUNDLE AUDITS (गठ्ठा पडताळणी व पेमेंट मंजुरी)
  // ============================================================================
  async getBundleAudits(): Promise<BundleAuditRecord[] | null> {
    if (!supabase || bundleAuditsTableMissing) return [];
    try {
      const { data, error } = await supabase
        .from('bundle_audits')
        .select('*')
        .order('updated_at', { ascending: false });

      if (error) {
        // Gracefully ignore missing table until optional SQL migration is run
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          error.message?.includes('does not exist') ||
          error.message?.includes('schema cache')
        ) {
          bundleAuditsTableMissing = true;
          return [];
        }
        throw error;
      }

      return (data || []).map((row: any) => ({
        id: row.id,
        schoolId: row.school_id,
        financialYear: row.financial_year || getCurrentFinancialYear(),
        standard: row.standard || 'ALL',
        division: row.division || 'ALL',
        parentMeetingDone: Boolean(row.parent_meeting_done),
        spotCheckedStudentIds: Array.isArray(row.spot_checked_student_ids)
          ? row.spot_checked_student_ids
          : [],
        status: row.status || 'PENDING',
        remarks: row.remarks || '',
        checkedById: row.checked_by || undefined,
        checkedByName: row.checked_by_name || undefined,
        checkedAt: row.checked_at || undefined,
      }));
    } catch (err) {
      console.warn('Supabase fetch bundle audits note:', err);
      return [];
    }
  },

  async upsertBundleAudit(audit: Omit<BundleAuditRecord, 'id'>): Promise<BundleAuditRecord | null> {
    if (!supabase) return null;
    try {
      const fy = audit.financialYear || getCurrentFinancialYear();
      const { data, error } = await supabase
        .from('bundle_audits')
        .upsert(
          {
            school_id: audit.schoolId,
            financial_year: fy,
            standard: audit.standard || 'ALL',
            division: audit.division || 'ALL',
            parent_meeting_done: audit.parentMeetingDone,
            spot_checked_student_ids: audit.spotCheckedStudentIds || [],
            status: audit.status,
            remarks: audit.remarks || '',
            checked_by: isValidUuid(audit.checkedById) ? audit.checkedById : null,
            checked_by_name: audit.checkedByName || null,
            checked_at: audit.checkedAt || new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'school_id,financial_year,standard,division' }
        )
        .select()
        .single();

      if (error) throw error;
      return {
        id: data.id,
        schoolId: data.school_id,
        financialYear: data.financial_year,
        standard: data.standard,
        division: data.division,
        parentMeetingDone: Boolean(data.parent_meeting_done),
        spotCheckedStudentIds: Array.isArray(data.spot_checked_student_ids)
          ? data.spot_checked_student_ids
          : [],
        status: data.status,
        remarks: data.remarks || '',
        checkedById: data.checked_by || undefined,
        checkedByName: data.checked_by_name || undefined,
        checkedAt: data.checked_at || undefined,
      };
    } catch (err) {
      console.warn('Supabase upsert bundle audit note:', err);
      return null;
    }
  },
};
