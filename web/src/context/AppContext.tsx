import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  School,
  Student,
  UserProfile,
  StudentAssessmentPair,
  SessionLog,
  DashboardStats,
  Question,
  PaperType,
  AssessmentRecord,
  Organization,
  CurriculumModule,
  CurriculumSession,
  SchoolDocument,
  BundleAuditRecord,
  CURRICULUM_MODULES,
  ALL_25_SESSIONS,
  formatRowsForExcelExport,
  calculateAssessmentScore,
} from '@saiyam/shared';
import { apiService } from '../lib/api';
import { getCurrentFinancialYear, getAvailableFinancialYears } from '../lib/formatters';
import { clearSupabaseAuthStorage, isValidUuid, normalizeOrgCode } from '../lib/security';
import { getScopedSchoolsForUser } from '../lib/userGuards';
import { INITIAL_QUESTIONS } from '@saiyam/shared';

const safeSetLocalStorage = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`LocalStorage quota reached for "${key}", clearing stale cache entry:`, err);
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore cleanup error
    }
  }
};

interface AppContextType {
  isLoggedIn: boolean;
  login: (user: UserProfile) => Promise<void>;
  logout: () => void;
  currentUser: UserProfile;
  users: UserProfile[];
  refreshProfiles: () => Promise<UserProfile[]>;
  refreshData: () => Promise<void>;
  isSyncing: boolean;
  backendSyncError: string | null;
  addUser: (userData: Omit<UserProfile, 'id' | 'createdAt'>) => UserProfile;
  updateUser: (id: string, updates: Partial<UserProfile>) => void;
  deleteUser: (id: string) => Promise<{ ok: boolean; error?: string }>;
  assignTrainerToSchool: (schoolId: string, trainerId: string) => void;
  deleteSchool: (schoolId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteAssessmentsByScope: (params: {
    schoolId: string;
    paperType: PaperType | 'ALL';
    phase: 'PRE' | 'POST' | 'BOTH';
    standard?: string;
    division?: string;
    financialYear?: string;
  }) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  financialYear: string;
  setFinancialYear: (fy: string) => void;
  availableFinancialYears: string[];
  language: 'mr' | 'en';
  setLanguage: (lang: 'mr' | 'en') => void;
  organizations: Organization[];
  addOrganization: (orgData: Omit<Organization, 'id' | 'createdAt' | 'isActive'>) => Organization;
  updateOrganization: (id: string, orgData: Partial<Organization>) => void;
  deleteOrganization: (id: string) => Promise<{ ok: boolean; error?: string }>;
  selectedOrgFilter: string;
  setSelectedOrgFilter: (orgCode: string) => void;
  schools: School[];
  selectedSchool: School | null;
  setSelectedSchool: (school: School | null) => void;
  addSchool: (
    schoolData: Omit<School, 'id' | 'createdAt'>
  ) => Promise<{ ok: boolean; school?: School; error?: string }>;
  students: Student[];
  addStudent: (studentData: Omit<Student, 'id' | 'createdAt'>) => Student;
  updateStudent: (id: string, updates: Partial<Student>) => void;
  deleteStudent: (id: string) => void;
  assessmentPairs: StudentAssessmentPair[];
  saveAssessmentSubmission: (
    studentId: string,
    paperType: PaperType,
    phase: 'PRE' | 'POST',
    responses: { questionId: string; questionNumber: number; selectedOptionCode?: string }[]
  ) => void;
  sessionLogs: SessionLog[];
  saveSessionLog: (logData: Omit<SessionLog, 'id' | 'createdAt'>) => Promise<{ ok: boolean; error?: string }>;
  dashboardStats: DashboardStats;
  exportToExcel: (schoolId?: string) => void;
  questions: Question[];
  curriculumModules: CurriculumModule[];
  curriculumSessions: CurriculumSession[];
  schoolDocuments: SchoolDocument[];
  syncSchoolDocument: (doc: SchoolDocument) => void;
  removeSchoolDocumentLocal: (schoolId: string, docType: string) => void;
  bundleAudits: BundleAuditRecord[];
  saveBundleAudit: (auditData: Omit<BundleAuditRecord, 'id'>) => void;
}

// Ensure singleton Context across Vite HMR updates to prevent "useApp must be used within an AppProvider"
const CONTEXT_KEY = '__SAIYAM_APP_CONTEXT__';
const AppContext =
  ((globalThis as any)[CONTEXT_KEY] as React.Context<AppContextType | undefined>) ||
  (((globalThis as any)[CONTEXT_KEY] = createContext<AppContextType | undefined>(undefined)));

// Aggressive sanitization of browser storage to purge all obsolete caches & past mocks
const purgeObsoleteStorage = () => {
  try {
    const keys = Object.keys(localStorage);
    for (const key of keys) {
      if (key.startsWith('saiyam_')) {
        const val = localStorage.getItem(key) || '';
        const isAllowedVersionedKey = key.endsWith('_v10') || key === 'saiyam_fy_selected_v1';
        // Preserve active v10 session keys & saved FY selection; purge only obsolete keys or legacy mock names
        if (
          !isAllowedVersionedKey ||
          val.includes('Kadolkar') ||
          val.includes('Anagha') ||
          val.includes('u-trainer-trst') ||
          val.includes('u-field-trainer')
        ) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // ignore
  }
};
purgeObsoleteStorage();

// Safe JSON localStorage reader (only hydrates cache when an active session flag is present)
const readCachedSessionArray = <T,>(key: string): T[] => {
  if (localStorage.getItem('saiyam_logged_in_v10') !== 'true') return [];
  const saved = localStorage.getItem(key);
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const SESSION_DATA_KEYS = [
  'saiyam_logged_in_v10',
  'saiyam_user_v10',
  'saiyam_schools_v10',
  'saiyam_students_v10',
  'saiyam_assessment_pairs_v10',
  'saiyam_session_logs_v10',
  'saiyam_organizations_v10',
  'saiyam_users_v10',
  'saiyam_selected_school_v10',
  'saiyam_bundle_audits_v10',
];

const purgeSessionStorageKeys = () => {
  for (const key of SESSION_DATA_KEYS) {
    localStorage.removeItem(key);
  }
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<UserProfile[]>(() => {
    const saved = localStorage.getItem('saiyam_users_v10');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch { }
    }
    return [];
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    return localStorage.getItem('saiyam_logged_in_v10') === 'true';
  });

  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    const isLogged = localStorage.getItem('saiyam_logged_in_v10') === 'true';
    if (isLogged) {
      const saved = localStorage.getItem('saiyam_user_v10');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed?.id) return parsed;
        } catch { }
      }
    }
    return {
      id: '',
      fullName: '',
      email: '',
      role: undefined,
      isActive: false,
      createdAt: '',
    };
  });

  const isSigningOutRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [backendSyncError, setBackendSyncError] = useState<string | null>(null);

  const currentDefaultFY = getCurrentFinancialYear();
  const [financialYear, setFinancialYear] = useState<string>(currentDefaultFY);

  const [language, setLanguage] = useState<'mr' | 'en'>(() => {
    return (localStorage.getItem('saiyam_lang_v10') as 'mr' | 'en') || 'en';
  });

  useEffect(() => {
    localStorage.setItem('saiyam_lang_v10', language);
  }, [language]);
  const [organizations, setOrganizations] = useState<Organization[]>(() => {
    const saved = localStorage.getItem('saiyam_organizations_v10');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch { }
    }
    return [];
  });
  const [selectedOrgFilter, setSelectedOrgFilter] = useState<string>('ALL');

  const [schools, setSchools] = useState<School[]>(() => {
    const saved = localStorage.getItem('saiyam_schools_v10');
    return saved ? JSON.parse(saved) : [];
  });

  const [selectedSchool, setSelectedSchool] = useState<School | null>(() => {
    if (localStorage.getItem('saiyam_logged_in_v10') !== 'true') return null;
    const saved = localStorage.getItem('saiyam_selected_school_v10');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });

  // Auto-select first school if none is active but schools exist
  useEffect(() => {
    if (!selectedSchool && schools.length > 0) {
      queueMicrotask(() => setSelectedSchool(schools[0]));
    }
  }, [schools, selectedSchool]);

  const [students, setStudents] = useState<Student[]>(() => {
    const saved = localStorage.getItem('saiyam_students_v10');
    return saved ? JSON.parse(saved) : [];
  });

  const [assessmentPairs, setAssessmentPairs] = useState<StudentAssessmentPair[]>(() => {
    const saved = localStorage.getItem('saiyam_assessment_pairs_v10');
    return saved ? JSON.parse(saved) : [];
  });

  const [sessionLogs, setSessionLogs] = useState<SessionLog[]>(() => {
    const saved = localStorage.getItem('saiyam_session_logs_v10');
    return saved ? JSON.parse(saved) : [];
  });

  const [questions, setQuestions] = useState<Question[]>(INITIAL_QUESTIONS);
  const [curriculumModules, setCurriculumModules] = useState<CurriculumModule[]>(CURRICULUM_MODULES);
  const [curriculumSessions, setCurriculumSessions] = useState<CurriculumSession[]>(ALL_25_SESSIONS);
  const [schoolDocuments, setSchoolDocuments] = useState<SchoolDocument[]>([]);
  const [bundleAudits, setBundleAudits] = useState<BundleAuditRecord[]>(() =>
    readCachedSessionArray<BundleAuditRecord>('saiyam_bundle_audits_v10')
  );

  const clearLocalSessionState = useCallback(() => {
    setIsLoggedIn(false);
    setIsSyncing(false);
    setBackendSyncError(null);
    purgeSessionStorageKeys();
    setUsers([]);
    setOrganizations([]);
    setSchools([]);
    setStudents([]);
    setAssessmentPairs([]);
    setSessionLogs([]);
    setSchoolDocuments([]);
    setBundleAudits([]);
    setSelectedSchool(null);
    setCurrentUser({
      id: '',
      fullName: '',
      email: '',
      role: undefined,
      isActive: false,
      createdAt: '',
    });
  }, []);

  const logout = async () => {
    isSigningOutRef.current = true;
    clearLocalSessionState();
    clearSupabaseAuthStorage();
    try {
      if (apiService.isConnected()) {
        await apiService.signOut();
      }
    } catch {
      // ignore network error; local session & auth storage are already purged
    } finally {
      clearSupabaseAuthStorage();
      isSigningOutRef.current = false;
    }
  };

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_bundle_audits_v10', JSON.stringify(bundleAudits));
  }, [bundleAudits, isLoggedIn]);

  const syncSchoolDocument = useCallback((doc: SchoolDocument) => {
    setSchoolDocuments((prev) => [
      ...prev.filter((d) => !(d.schoolId === doc.schoolId && d.documentType === doc.documentType)),
      doc,
    ]);
  }, []);

  const removeSchoolDocumentLocal = useCallback((schoolId: string, docType: string) => {
    setSchoolDocuments((prev) =>
      prev.filter((d) => !(d.schoolId === schoolId && d.documentType === docType))
    );
  }, []);

  const availableFinancialYears = useMemo(
    () =>
      getAvailableFinancialYears([
        ...schools.map((s) => s.financialYear),
        ...students.map((st) => st.financialYear),
        ...sessionLogs.map((l) => l.financialYear),
        ...users.map((u) => u.financialYear),
      ]),
    [schools, students, sessionLogs, users]
  );

  // Field Trainers are strictly locked to their assigned Financial Year (defaults to current FY)
  // so they can never accidentally enter data into the wrong year.
  const isFieldTrainerAccount =
    currentUser.role === 'FIELD_TRAINER' || currentUser.role === 'HEAD_TRAINER';
  const effectiveFinancialYear = isFieldTrainerAccount
    ? currentUser.financialYear || currentDefaultFY
    : financialYear;
  const handleSetFinancialYear = useCallback(
    (fy: string) => {
      if (!isFieldTrainerAccount) {
        setFinancialYear(fy);
      }
    },
    [isFieldTrainerAccount]
  );

  // Active write FY (never write 'ALL' onto a concrete database record)
  const activeWriteFY =
    effectiveFinancialYear === 'ALL' ? currentDefaultFY : effectiveFinancialYear;

  const hydrationInFlightRef = useRef<Promise<void> | null>(null);

  // Auto-hydrate from Supabase PostgreSQL backend
  const hydrateFromBackend = useCallback(async () => {
    if (isSigningOutRef.current) return;
    if (!apiService.isConnected()) {
      setBackendSyncError('Supabase connection is not configured in this build.');
      return;
    }
    if (hydrationInFlightRef.current) {
      return hydrationInFlightRef.current;
    }

    const run = (async () => {
      setIsSyncing(true);
      setBackendSyncError(null);
      try {
        // 1. Authenticate & cryptographically verify active session with Supabase Auth
        const activeAuthUser = await apiService.getCurrentSessionUser();
        if (isSigningOutRef.current) return;
        if (!activeAuthUser) {
          clearLocalSessionState();
          return;
        }

        setCurrentUser(activeAuthUser);
        setIsLoggedIn(true);
        safeSetLocalStorage('saiyam_logged_in_v10', 'true');
        safeSetLocalStorage('saiyam_user_v10', JSON.stringify(activeAuthUser));

        // Stage 1A + Stage 1B launch in parallel; Stage 1A (orgs, schools, profiles) applies
        // immediately (~200ms) so schools & dashboard shell render without waiting on session logs or assessments.
        const stage1APromise = Promise.all([
          apiService.getOrganizations(),
          apiService.getSchools(),
          apiService.getProfiles(),
        ]);

        const stage1BPromise = Promise.all([
          apiService.getSessionLogs(undefined, false),
          apiService.getAllSchoolDocumentsSummary(),
          apiService.getCurriculumModules(),
          apiService.getCurriculumSessions(),
          apiService.getQuestions(),
          apiService.getBundleAudits(),
        ]);

        const [backendOrgs, backendSchools, backendProfiles] = await stage1APromise;

        if (isSigningOutRef.current) return;

        const failedFeeds: string[] = [];
        if (backendOrgs === null) failedFeeds.push('organizations');
        if (backendSchools === null) failedFeeds.push('schools');
        if (backendProfiles === null) failedFeeds.push('profiles');

        if (backendProfiles !== null) {
          setUsers(backendProfiles);
        }

        if (backendOrgs !== null) {
          setOrganizations(backendOrgs);
        }

        // Resolve active user profile synchronously so Stage 2 can scope queries strictly to this user's schools
        const enrichUserProfile = (prev: UserProfile): UserProfile => {
          const matchedProfile = (backendProfiles || []).find(
            (u) => u.id === prev.id || u.email.toLowerCase() === prev.email.toLowerCase()
          );
          const baseUser = matchedProfile || prev;
          const orgList = backendOrgs || [];
          const matchedOrg = orgList.find(
            (o) =>
              (baseUser.organizationId && o.id === baseUser.organizationId) ||
              (baseUser.organizationCode &&
                normalizeOrgCode(o.code) === normalizeOrgCode(baseUser.organizationCode)) ||
              o.coordinatorUserId === baseUser.id ||
              (baseUser.authUserId && o.coordinatorUserId === baseUser.authUserId) ||
              (o.coordinatorEmail &&
                baseUser.email &&
                o.coordinatorEmail.trim().toLowerCase() === baseUser.email.trim().toLowerCase())
          );

          if (matchedOrg) {
            return {
              ...baseUser,
              organizationId: baseUser.organizationId || matchedOrg.id,
              organizationCode: baseUser.organizationCode
                ? normalizeOrgCode(baseUser.organizationCode)
                : normalizeOrgCode(matchedOrg.code),
            };
          }
          return baseUser.organizationCode
            ? { ...baseUser, organizationCode: normalizeOrgCode(baseUser.organizationCode) }
            : baseUser;
        };

        const resolvedUser = enrichUserProfile(activeAuthUser);
        setCurrentUser((prev) => (prev && prev.id ? enrichUserProfile(prev) : resolvedUser));

        const resolveSchoolsWithLogs = (schoolsList: School[], logsList: SessionLog[]): School[] =>
          schoolsList.map((s) => {
            const schoolLogs = logsList.filter((l) => l.schoolId === s.id);
            const dynamicSessionsCount = new Set(schoolLogs.map((l) => l.sessionNumber)).size;
            const updated = {
              ...s,
              completedSessionsCount: dynamicSessionsCount,
            };
            if (!s.assignedTrainerId) {
              const matchedByName = (backendProfiles || []).find(
                (p) => p.role === 'FIELD_TRAINER' && p.fullName?.trim().toLowerCase() === (s.assignedTrainerName || '').trim().toLowerCase()
              );
              if (matchedByName) {
                return {
                  ...updated,
                  assignedTrainerId: matchedByName.id,
                  assignedTrainerName: matchedByName.fullName,
                };
              }
              const orgTrainers = (backendProfiles || []).filter(
                (p) => p.role === 'FIELD_TRAINER' && (!s.organizationCode || p.organizationCode === s.organizationCode)
              );
              if (orgTrainers.length === 1) {
                return {
                  ...updated,
                  assignedTrainerId: orgTrainers[0].id,
                  assignedTrainerName: orgTrainers[0].fullName,
                };
              }
            } else if (!s.assignedTrainerName) {
              const tr = (backendProfiles || []).find((p) => p.id === s.assignedTrainerId);
              if (tr) {
                return { ...updated, assignedTrainerName: tr.fullName };
              }
            }
            return updated;
          });

        let resolvedSchools: School[] = [];
        if (backendSchools !== null) {
          resolvedSchools = resolveSchoolsWithLogs(backendSchools, []);
          setSchools(resolvedSchools);
          if (resolvedSchools.length === 0) {
            setSelectedSchool(null);
          } else {
            setSelectedSchool((prev) => {
              if (!prev) return resolvedSchools[0];
              const matched = resolvedSchools.find(
                (s) =>
                  s.id === prev.id ||
                  s.name.trim().toLowerCase() === prev.name.trim().toLowerCase()
              );
              return matched || resolvedSchools[0];
            });
          }
        }

        // Stage 1B: Apply lightweight session logs (without base64 photo URLs), docs, and curriculum
        const [
          backendLogs,
          backendSchoolDocs,
          backendModules,
          backendSessions,
          backendQuestions,
          backendBundleAudits,
        ] = await stage1BPromise;

        if (isSigningOutRef.current) return;

        if (backendLogs === null) failedFeeds.push('session_logs');
        if (backendSchoolDocs === null) failedFeeds.push('school_documents');

        if (backendLogs !== null) {
          setSessionLogs(backendLogs);
          if (backendSchools !== null) {
            resolvedSchools = resolveSchoolsWithLogs(backendSchools, backendLogs);
            setSchools(resolvedSchools);
          }
        }

        if (backendSchoolDocs !== null) {
          setSchoolDocuments(backendSchoolDocs);
        }

        if (backendModules && backendModules.length > 0) {
          setCurriculumModules(backendModules);
        }

        if (backendSessions && backendSessions.length > 0) {
          setCurriculumSessions(backendSessions);
        }

        if (backendQuestions && backendQuestions.length > 0) {
          setQuestions(backendQuestions);
        }

        if (backendBundleAudits && backendBundleAudits.length > 0) {
          setBundleAudits(backendBundleAudits);
        }

        // Stage 2: Fetch students & assessments scoped strictly to this user's role/schools
        // (Field Trainers & Coordinators only download their own assigned/org schools instead of 4,000+ rows).
        let backendStudents: Student[] | null = null;
        let backendAssessments: Awaited<ReturnType<typeof apiService.getAllAssessmentsWithResponses>> = null;

        if (resolvedUser.role === 'TRUST_ADMIN') {
          [backendStudents, backendAssessments] = await Promise.all([
            apiService.getAllStudents(),
            apiService.getAllAssessmentsWithResponses(),
          ]);
        } else {
          const scopedSchoolIds = getScopedSchoolsForUser(
            resolvedSchools,
            resolvedUser,
            backendOrgs || []
          ).map((s) => s.id);
          backendStudents = await apiService.getStudentsBySchoolIds(scopedSchoolIds);
          if (backendStudents !== null) {
            const scopedStudentIds = backendStudents.map((st) => st.id);
            backendAssessments = await apiService.getAssessmentsByStudentIds(scopedStudentIds);
          }
        }

        if (isSigningOutRef.current) return;

        if (backendStudents === null) failedFeeds.push('students');
        if (backendAssessments === null) failedFeeds.push('assessments');

        if (failedFeeds.length > 0) {
          setBackendSyncError(
            `Could not load live database records (${failedFeeds.join(', ')}). Check internet connectivity or Supabase RLS policies.`
          );
        }

        if (backendStudents !== null) {
        setStudents(backendStudents);

        // Reconstruct assessment pairs in O(N) using Map lookups (avoids O(N*M) UI thread stalls)
        const assessmentsList = backendAssessments || [];
        const assessmentByKey = new Map<string, (typeof assessmentsList)[number]>();
        for (const a of assessmentsList) {
          assessmentByKey.set(`${a.studentId}|${a.paperType}|${a.phase}`, a);
        }
        const schoolNameById = new Map<string, string>(
          (backendSchools || []).map((s) => [s.id, s.name])
        );
        const questionNumById = new Map<string, number>(
          (backendQuestions || []).map((bq) => [bq.id, bq.questionNumber])
        );

        const allPairs: StudentAssessmentPair[] = [];

        backendStudents.forEach((student) => {
          (['MKMH', 'MMAT', 'ERT'] as PaperType[]).forEach((pType) => {
            const preRec = assessmentByKey.get(`${student.id}|${pType}|PRE`);
            const postRec = assessmentByKey.get(`${student.id}|${pType}|POST`);

            const preTest: AssessmentRecord | undefined = preRec
              ? {
                id: preRec.id,
                studentId: preRec.studentId,
                studentName: student.fullName,
                bundleSequenceNo: student.bundleSequenceNo,
                paperType: preRec.paperType,
                phase: 'PRE',
                totalQuestions: preRec.totalQuestions,
                answeredCount: preRec.answeredCount,
                correctCount: preRec.correctCount,
                scorePercentage: preRec.scorePercentage,
                completedAt: preRec.completedAt,
                responses: preRec.responses.map((r, idx) => ({
                  questionId: r.questionId,
                  questionNumber: questionNumById.get(r.questionId) || idx + 1,
                  selectedOptionCode: r.selectedOptionCode,
                  isCorrect: r.isCorrect,
                  pointsAwarded: r.pointsAwarded,
                })),
              }
              : undefined;

            const postTest: AssessmentRecord | undefined = postRec
              ? {
                id: postRec.id,
                studentId: postRec.studentId,
                studentName: student.fullName,
                bundleSequenceNo: student.bundleSequenceNo,
                paperType: postRec.paperType,
                phase: 'POST',
                totalQuestions: postRec.totalQuestions,
                answeredCount: postRec.answeredCount,
                correctCount: postRec.correctCount,
                scorePercentage: postRec.scorePercentage,
                completedAt: postRec.completedAt,
                responses: postRec.responses.map((r, idx) => ({
                  questionId: r.questionId,
                  questionNumber: questionNumById.get(r.questionId) || idx + 1,
                  selectedOptionCode: r.selectedOptionCode,
                  isCorrect: r.isCorrect,
                  pointsAwarded: r.pointsAwarded,
                })),
              }
              : undefined;

            let delta: number | undefined = undefined;
            let pct: number | undefined = undefined;
            let status: StudentAssessmentPair['status'] = 'PENDING_PRE';

            if (preTest && postTest) {
              status = 'ALL_COMPLETED';
              delta = Number((postTest.scorePercentage - preTest.scorePercentage).toFixed(2));
              pct =
                preTest.scorePercentage > 0
                  ? Number(
                    (((postTest.scorePercentage - preTest.scorePercentage) /
                      preTest.scorePercentage) *
                      100).toFixed(2)
                  )
                  : postTest.scorePercentage;
            } else if (preTest) {
              status = 'PRE_COMPLETED';
            }

            allPairs.push({
              studentId: student.id,
              schoolId: student.schoolId,
              schoolName: schoolNameById.get(student.schoolId),
              financialYear: student.financialYear,
              studentName: student.fullName,
              bundleSequenceNo: student.bundleSequenceNo,
              gender: student.gender,
              standard: student.standard,
              division: student.division,
              paperType: pType,
              preTest,
              postTest,
              improvementDelta: delta,
              improvementPercentage: pct,
              status,
            });
          });
        });

        setAssessmentPairs(allPairs);
      }

        if (backendModules && backendModules.length > 0) {
          setCurriculumModules(backendModules);
        }

        if (backendSessions && backendSessions.length > 0) {
          setCurriculumSessions(backendSessions);
        }

        if (backendQuestions && backendQuestions.length > 0) {
          setQuestions(backendQuestions);
        }

        if (backendBundleAudits && backendBundleAudits.length > 0) {
          setBundleAudits(backendBundleAudits);
        }
      } catch (err: any) {
        console.warn('Hydration from Supabase error:', err);
        setBackendSyncError(err?.message || 'Unable to sync live data from Supabase.');
      } finally {
        setIsSyncing(false);
        hydrationInFlightRef.current = null;
      }
    })();

    hydrationInFlightRef.current = run;
    return run;
  }, [clearLocalSessionState]);

  // Hydrate once on initial app mount (login() explicitly triggers hydration on sign-in)
  useEffect(() => {
    void Promise.resolve().then(() => hydrateFromBackend());
  }, [hydrateFromBackend]);

  // Login handler: sets user and immediately awaits full backend hydration
  const login = async (user: UserProfile) => {
    isSigningOutRef.current = false;
    setCurrentUser(user);
    setIsLoggedIn(true);
    safeSetLocalStorage('saiyam_logged_in_v10', 'true');
    safeSetLocalStorage('saiyam_user_v10', JSON.stringify(user));
    await hydrateFromBackend();
  };

  // Sync state to versioned local storage (v10) only while authenticated
  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_user_v10', JSON.stringify(currentUser));
  }, [currentUser, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_schools_v10', JSON.stringify(schools));
  }, [schools, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_selected_school_v10', JSON.stringify(selectedSchool));
  }, [selectedSchool, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_students_v10', JSON.stringify(students));
  }, [students, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    // Strip per-question responses arrays from localStorage cache to stay well under 5 MB quota
    const compactPairs = assessmentPairs.map((pair) => ({
      ...pair,
      preTest: pair.preTest ? { ...pair.preTest, responses: [] } : undefined,
      postTest: pair.postTest ? { ...pair.postTest, responses: [] } : undefined,
    }));
    safeSetLocalStorage('saiyam_assessment_pairs_v10', JSON.stringify(compactPairs));
  }, [assessmentPairs, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    // Strip inline base64 data URLs from localStorage cache
    const compactLogs = sessionLogs.map((log) => ({
      ...log,
      media: (log.media || []).filter((m) => !m.fileUrl?.startsWith('data:')),
    }));
    safeSetLocalStorage('saiyam_session_logs_v10', JSON.stringify(compactLogs));
  }, [sessionLogs, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_organizations_v10', JSON.stringify(organizations));
  }, [organizations, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    safeSetLocalStorage('saiyam_users_v10', JSON.stringify(users));
  }, [users, isLoggedIn]);

  const refreshProfiles = async (): Promise<UserProfile[]> => {
    if (!apiService.isConnected()) return users;
    try {
      const backendProfiles = await apiService.getProfiles();
      if (backendProfiles !== null) {
        setUsers(backendProfiles);
        setCurrentUser((prev) => {
          if (!prev || !prev.id) return prev;
          const matched = backendProfiles.find(
            (u) => u.id === prev.id || u.email.toLowerCase() === prev.email.toLowerCase()
          );
          return matched || prev;
        });
        return backendProfiles;
      }
    } catch (e) {
      console.warn('Error refreshing profiles:', e);
    }
    return users;
  };

  const addUser = (userData: Omit<UserProfile, 'id' | 'createdAt'>): UserProfile => {
    const newUser: UserProfile = {
      ...userData,
      id: `user-${Date.now()}`,
      createdAt: new Date().toISOString().split('T')[0],
      isActive: true,
    };
    if (currentUser.role !== 'TRUST_ADMIN') return newUser;
    setUsers((prev) => [...prev, newUser]);
    return newUser;
  };

  const updateUser = (id: string, updates: Partial<UserProfile>) => {
    if (currentUser.role !== 'TRUST_ADMIN') return;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const updated = { ...u, ...updates };
          if (currentUser.id === id) {
            setCurrentUser(updated);
          }
          return updated;
        }
        return u;
      })
    );

    if (apiService.isConnected()) {
      apiService.updateProfile(id, updates).catch((err) => {
        console.warn('Failed to sync updated profile to Supabase:', err);
      });
    }
  };

  const removeSchoolsFromLocalState = (removedSchoolIds: Set<string>) => {
    if (removedSchoolIds.size === 0) return;
    const removedStudentIds = new Set(
      students.filter((st) => removedSchoolIds.has(st.schoolId)).map((st) => st.id)
    );

    const remainingSchools = schools.filter((s) => !removedSchoolIds.has(s.id));
    setSchools(remainingSchools);
    setStudents((prev) => prev.filter((st) => !removedSchoolIds.has(st.schoolId)));
    setAssessmentPairs((prev) =>
      prev.filter(
        (p) =>
          !removedStudentIds.has(p.studentId) &&
          !(p.schoolId && removedSchoolIds.has(p.schoolId))
      )
    );
    setSessionLogs((prev) => prev.filter((l) => !removedSchoolIds.has(l.schoolId)));
    setSchoolDocuments((prev) => prev.filter((d) => !removedSchoolIds.has(d.schoolId)));
    setBundleAudits((prev) => prev.filter((a) => !removedSchoolIds.has(a.schoolId)));
    setSelectedSchool((prev) =>
      prev && removedSchoolIds.has(prev.id) ? remainingSchools[0] || null : prev
    );
  };

  const deleteUser = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser.role !== 'TRUST_ADMIN') {
      return { ok: false, error: 'Only Trust Admin can delete trainers.' };
    }
    const targetUser = users.find((u) => u.id === id);
    if (targetUser?.role === 'TRUST_ADMIN' || currentUser.id === id) {
      return { ok: false, error: 'Cannot delete a Trust Admin or signed-in account.' };
    }

    if (apiService.isConnected()) {
      const res = await apiService.deleteTrainerAndAllData(id, targetUser?.authUserId);
      if (!res.ok) {
        return { ok: false, error: res.error || 'Failed to delete trainer in Supabase.' };
      }
    }

    const targetIds = new Set(
      [id, targetUser?.authUserId].filter((v): v is string => Boolean(v))
    );
    const removedSchoolIds = new Set(
      schools
        .filter(
          (s) =>
            (s.assignedTrainerId && targetIds.has(s.assignedTrainerId)) ||
            (!s.assignedTrainerId &&
              targetUser?.fullName &&
              s.assignedTrainerName?.trim().toLowerCase() ===
              targetUser.fullName.trim().toLowerCase())
        )
        .map((s) => s.id)
    );

    removeSchoolsFromLocalState(removedSchoolIds);
    setUsers((prev) =>
      prev.filter((u) => u.id !== id && (!targetUser?.authUserId || u.authUserId !== targetUser.authUserId))
    );
    return { ok: true };
  };

  const deleteSchool = async (schoolId: string): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser.role !== 'TRUST_ADMIN') {
      return { ok: false, error: 'Only Trust Admin can delete schools.' };
    }
    if (apiService.isConnected() && !schoolId.startsWith('sch-')) {
      const ok = await apiService.deleteSchool(schoolId);
      if (!ok) {
        return { ok: false, error: 'Failed to delete school in Supabase.' };
      }
    }
    removeSchoolsFromLocalState(new Set([schoolId]));
    return { ok: true };
  };

  const deleteAssessmentsByScope = async (params: {
    schoolId: string;
    paperType: PaperType | 'ALL';
    phase: 'PRE' | 'POST' | 'BOTH';
    standard?: string;
    division?: string;
    financialYear?: string;
  }): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
    if (currentUser.role !== 'TRUST_ADMIN') {
      return { ok: false, deletedCount: 0, error: 'Only Trust Admin can delete paper assessments.' };
    }
    let deletedCount = 0;
    if (apiService.isConnected() && !params.schoolId.startsWith('sch-')) {
      const res = await apiService.deleteAssessmentsByScope(params);
      if (!res.ok) return res;
      deletedCount = res.deletedCount;
    }

    const matchingStudentIds = new Set(
      students
        .filter(
          (st) =>
            st.schoolId === params.schoolId &&
            (!params.financialYear ||
              params.financialYear === 'ALL' ||
              (st.financialYear || activeWriteFY) === params.financialYear) &&
            (!params.standard || st.standard === params.standard) &&
            (!params.division || st.division.toUpperCase() === params.division.toUpperCase())
        )
        .map((st) => st.id)
    );

    setAssessmentPairs((prev) =>
      prev
        .map((pair) => {
          if (
            (params.paperType !== 'ALL' && pair.paperType !== params.paperType) ||
            !matchingStudentIds.has(pair.studentId)
          ) {
            return pair;
          }
          const nextPre =
            params.phase === 'PRE' || params.phase === 'BOTH' ? undefined : pair.preTest;
          const nextPost =
            params.phase === 'POST' || params.phase === 'BOTH' ? undefined : pair.postTest;
          if (!nextPre && !nextPost) return null;
          return {
            ...pair,
            preTest: nextPre,
            postTest: nextPost,
            improvementDelta: undefined,
            improvementPercentage: undefined,
            status: nextPre ? 'PRE_COMPLETED' : 'PENDING_PRE',
          };
        })
        .filter((p): p is StudentAssessmentPair => p !== null)
    );

    return { ok: true, deletedCount };
  };

  const assignTrainerToSchool = (schoolId: string, trainerId: string) => {
    if (currentUser.role !== 'TRUST_ADMIN') return;
    const trainer = users.find((u) => u.id === trainerId);
    setSchools((prev) =>
      prev.map((s) => {
        if (s.id === schoolId) {
          return {
            ...s,
            assignedTrainerId: trainerId || undefined,
            assignedTrainerName: trainer ? trainer.fullName : undefined,
            organizationCode: trainer?.organizationCode || s.organizationCode,
          };
        }
        return s;
      })
    );

    if (apiService.isConnected()) {
      apiService
        .updateSchool(schoolId, {
          assignedTrainerId: trainerId || undefined,
          organizationCode: trainer?.organizationCode,
        })
        .catch((err) => {
          console.warn('Failed to sync school trainer assignment to Supabase:', err);
        });
    }
  };

  const addOrganization = (orgData: Omit<Organization, 'id' | 'createdAt' | 'isActive'>): Organization => {
    const tempId = `org-${Date.now()}`;
    const newOrg: Organization = {
      ...orgData,
      id: tempId,
      isActive: true,
      createdAt: new Date().toISOString().split('T')[0],
    };
    if (currentUser.role !== 'TRUST_ADMIN') return newOrg;
    setOrganizations((prev) => [...prev, newOrg]);

    // Asynchronously push to Supabase backend
    if (apiService.isConnected()) {
      apiService
        .createOrganization(orgData)
        .then((persistedOrg) => {
          if (persistedOrg) {
            setOrganizations((prev) =>
              prev.map((o) => (o.id === tempId ? persistedOrg : o))
            );
            const coordId = persistedOrg.coordinatorUserId || '';
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(coordId);
            if (isUuid) {
              updateUser(coordId, {
                role: 'ORG_COORDINATOR',
                organizationId: persistedOrg.id,
                organizationCode: persistedOrg.code,
              });
            }
          }
        })
        .catch((err) => {
          console.warn('Failed to sync new organization to Supabase:', err);
        });
    }

    return newOrg;
  };

  const updateOrganization = (id: string, orgData: Partial<Organization>) => {
    if (currentUser.role !== 'TRUST_ADMIN') return;
    setOrganizations((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ...orgData } : o))
    );
    if (apiService.isConnected()) {
      apiService.updateOrganization(id, orgData).catch((err) => {
        console.warn('Failed to update organization in Supabase:', err);
      });
    }
  };

  const deleteOrganization = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser.role !== 'TRUST_ADMIN') {
      return { ok: false, error: 'Only Trust Admin can delete organizations.' };
    }
    const targetOrg = organizations.find((o) => o.id === id);
    const targetCode = normalizeOrgCode(targetOrg?.code);
    if (targetCode === 'TRST_DIRECT') {
      return { ok: false, error: 'Cannot delete the primary TRUST Direct organization.' };
    }

    if (apiService.isConnected()) {
      const res = await apiService.deleteOrganization(id, targetOrg?.code);
      if (!res.ok) {
        return { ok: false, error: res.error || 'Failed to delete organization in Supabase.' };
      }
    }

    const orgTrainerIds = new Set<string>();
    users.forEach((u) => {
      if (u.role === 'TRUST_ADMIN') return;
      const matchesOrg =
        u.organizationId === id ||
        (Boolean(targetCode) && normalizeOrgCode(u.organizationCode) === targetCode);
      if (matchesOrg) {
        orgTrainerIds.add(u.id);
        if (u.authUserId) orgTrainerIds.add(u.authUserId);
      }
    });

    const removedSchoolIds = new Set(
      schools
        .filter(
          (s) =>
            s.organizationId === id ||
            (Boolean(targetCode) && normalizeOrgCode(s.organizationCode) === targetCode) ||
            (s.assignedTrainerId && orgTrainerIds.has(s.assignedTrainerId))
        )
        .map((s) => s.id)
    );

    removeSchoolsFromLocalState(removedSchoolIds);
    setUsers((prev) =>
      prev.filter(
        (u) =>
          u.role === 'TRUST_ADMIN' ||
          (!orgTrainerIds.has(u.id) && !(u.authUserId && orgTrainerIds.has(u.authUserId)))
      )
    );
    setOrganizations((prev) => prev.filter((o) => o.id !== id));
    return { ok: true };
  };

  const addSchool = async (
    schoolData: Omit<School, 'id' | 'createdAt'>
  ): Promise<{ ok: boolean; school?: School; error?: string }> => {
    const assignedTrainerId =
      schoolData.assignedTrainerId ||
      (currentUser.role === 'FIELD_TRAINER' ? currentUser.authUserId || currentUser.id : undefined);
    const assignedTrainerName =
      schoolData.assignedTrainerName || (currentUser.role === 'FIELD_TRAINER' ? currentUser.fullName : undefined);
    const resolvedOrgCode = normalizeOrgCode(schoolData.organizationCode || currentUser.organizationCode) || 'TRST_DIRECT';
    const matchedOrg = organizations.find((o) => normalizeOrgCode(o.code) === resolvedOrgCode);
    const resolvedSchoolData: Omit<School, 'id' | 'createdAt'> = {
      ...schoolData,
      assignedTrainerId,
      assignedTrainerName,
      organizationId: schoolData.organizationId || matchedOrg?.id || currentUser.organizationId,
      organizationCode: resolvedOrgCode,
    };

    const targetSchoolFY =
      resolvedSchoolData.financialYear && resolvedSchoolData.financialYear !== 'ALL'
        ? resolvedSchoolData.financialYear
        : activeWriteFY;

    if (!currentUser.role) {
      return { ok: false, error: 'Unauthorized: missing active role.' };
    }

    if (apiService.isConnected()) {
      const res = await apiService.createSchoolDetailed({
        ...resolvedSchoolData,
        financialYear: targetSchoolFY,
      });
      if (!res.school) {
        return {
          ok: false,
          error: res.error || 'Failed to save school to Supabase.',
        };
      }
      const finalSchool: School = {
        ...res.school,
        assignedTrainerId: res.school.assignedTrainerId || assignedTrainerId,
        assignedTrainerName: res.school.assignedTrainerName || assignedTrainerName,
        totalStudentsCount: 0,
        completedSessionsCount: 0,
      };
      setSchools((prev) => [finalSchool, ...prev]);
      setSelectedSchool(finalSchool);
      return { ok: true, school: finalSchool };
    }

    const newSchool: School = {
      ...resolvedSchoolData,
      financialYear: targetSchoolFY,
      id: `sch-${Date.now()}`,
      createdAt: new Date().toISOString().split('T')[0],
      totalStudentsCount: 0,
      completedSessionsCount: 0,
    };
    setSchools((prev) => [newSchool, ...prev]);
    setSelectedSchool(newSchool);
    return { ok: true, school: newSchool };
  };

  const addStudent = (studentData: Omit<Student, 'id' | 'createdAt'>): Student => {
    // Resolve real Supabase school UUID if current schoolId is temporary
    let resolvedSchoolId = studentData.schoolId;
    const currentSchool = schools.find(
      (s) =>
        s.id === studentData.schoolId ||
        s.name.trim().toLowerCase() === selectedSchool?.name?.trim().toLowerCase()
    );
    if (currentSchool && currentSchool.id && !currentSchool.id.startsWith('sch-')) {
      resolvedSchoolId = currentSchool.id;
    }

    const tempId = `st-${Date.now()}`;
    const targetStudentFY = studentData.financialYear || currentSchool?.financialYear || activeWriteFY;
    const newStudent: Student = {
      ...studentData,
      schoolId: resolvedSchoolId,
      financialYear: targetStudentFY,
      id: tempId,
      createdAt: new Date().toISOString().split('T')[0],
    };
    if (currentUser.role !== 'FIELD_TRAINER' && currentUser.role !== 'HEAD_TRAINER') {
      return newStudent;
    }
    setStudents((prev) => [...prev, newStudent]);
    setSchools((prev) =>
      prev.map((s) =>
        s.id === resolvedSchoolId
          ? { ...s, totalStudentsCount: (s.totalStudentsCount ?? 0) + 1 }
          : s
      )
    );
    setSelectedSchool((prev) =>
      prev && prev.id === resolvedSchoolId
        ? { ...prev, totalStudentsCount: (prev.totalStudentsCount ?? 0) + 1 }
        : prev
    );

    // Create initial pairs for all 3 papers (MKMH, MMAT, ERT)
    const newPairs: StudentAssessmentPair[] = (['MKMH', 'MMAT', 'ERT'] as PaperType[]).map((pType) => ({
      studentId: newStudent.id,
      financialYear: newStudent.financialYear,
      studentName: newStudent.fullName,
      bundleSequenceNo: newStudent.bundleSequenceNo,
      gender: newStudent.gender,
      standard: newStudent.standard,
      division: newStudent.division,
      paperType: pType,
      status: 'PENDING_PRE',
    }));

    setAssessmentPairs((prev) => [...prev, ...newPairs]);

    if (apiService.isConnected()) {
      apiService
        .createStudent({ ...studentData, schoolId: resolvedSchoolId, financialYear: targetStudentFY })
        .then((persistedStudent) => {
          if (persistedStudent) {
            setStudents((prev) =>
              prev.map((s) => (s.id === tempId ? persistedStudent : s))
            );
            setAssessmentPairs((prev) =>
              prev.map((p) =>
                p.studentId === tempId ? { ...p, studentId: persistedStudent.id } : p
              )
            );
          }
        })
        .catch((err) => {
          console.warn('Failed to sync student to Supabase:', err);
        });
    }

    return newStudent;
  };

  const updateStudent = (id: string, updates: Partial<Student>) => {
    if (currentUser.role !== 'FIELD_TRAINER' && currentUser.role !== 'HEAD_TRAINER') return;
    setStudents((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );

    // Sync student updates to assessment pairs
    setAssessmentPairs((prev) =>
      prev.map((pair) => {
        if (pair.studentId === id) {
          return {
            ...pair,
            studentName: updates.fullName || pair.studentName,
            bundleSequenceNo:
              updates.bundleSequenceNo !== undefined
                ? updates.bundleSequenceNo
                : pair.bundleSequenceNo,
            gender: updates.gender || pair.gender,
            standard: updates.standard || pair.standard,
            division: updates.division || pair.division,
          };
        }
        return pair;
      })
    );

    if (apiService.isConnected()) {
      apiService.updateStudent(id, updates).catch((err) => {
        console.warn('Failed to sync student update to Supabase:', err);
      });
    }
  };

  const deleteStudent = (id: string) => {
    if (currentUser.role !== 'FIELD_TRAINER' && currentUser.role !== 'HEAD_TRAINER') return;
    const targetStudent = students.find((s) => s.id === id);
    setStudents((prev) => prev.filter((s) => s.id !== id));
    setAssessmentPairs((prev) => prev.filter((p) => p.studentId !== id));
    if (targetStudent) {
      setSchools((prev) =>
        prev.map((s) =>
          s.id === targetStudent.schoolId
            ? { ...s, totalStudentsCount: Math.max(0, (s.totalStudentsCount ?? 1) - 1) }
            : s
        )
      );
      setSelectedSchool((prev) =>
        prev && prev.id === targetStudent.schoolId
          ? { ...prev, totalStudentsCount: Math.max(0, (prev.totalStudentsCount ?? 1) - 1) }
          : prev
      );
    }

    if (apiService.isConnected()) {
      apiService.deleteStudent(id).catch((err) => {
        console.warn('Failed to delete student in Supabase:', err);
      });
    }
  };

  const saveAssessmentSubmission = (
    studentId: string,
    paperType: PaperType,
    phase: 'PRE' | 'POST',
    responses: { questionId: string; questionNumber: number; selectedOptionCode?: string }[]
  ) => {
    if (currentUser.role !== 'FIELD_TRAINER' && currentUser.role !== 'HEAD_TRAINER') return;
    const paperQuestions = questions.filter((q) => q.paperType === paperType);

    // Compute score using Prorated Scoring Engine
    const scoreResult = calculateAssessmentScore(responses, paperQuestions);

    const assessmentRecord: AssessmentRecord = {
      id: `${phase.toLowerCase()}-${Date.now()}`,
      studentId,
      paperType,
      phase,
      totalQuestions: scoreResult.totalQuestions,
      answeredCount: scoreResult.answeredCount,
      correctCount: scoreResult.correctCount,
      scorePercentage: scoreResult.scorePercentage,
      completedAt: new Date().toISOString(),
      responses: responses.map((r) => {
        const q = paperQuestions.find((pq) => pq.id === r.questionId);
        const isCorrect = Boolean(q && q.correctOptionCode && q.correctOptionCode === r.selectedOptionCode);
        return { ...r, isCorrect };
      }),
    };

    setAssessmentPairs((prev) => {
      const student = students.find((s) => s.id === studentId);
      const existingIndex = prev.findIndex(
        (pair) => pair.studentId === studentId && pair.paperType === paperType
      );

      if (existingIndex >= 0) {
        return prev.map((pair, idx) => {
          if (idx === existingIndex) {
            const pre = phase === 'PRE' ? assessmentRecord : pair.preTest;
            const post = phase === 'POST' ? assessmentRecord : pair.postTest;

            let delta: number | undefined = undefined;
            let pct: number | undefined = undefined;
            let status: StudentAssessmentPair['status'] = pair.status;

            if (pre && post) {
              status = 'ALL_COMPLETED';
              delta = Number((post.scorePercentage - pre.scorePercentage).toFixed(2));
              pct =
                pre.scorePercentage > 0
                  ? Number(
                    (((post.scorePercentage - pre.scorePercentage) / pre.scorePercentage) *
                      100).toFixed(2)
                  )
                  : post.scorePercentage;
            } else if (pre) {
              status = 'PRE_COMPLETED';
            }

            return {
              ...pair,
              preTest: pre,
              postTest: post,
              improvementDelta: delta,
              improvementPercentage: pct,
              status,
            };
          }
          return pair;
        });
      } else {
        const pre = phase === 'PRE' ? assessmentRecord : undefined;
        const post = phase === 'POST' ? assessmentRecord : undefined;
        const newPair: StudentAssessmentPair = {
          studentId,
          financialYear: student?.financialYear || activeWriteFY,
          studentName: student?.fullName || 'Student',
          bundleSequenceNo: student?.bundleSequenceNo || 1,
          gender: student?.gender || 'MALE',
          standard: student?.standard || '8',
          division: student?.division || 'A',
          paperType,
          preTest: pre,
          postTest: post,
          status: pre && post ? 'ALL_COMPLETED' : pre ? 'PRE_COMPLETED' : 'PENDING_PRE',
        };
        return [...prev, newPair];
      }
    });

    // Save to Supabase backend
    if (apiService.isConnected()) {
      apiService
        .saveAssessment(
          studentId,
          paperType,
          phase,
          {
            totalQuestions: scoreResult.totalQuestions,
            answeredCount: scoreResult.answeredCount,
            correctCount: scoreResult.correctCount,
            scorePercentage: scoreResult.scorePercentage,
            recordedBy: currentUser.id,
          },
          responses.map((r) => {
            const q = paperQuestions.find((pq) => pq.id === r.questionId);
            const isCorrect = Boolean(q && q.correctOptionCode && q.correctOptionCode === r.selectedOptionCode);
            return {
              questionId: r.questionId,
              selectedOptionCode: r.selectedOptionCode,
              isCorrect,
              pointsAwarded: isCorrect ? q?.marks || 1 : 0,
            };
          })
        )
        .catch((err) => console.warn('Failed to save assessment to Supabase:', err));
    }
  };

  const saveSessionLog = async (
    logData: Omit<SessionLog, 'id' | 'createdAt'>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser.role !== 'FIELD_TRAINER' && currentUser.role !== 'HEAD_TRAINER') {
      return { ok: false, error: 'Unauthorized role' };
    }
    const targetFY = logData.financialYear || activeWriteFY;
    const targetStd = (logData.standard || '8').toString().trim();
    const targetDiv = (logData.division || 'A').toString().trim().toUpperCase();
    const isSameClassSession = (l: SessionLog) =>
      l.schoolId === logData.schoolId &&
      l.sessionNumber === logData.sessionNumber &&
      (l.financialYear || activeWriteFY) === targetFY &&
      (l.standard || '8').toString().trim() === targetStd &&
      (l.division || 'A').toString().trim().toUpperCase() === targetDiv;

    const existingIndex = sessionLogs.findIndex(isSameClassSession);

    const newLog: SessionLog = {
      ...logData,
      standard: targetStd,
      division: targetDiv,
      financialYear: targetFY,
      id: existingIndex >= 0 ? sessionLogs[existingIndex].id : `log-${Date.now()}`,
      createdAt: existingIndex >= 0 ? sessionLogs[existingIndex].createdAt : new Date().toISOString().split('T')[0],
    };

    setSessionLogs((prev) => [newLog, ...prev.filter((l) => !isSameClassSession(l))]);

    // 2. Increment completedSessionsCount dynamically for this school
    setSchools((prev) =>
      prev.map((s) => {
        if (s.id === logData.schoolId) {
          const updatedLogs = [newLog, ...sessionLogs.filter((l) => !isSameClassSession(l))];
          const schoolLogs = updatedLogs.filter((l) => l.schoolId === s.id);
          const distinctCount = new Set(schoolLogs.map((l) => l.sessionNumber)).size;
          return {
            ...s,
            completedSessionsCount: distinctCount,
          };
        }
        return s;
      })
    );

    setSelectedSchool((prev) => {
      if (prev && prev.id === logData.schoolId) {
        const updatedLogs = [newLog, ...sessionLogs.filter((l) => !isSameClassSession(l))];
        const schoolLogs = updatedLogs.filter((l) => l.schoolId === prev.id);
        const distinctCount = new Set(schoolLogs.map((l) => l.sessionNumber)).size;
        return {
          ...prev,
          completedSessionsCount: distinctCount,
        };
      }
      return prev;
    });

    if (apiService.isConnected()) {
      try {
        let resolvedSchoolId = logData.schoolId;
        if (!isValidUuid(resolvedSchoolId)) {
          const tempSchool =
            schools.find((s) => s.id === logData.schoolId) ||
            (selectedSchool?.id === logData.schoolId ? selectedSchool : undefined);
          if (tempSchool) {
            const backendSchools = await apiService.getSchools();
            const matched = backendSchools?.find(
              (bs) =>
                bs.name.trim().toLowerCase() === tempSchool.name.trim().toLowerCase() &&
                bs.taluka.trim().toLowerCase() === tempSchool.taluka.trim().toLowerCase() &&
                (bs.financialYear || activeWriteFY) === (tempSchool.financialYear || targetFY)
            );
            const persisted =
              matched ||
              (await apiService.createSchool({
                ...tempSchool,
                financialYear: tempSchool.financialYear || targetFY,
              }));
            if (persisted && isValidUuid(persisted.id)) {
              resolvedSchoolId = persisted.id;
              setSchools((prev) =>
                prev.map((s) => (s.id === tempSchool.id ? { ...s, id: persisted.id } : s))
              );
              setSelectedSchool((prev) =>
                prev && prev.id === tempSchool.id ? { ...prev, id: persisted.id } : prev
              );
              setSessionLogs((prev) =>
                prev.map((l) =>
                  l.schoolId === tempSchool.id ? { ...l, schoolId: persisted.id } : l
                )
              );
            }
          }
        }

        if (!isValidUuid(resolvedSchoolId)) {
          return {
            ok: false,
            error:
              'School is still syncing to the database. Please wait a moment and try saving again.',
          };
        }

        const saved = await apiService.createSessionLog({
          ...logData,
          schoolId: resolvedSchoolId,
          standard: targetStd,
          division: targetDiv,
          financialYear: targetFY,
        });
        if (saved) {
          setSessionLogs((prev) =>
            prev.map((l) =>
              l.schoolId === saved.schoolId &&
              l.sessionNumber === saved.sessionNumber &&
              (l.financialYear || activeWriteFY) === (saved.financialYear || targetFY) &&
              (l.standard || '8').toString().trim() === (saved.standard || targetStd).toString().trim() &&
              (l.division || 'A').toString().trim().toUpperCase() ===
                (saved.division || targetDiv).toString().trim().toUpperCase()
                ? saved
                : l
            )
          );
          return { ok: true };
        }
        return { ok: false, error: 'Database did not return saved session record.' };
      } catch (err: any) {
        const errMsg = err?.message || 'Failed to sync session log to Supabase';
        console.warn('Failed to sync session log to Supabase:', err);
        return { ok: false, error: errMsg };
      }
    }

    return { ok: true };
  };

  const saveBundleAudit = (auditData: Omit<BundleAuditRecord, 'id'>) => {
    if (currentUser.role !== 'TRUST_ADMIN') return;
    const fy = auditData.financialYear || activeWriteFY;
    const std = auditData.standard || 'ALL';
    const div = auditData.division || 'ALL';
    const nextRecord: BundleAuditRecord = {
      ...auditData,
      id: `audit-${auditData.schoolId}-${fy}-${std}-${div}`,
      financialYear: fy,
      standard: std,
      division: div,
      checkedById: currentUser.id,
      checkedByName: currentUser.fullName || currentUser.email,
      checkedAt: new Date().toISOString(),
    };

    setBundleAudits((prev) => [
      ...prev.filter(
        (a) =>
          !(
            a.schoolId === nextRecord.schoolId &&
            (a.financialYear || activeWriteFY) === fy &&
            a.standard === std &&
            a.division === div
          )
      ),
      nextRecord,
    ]);

    if (apiService.isConnected()) {
      apiService
        .upsertBundleAudit({
          ...nextRecord,
        })
        .then((saved) => {
          if (saved) {
            setBundleAudits((prev) => [
              ...prev.filter(
                (a) =>
                  !(
                    a.schoolId === saved.schoolId &&
                    (a.financialYear || fy) === (saved.financialYear || fy) &&
                    a.standard === saved.standard &&
                    a.division === saved.division
                  )
              ),
              saved,
            ]);
          }
        })
        .catch(() => {
          // fallback already saved in localStorage
        });
    }
  };

  const exportToExcel = (schoolId?: string) => {
    const filteredPairs = schoolId
      ? assessmentPairs.filter((p) => {
        const student = students.find((s) => s.id === p.studentId);
        return student?.schoolId === schoolId;
      })
      : assessmentPairs;

    const rows = formatRowsForExcelExport(filteredPairs, schools, students);

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'SAIYAM Impact Report');

    const fileName = `TRUST_SAIYAM_Impact_Report_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  // Real-time calculated dashboard stats
  const dashboardStats: DashboardStats = {
    totalFieldTrainers: users.filter((u) => u.role === 'FIELD_TRAINER').length,
    totalSchools: schools.length,
    totalStudents: students.length,
    totalSessionsConducted: sessionLogs.length,
    attendanceRate:
      sessionLogs.length > 0
        ? Number(
          (
            sessionLogs.reduce((acc, l) => acc + l.totalAttendance, 0) /
            Math.max(1, sessionLogs.length * 50) *
            100
          ).toFixed(1)
        )
        : 0,
  };

  return (
    <AppContext.Provider
      value={{
        isLoggedIn,
        login,
        logout,
        currentUser,
        users,
        refreshProfiles,
        refreshData: hydrateFromBackend,
        isSyncing,
        backendSyncError,
        addUser,
        updateUser,
        deleteUser,
        assignTrainerToSchool,
        deleteSchool,
        deleteAssessmentsByScope,
        financialYear: effectiveFinancialYear,
        setFinancialYear: handleSetFinancialYear,
        availableFinancialYears,
        language,
        setLanguage,
        organizations,
        addOrganization,
        updateOrganization,
        deleteOrganization,
        selectedOrgFilter,
        setSelectedOrgFilter,
        schools,
        selectedSchool,
        setSelectedSchool,
        addSchool,
        students,
        addStudent,
        updateStudent,
        deleteStudent,
        assessmentPairs,
        saveAssessmentSubmission,
        sessionLogs,
        saveSessionLog,
        dashboardStats,
        exportToExcel,
        questions,
        curriculumModules,
        curriculumSessions,
        schoolDocuments,
        syncSchoolDocument,
        removeSchoolDocumentLocal,
        bundleAudits,
        saveBundleAudit,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

// oxlint-disable-next-line react-refresh/only-export-components
export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
