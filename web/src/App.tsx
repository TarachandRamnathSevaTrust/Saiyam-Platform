import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useApp } from './context/AppContext';
import { Header } from './components/layout/Header';
import { LoginPage } from './components/auth/LoginPage';
import { matchesFinancialYear } from './lib/formatters';
import { getScopedSchoolsForUser } from './lib/userGuards';

const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const GovernancePanel = lazy(() =>
  import('./components/admin/GovernancePanel').then((m) => ({ default: m.GovernancePanel }))
);
const PartnerCoordinatorDashboard = lazy(() =>
  import('./components/partner/PartnerCoordinatorDashboard').then((m) => ({
    default: m.PartnerCoordinatorDashboard,
  }))
);
const SchoolList = lazy(() =>
  import('./components/trainer/SchoolList').then((m) => ({ default: m.SchoolList }))
);
const StudentRoster = lazy(() =>
  import('./components/trainer/StudentRoster').then((m) => ({ default: m.StudentRoster }))
);
const AssessmentDataEntry = lazy(() =>
  import('./components/trainer/AssessmentDataEntry').then((m) => ({
    default: m.AssessmentDataEntry,
  }))
);
const SessionLogger = lazy(() =>
  import('./components/trainer/SessionLogger').then((m) => ({ default: m.SessionLogger }))
);
const DocumentUpload = lazy(() =>
  import('./components/trainer/DocumentUpload').then((m) => ({ default: m.DocumentUpload }))
);
import {
  LayoutDashboard,
  Building2,
  Users,
  ClipboardCheck,
  BookOpen,
  FileText,
  ShieldCheck,
  AlertCircle,
  School as SchoolIcon,
  RefreshCw,
  Calendar,
} from 'lucide-react';

export const App: React.FC = () => {
  const {
    isLoggedIn,
    currentUser,
    language,
    schools = [],
    organizations = [],
    financialYear,
    setFinancialYear,
    isSyncing,
    backendSyncError,
    refreshData,
    logout,
  } = useApp();

  const isTrustAdmin = currentUser?.role === 'TRUST_ADMIN';
  const isOrgCoordinator = currentUser?.role === 'ORG_COORDINATOR';
  const isFieldTrainer = currentUser?.role === 'FIELD_TRAINER' || currentUser?.role === 'HEAD_TRAINER';
  const isUnassignedRole = !currentUser?.role;

  // Navigation tab
  const [activeTab, setActiveTab] = useState<string>(
    isTrustAdmin ? 'DASHBOARD' : isOrgCoordinator ? 'NGO_PORTAL' : 'SCHOOLS'
  );

  const prevUserIdRef = useRef<string | null>(currentUser?.id || null);
  const prevLoggedInRef = useRef<boolean>(isLoggedIn);

  // Sync activeTab when role changes, user logs in, or user switches
  useEffect(() => {
    const justLoggedIn = isLoggedIn && !prevLoggedInRef.current;
    const userSwitched = currentUser?.id !== prevUserIdRef.current;
    prevLoggedInRef.current = isLoggedIn;
    prevUserIdRef.current = currentUser?.id || null;

    let targetTab: string | null = null;
    if (justLoggedIn || userSwitched) {
      targetTab = isTrustAdmin ? 'DASHBOARD' : isOrgCoordinator ? 'NGO_PORTAL' : 'SCHOOLS';
    } else if (isTrustAdmin) {
      if (activeTab !== 'DASHBOARD' && activeTab !== 'GOVERNANCE' && activeTab !== 'SCHOOLS') {
        targetTab = 'DASHBOARD';
      }
    } else if (isOrgCoordinator) {
      const allowedOrgTabs = ['NGO_PORTAL', 'SCHOOLS', 'STUDENTS', 'ASSESSMENTS', 'SESSIONS', 'DOCUMENTS'];
      if (!allowedOrgTabs.includes(activeTab)) {
        targetTab = 'NGO_PORTAL';
      }
    } else if (activeTab === 'DASHBOARD' || activeTab === 'GOVERNANCE' || activeTab === 'NGO_PORTAL') {
      targetTab = 'SCHOOLS';
    }

    if (targetTab) {
      queueMicrotask(() => setActiveTab(targetTab));
    }
  }, [currentUser?.id, currentUser?.role, isLoggedIn, isTrustAdmin, isOrgCoordinator, activeTab]);

  // If not logged in, show the official Login Page first!
  if (!isLoggedIn || !currentUser || !currentUser.id) {
    return <LoginPage />;
  }

  // If user is logged in but has no assigned role (empty/null in Supabase profiles)
  if (isUnassignedRole) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#1a2d57] via-[#233d76] to-[#122040] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-4 animate-fadeIn">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto text-2xl font-black shadow-xs">
            ⏳
          </div>

          <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-3 py-1 rounded-full border border-amber-200">
            {language === 'mr' ? 'भूमिका व संस्था वाटप बाकी' : 'Role & Org Pending'}
          </span>

          <div>
            <h2 className="text-lg font-black text-slate-900">
              {currentUser.fullName || currentUser.email}
            </h2>
            <p className="font-mono text-xs text-slate-500 mt-0.5">
              {currentUser.email}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs text-slate-600 leading-relaxed">
            <p>
              {language === 'mr'
                ? 'आपले खाते Supabase Auth मध्ये सक्रिय आहे, परंतु मुख्य विश्वस्तांनी अद्याप कोणतीही भूमिका (क्षेत्र प्रशिक्षक / संस्था समन्वयक) किंवा संस्था नेमून दिलेली नाही.'
                : 'Your account is active in Supabase Auth, but an administrator has not yet assigned your role (Field Trainer / NGO Coordinator) or organization.'}
            </p>
            <p className="text-[11px] text-slate-500">
              {language === 'mr'
                ? 'कृपया ट्रस्ट प्रशासकांशी संपर्क साधा किंवा प्रशासक खात्यातून प्रशासन (Governance) टॅबद्वारे भूमिका नियुक्त करा.'
                : 'Please contact the Trust Administrator to assign your role via the Governance panel.'}
            </p>
          </div>

          <button
            onClick={logout}
            className="w-full bg-[#233d76] hover:bg-[#1a2d57] text-white font-bold py-2.5 px-4 rounded-xl text-xs transition-colors cursor-pointer shadow-xs"
          >
            {language === 'mr' ? 'लॉगआउट करा' : 'Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  const availableUserSchools = getScopedSchoolsForUser(schools || [], currentUser, organizations);

  const requiresSchool =
    !isTrustAdmin &&
    !isOrgCoordinator &&
    activeTab !== 'SCHOOLS' &&
    availableUserSchools.length === 0;

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col font-sans">
      <div id="app-top-sticky-bar" className="sticky top-0 z-40">
        <Header />

        {/* Desktop Navigation Sub-Header (Full Width & Clean Margins) */}
        <div className="hidden sm:block bg-white border-b border-slate-200 shadow-2xs">
          <div className="w-full max-w-[1650px] mx-auto px-4 sm:px-8 lg:px-10">
            <div className="flex space-x-2 sm:space-x-4 overflow-x-auto py-2">
              {isTrustAdmin ? (
                <>
                  <button
                    onClick={() => setActiveTab('DASHBOARD')}
                    className={`flex items-center space-x-2 py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'DASHBOARD'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'विश्वस्त डॅशबोर्ड व विश्लेषण' : 'Trust Dashboard & Delta Engine'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('GOVERNANCE')}
                    className={`flex items-center space-x-2 py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'GOVERNANCE'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'प्रशासन (संस्था व प्रशिक्षक)' : 'Governance (Orgs & Trainers)'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('SCHOOLS')}
                    className={`flex items-center space-x-2 py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'SCHOOLS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <Building2 className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'शाळा व गठ्ठा पडताळणी' : 'Schools & Bundle Audit'}</span>
                  </button>
                </>
              ) : isOrgCoordinator ? (
                <>
                  <button
                    onClick={() => setActiveTab('NGO_PORTAL')}
                    className={`flex items-center space-x-2 py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'NGO_PORTAL'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <Building2 className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'संस्था नियंत्रण कक्ष' : 'NGO Coordinator Portal'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('SCHOOLS')}
                    className={`flex items-center space-x-2 py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'SCHOOLS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <SchoolIcon className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'शाळा यादी व प्रगती' : 'Schools & Progress'}</span>
                  </button>
                </>
              ) : (
                /* Field Trainer Clean Sequential Breadcrumb Navigation */
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setActiveTab('SCHOOLS')}
                    className={`flex items-center space-x-2 py-2 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'SCHOOLS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <Building2 className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'शाळा निवड' : 'Schools'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('SESSIONS')}
                    className={`flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'SESSIONS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <BookOpen className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? '१. २५ सत्रे' : '1. Sessions'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('STUDENTS')}
                    className={`flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'STUDENTS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <Users className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? '२. विद्यार्थी यादी' : '2. Student Roster'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('ASSESSMENTS')}
                    className={`flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${activeTab === 'ASSESSMENTS'
                      ? 'bg-[#233d76] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                  >
                    <ClipboardCheck className="w-4 h-4 text-[#dfaf27]" />
                    <span>{language === 'mr' ? '३. पूर्व/उत्तर चाचण्या' : '3. Pre/Post Tests'}</span>
                  </button>

                  {activeTab === 'DOCUMENTS' && (
                    <button
                      onClick={() => setActiveTab('DOCUMENTS')}
                      className="flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer bg-[#233d76] text-white shadow-xs"
                    >
                      <FileText className="w-4 h-4 text-[#dfaf27]" />
                      <span>{language === 'mr' ? 'शाळा कागदपत्रे व शिक्का' : 'School Documents'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Viewport: Full Width with Generous Margins & Safe Area Bottom */}
      <main className="w-full max-w-[1650px] mx-auto px-3 sm:px-8 lg:px-10 py-4 sm:py-8 flex-1 pb-28 sm:pb-8">
        {backendSyncError && (
          <div className="mb-4 bg-rose-50 border border-rose-200 rounded-2xl p-3.5 sm:p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-start sm:items-center space-x-2.5 text-xs sm:text-sm font-semibold">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>{backendSyncError}</span>
            </div>
            <button
              onClick={() => refreshData()}
              disabled={isSyncing}
              className="inline-flex items-center justify-center space-x-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{language === 'mr' ? 'पुन्हा प्रयत्न करा' : 'Retry Sync'}</span>
            </button>
          </div>
        )}

        {!backendSyncError && !isSyncing && (isTrustAdmin || isOrgCoordinator) && (() => {
          const roleAllSchools = isOrgCoordinator
            ? getScopedSchoolsForUser(schools || [], currentUser, organizations)
            : schools || [];
          const roleActiveFYSchools = roleAllSchools.filter((s) => matchesFinancialYear(s.financialYear, financialYear));
          const otherYearsWithData = Array.from(
            new Set(roleAllSchools.map((s) => s.financialYear || '2025-26'))
          ).sort((a, b) => b.localeCompare(a));

          if (financialYear !== 'ALL' && roleActiveFYSchools.length === 0 && roleAllSchools.length > 0) {
            return (
              <div className="mb-4 bg-[#f0da9a]/35 border border-[#dfaf27] rounded-2xl p-3.5 sm:p-4 text-[#233d76] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-start sm:items-center space-x-2.5 text-xs sm:text-sm font-bold">
                  <Calendar className="w-5 h-5 text-[#233d76] shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    {language === 'mr'
                      ? `FY ${financialYear} मध्ये अद्याप शाळा नाहीत, पण ${otherYearsWithData.join(', ')} मध्ये ${roleAllSchools.length} शाळा उपलब्ध आहेत.`
                      : `No schools in FY ${financialYear}, but ${roleAllSchools.length} school(s) exist in ${otherYearsWithData.join(', ')}.`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {otherYearsWithData.map((fy) => (
                    <button
                      key={fy}
                      onClick={() => setFinancialYear(fy)}
                      className="bg-[#233d76] hover:bg-[#1a2d57] text-white text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
                    >
                      {language === 'mr' ? `FY ${fy} पहा` : `View FY ${fy}`}
                    </button>
                  ))}
                  <button
                    onClick={() => setFinancialYear('ALL')}
                    className="bg-white hover:bg-slate-50 border border-[#233d76]/30 text-[#233d76] text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
                  >
                    {language === 'mr' ? 'सर्व वर्षे' : 'All Years'}
                  </button>
                </div>
              </div>
            );
          }

          if (roleAllSchools.length === 0) {
            return (
              <div className="mb-4 bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-start sm:items-center space-x-2.5 text-xs sm:text-sm font-semibold">
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    {language === 'mr'
                      ? 'सध्या डेटाबेसमधून ० शाळा मिळाल्या आहेत. इंटरनेट व RLS परवानग्या तपासा किंवा रिफ्रेश करा.'
                      : '0 schools returned from database for this account. Check network or Supabase RLS permissions.'}
                  </span>
                </div>
                <button
                  onClick={() => refreshData()}
                  className="inline-flex items-center justify-center space-x-1.5 bg-[#233d76] hover:bg-[#1a2d57] text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer shrink-0 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{language === 'mr' ? 'डेटा रिफ्रेश करा' : 'Refresh Data'}</span>
                </button>
              </div>
            );
          }

          return null;
        })()}

        <Suspense
          fallback={
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm font-bold text-[#233d76] shadow-2xs">
              {language === 'mr' ? 'लोड होत आहे...' : 'Loading workspace...'}
            </div>
          }
        >
          {requiresSchool ? (
            <div className="space-y-4 w-full">
              <div className="bg-[#f0da9a]/40 border border-[#dfaf27] rounded-2xl p-4 sm:p-5 text-[#233d76] flex items-center space-x-3.5 shadow-2xs">
                <AlertCircle className="w-6 h-6 text-[#233d76] shrink-0" />
                <div className="text-xs sm:text-sm font-bold">
                  {language === 'mr'
                    ? 'कृपया आधी खालीलपैकी शाळा निवडा किंवा नवीन शाळा नोंदणी करा.'
                    : 'Please select a school below or register a new one to continue.'}
                </div>
              </div>
              <SchoolList onNavigateToTab={(t) => setActiveTab(t)} />
            </div>
          ) : (
            <>
              {isTrustAdmin && activeTab === 'DASHBOARD' && <AdminDashboard />}
              {isTrustAdmin && activeTab === 'GOVERNANCE' && <GovernancePanel />}
              {isOrgCoordinator && activeTab === 'NGO_PORTAL' && <PartnerCoordinatorDashboard />}
              {(activeTab === 'SCHOOLS' || (isFieldTrainer && (activeTab === 'DASHBOARD' || activeTab === 'GOVERNANCE' || activeTab === 'NGO_PORTAL'))) && (
                <SchoolList onNavigateToTab={(t) => setActiveTab(t)} />
              )}
              {activeTab === 'STUDENTS' && (
                <StudentRoster
                  onBack={() => setActiveTab('SCHOOLS')}
                  onNavigate={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'ASSESSMENTS' && (
                <AssessmentDataEntry
                  onBack={() => setActiveTab('SCHOOLS')}
                  onNavigate={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'SESSIONS' && (
                <SessionLogger
                  onBack={() => setActiveTab('SCHOOLS')}
                  onNavigate={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'DOCUMENTS' && <DocumentUpload onBack={() => setActiveTab('SCHOOLS')} />}
            </>
          )}
        </Suspense>
      </main>

      {/* Mobile Bottom Navigation Bar (Always Visible on Mobile for Rapid One-Tap Navigation) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 shadow-xl pb-[max(env(safe-area-inset-bottom),6px)]">
        {isTrustAdmin ? (
          <div className="grid grid-cols-3 h-15">
            <button
              onClick={() => setActiveTab('DASHBOARD')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'DASHBOARD' ? 'text-[#233d76] font-extrabold' : 'text-slate-500'
                }`}
            >
              <LayoutDashboard className={`w-5 h-5 ${activeTab === 'DASHBOARD' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] tracking-tight">{language === 'mr' ? 'डॅशबोर्ड' : 'Dashboard'}</span>
            </button>
            <button
              onClick={() => setActiveTab('GOVERNANCE')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'GOVERNANCE' ? 'text-[#233d76] font-extrabold' : 'text-slate-500'
                }`}
            >
              <ShieldCheck className={`w-5 h-5 ${activeTab === 'GOVERNANCE' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] tracking-tight">{language === 'mr' ? 'प्रशासन' : 'Admin'}</span>
            </button>
            <button
              onClick={() => setActiveTab('SCHOOLS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'SCHOOLS' ? 'text-[#233d76] font-extrabold' : 'text-slate-500'
                }`}
            >
              <Building2 className={`w-5 h-5 ${activeTab === 'SCHOOLS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] tracking-tight">{language === 'mr' ? 'शाळा' : 'Schools'}</span>
            </button>
          </div>
        ) : isOrgCoordinator ? (
          <div className="grid grid-cols-2 h-15">
            <button
              onClick={() => setActiveTab('NGO_PORTAL')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'NGO_PORTAL' ? 'text-[#233d76] font-extrabold' : 'text-slate-500'
                }`}
            >
              <Building2 className={`w-5 h-5 ${activeTab === 'NGO_PORTAL' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] tracking-tight">{language === 'mr' ? 'संस्था नियंत्रण कक्ष' : 'NGO Portal'}</span>
            </button>
            <button
              onClick={() => setActiveTab('SCHOOLS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'SCHOOLS' ? 'text-[#233d76] font-extrabold' : 'text-slate-500'
                }`}
            >
              <SchoolIcon className={`w-5 h-5 ${activeTab === 'SCHOOLS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] tracking-tight">{language === 'mr' ? 'शाळा व प्रगती' : 'Schools'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-4 h-15">
            <button
              onClick={() => setActiveTab('SCHOOLS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'SCHOOLS' ? 'text-[#233d76] font-black' : 'text-slate-500'
                }`}
            >
              <Building2 className={`w-5 h-5 ${activeTab === 'SCHOOLS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] font-bold">{language === 'mr' ? 'शाळा' : 'Schools'}</span>
            </button>
            <button
              onClick={() => setActiveTab('SESSIONS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'SESSIONS' ? 'text-[#233d76] font-black' : 'text-slate-500'
                }`}
            >
              <BookOpen className={`w-5 h-5 ${activeTab === 'SESSIONS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] font-bold">{language === 'mr' ? 'सत्रे' : 'Sessions'}</span>
            </button>
            <button
              onClick={() => setActiveTab('STUDENTS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'STUDENTS' ? 'text-[#233d76] font-black' : 'text-slate-500'
                }`}
            >
              <Users className={`w-5 h-5 ${activeTab === 'STUDENTS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] font-bold">{language === 'mr' ? 'विद्यार्थी' : 'Students'}</span>
            </button>
            <button
              onClick={() => setActiveTab('ASSESSMENTS')}
              className={`flex flex-col items-center justify-center space-y-1 cursor-pointer transition-colors ${activeTab === 'ASSESSMENTS' ? 'text-[#233d76] font-black' : 'text-slate-500'
                }`}
            >
              <ClipboardCheck className={`w-5 h-5 ${activeTab === 'ASSESSMENTS' ? 'text-[#233d76]' : 'text-slate-400'}`} />
              <span className="text-[10px] font-bold">{language === 'mr' ? 'चाचण्या' : 'Tests'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Desktop Footer */}
      <footer className="hidden sm:block bg-white border-t border-slate-200 py-6 mt-12 text-center text-xs text-slate-500">
        <div className="w-full px-4 sm:px-8 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="font-semibold text-[#233d76]">
            Initiative By : Tarachand Ramnath Seva Trust (TRUST). All rights reserved.
          </span>
          <div className="flex items-center space-x-1.5 text-slate-600">
            <ShieldCheck className="w-4 h-4 text-[#233d76]" />
            <span>DPDP Act (2023) Protected Data Flow</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;