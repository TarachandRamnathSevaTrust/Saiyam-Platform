import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { SchoolRegistrationModal } from './SchoolRegistrationModal';
import { AdminSupervisionTables } from '../admin/AdminSupervisionTables';
import { PendingDot } from '../common/PendingDot';
import { getScopedSchoolsForUser } from '../../lib/userGuards';
import { matchesFinancialYear } from '../../lib/formatters';
import { FloatingPhotoBackdrop } from '../common/FloatingPhotoBackdrop';
import {
  Building2,
  Plus,
  MapPin,
  Users,
  ClipboardCheck,
  BookOpen,
  FileText,
  Frown,
} from 'lucide-react';

interface Props {
  onNavigateToTab?: (tab: string) => void;
}

export const SchoolList: React.FC<Props> = ({ onNavigateToTab }) => {
  const {
    schools,
    organizations,
    selectedSchool,
    setSelectedSchool,
    language,
    financialYear,
    currentUser,
    sessionLogs,
    schoolDocuments,
    isSyncing,
  } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const isTrustAdmin = currentUser.role === 'TRUST_ADMIN';

  // Strictly scope schools by role, organization, and active Financial Year
  const visibleSchools = getScopedSchoolsForUser(schools, currentUser, organizations).filter((s) =>
    matchesFinancialYear(s.financialYear, financialYear)
  );

  // Collect session logs belonging to this FT / their visible schools
  const ftSessionLogs = useMemo(() => {
    const visibleSchoolIds = new Set(visibleSchools.map((s) => s.id));
    return (sessionLogs || []).filter(
      (l) => visibleSchoolIds.has(l.schoolId) || l.conductedBy === currentUser.id
    );
  }, [visibleSchools, sessionLogs, currentUser.id]);

  // For Trust Admins, render the rich Audit & Raw Data Tables suite for Schools, Trainers, and Students
  if (isTrustAdmin) {
    return <AdminSupervisionTables onNavigateToTab={onNavigateToTab} />;
  }

  return (
    <div className="space-y-6 w-full">
      {/* Top Trainer Bar (Only shown for Field Trainers who conduct visits) */}
      {!isTrustAdmin ? (
        <div className="relative overflow-hidden bg-[#233d76] text-white p-5 rounded-2xl shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <FloatingPhotoBackdrop logs={ftSessionLogs} />

          <div className="relative z-10">
            <span className="text-xs font-bold text-[#dfaf27] uppercase tracking-wider block drop-shadow-xs">
              {language === 'mr' ? 'क्षेत्र प्रशिक्षक' : 'Field Trainer'}
            </span>
            <h2 className="text-lg font-bold trust-heading mt-0.5 drop-shadow-xs">{currentUser.fullName}</h2>
          </div>

          {/* Only Field Trainers can add schools */}
          <button
            onClick={() => setIsModalOpen(true)}
            className="relative z-10 flex items-center space-x-2 bg-[#dfaf27] hover:bg-[#b88d18] text-[#233d76] font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{language === 'mr' ? 'शाळा नोंदणी करा' : 'Register School'}</span>
          </button>
        </div>
      ) : (
        /* Trust Admin View: Pure Audit & Monitoring Header (NO Add School button) */
        <div className="bg-[#233d76] text-white p-5 rounded-2xl shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <span className="text-xs font-bold text-[#dfaf27] uppercase tracking-wider block">
              {language === 'mr' ? 'विश्वस्त निरीक्षण' : 'Trust Supervision'}
            </span>
            <h2 className="text-lg font-bold trust-heading mt-0.5">
              {language === 'mr' ? 'क्षेत्रातील सर्व नोंदणीकृत शाळा' : 'Field Schools Roster'}
            </h2>
          </div>
          <span className="text-xs bg-[#f0da9a]/60 text-[#233d76] font-extrabold px-3 py-1 rounded-full border border-[#dfaf27]/40">
            {visibleSchools.length} {language === 'mr' ? 'शाळा सक्रिय' : 'Active Schools'}
          </span>
        </div>
      )}

      {/* If No Schools Registered Yet (or still syncing initial schools) */}
      {visibleSchools.length === 0 && isSyncing ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-2xs">
          <div className="w-12 h-12 rounded-full border-4 border-[#233d76]/20 border-t-[#233d76] animate-spin mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 trust-heading">
            {language === 'mr' ? 'शाळांची माहिती लोड होत आहे...' : 'Loading your schools...'}
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {language === 'mr'
              ? 'कृपया काही सेकंद प्रतीक्षा करा.'
              : 'Syncing live records from database.'}
          </p>
        </div>
      ) : visibleSchools.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center shadow-2xs">
          <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-3">
            <Frown className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-slate-800 trust-heading">
            {language === 'mr' ? 'अद्याप कोणतीही शाळा नोंदवलेली नाही...' : 'No school registered yet...'}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {isTrustAdmin
              ? language === 'mr'
                ? 'क्षेत्र प्रशिक्षकांनी प्रत्यक्ष शाळेत जाऊन नोंदणी केल्यानंतर ती येथे दिसेल.'
                : 'Schools will appear here once field trainers register them during visits.'
              : language === 'mr'
                ? 'सत्रे घेण्यापूर्वी तुम्ही ज्या शाळेत जाणार आहात त्या शाळेची नोंदणी करा.'
                : 'Before conducting sessions, register the school you are visiting.'}
          </p>

          {/* Only show Register button to Field Trainers */}
          {!isTrustAdmin && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-5 inline-flex items-center space-x-2 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-6 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#dfaf27]" />
              <span>{language === 'mr' ? 'नोंदणी करा' : 'Register Now'}</span>
            </button>
          )}
        </div>
      ) : (
        /* Schools Cards */
        <div className="space-y-5">
          {visibleSchools.map((school) => {
            const isSelected = selectedSchool?.id === school.id;

            return (
              <div
                key={school.id}
                className={`bg-white rounded-2xl border transition-all overflow-hidden ${
                  isSelected
                    ? 'border-[#233d76] ring-2 ring-[#233d76]/20 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* School Card Header */}
                <div
                  onClick={() => setSelectedSchool(school)}
                  className="p-4 sm:p-5 bg-gradient-to-r from-slate-50 to-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer border-b border-slate-100"
                >
                  <div className="flex items-start sm:items-center space-x-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#233d76] text-white flex items-center justify-center font-bold text-base shadow-2xs shrink-0">
                      <Building2 className="w-5 h-5 text-[#dfaf27]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h3 className="font-bold text-base text-slate-900 trust-heading leading-snug break-words">
                          {school.name}
                        </h3>
                        {school.organizationCode && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-[#233d76]/10 text-[#233d76] shrink-0">
                            {school.organizationCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-start sm:items-center text-xs text-slate-500 space-x-1.5 mt-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
                        <span className="break-words">
                          {school.village}, {school.district} • {language === 'mr' ? 'पिन:' : 'PIN:'} {school.pinCode}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                    {(() => {
                      const classSessionsCount = (sessionLogs || []).filter(
                        (l) => l.schoolId === school.id
                      ).length;
                      const count = classSessionsCount || school.completedSessionsCount || 0;
                      return (
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full border transition-colors whitespace-nowrap ${
                            count > 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-[#f0da9a]/60 text-[#233d76] border-[#dfaf27]/40'
                          }`}
                        >
                          {count}{' '}
                          {language === 'mr'
                            ? 'सत्रे नोंदवली'
                            : count === 1
                            ? 'Session Logged'
                            : 'Sessions Logged'}
                        </span>
                      );
                    })()}
                    <span className="text-[11px] text-slate-500 font-medium truncate max-w-[160px] sm:max-w-none">
                      {language === 'mr' ? 'प्रतिनिधी:' : 'POC:'} {school.representativeName}
                    </span>
                  </div>
                </div>

                {/* 3 Core Field Training Activity Buttons */}
                <div className="p-3 sm:p-4 bg-white grid grid-cols-3 gap-2 sm:gap-3">
                  <button
                    onClick={() => {
                      setSelectedSchool(school);
                      onNavigateToTab?.('SESSIONS');
                    }}
                    className="p-3 sm:p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0da9a]/30 hover:border-[#dfaf27] flex flex-col items-center justify-center text-center transition-all cursor-pointer group"
                  >
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#233d76]/10 text-[#233d76] flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
                      <BookOpen className="w-4 h-4 text-[#233d76]" />
                    </div>
                    <span className="text-xs font-bold text-slate-800">
                      {language === 'mr' ? '१. सत्रे' : '1. Sessions'}
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 truncate max-w-full">
                      {language === 'mr' ? 'वर्गनिहाय नोंदी' : '25 Logs & Media'}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setSelectedSchool(school);
                      onNavigateToTab?.('STUDENTS');
                    }}
                    className="p-3 sm:p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0da9a]/30 hover:border-[#dfaf27] flex flex-col items-center justify-center text-center transition-all cursor-pointer group"
                  >
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#233d76]/10 text-[#233d76] flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
                      <Users className="w-4 h-4 text-[#233d76]" />
                    </div>
                    <span className="text-xs font-bold text-slate-800">
                      {language === 'mr' ? '२. विद्यार्थी यादी' : '2. Student Roster'}
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 truncate max-w-full">
                      {isTrustAdmin ? (language === 'mr' ? 'तपासा' : 'View') : (language === 'mr' ? 'नोंदणी व बंडल' : 'Roster')}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setSelectedSchool(school);
                      onNavigateToTab?.('ASSESSMENTS');
                    }}
                    className="p-3 sm:p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0da9a]/30 hover:border-[#dfaf27] flex flex-col items-center justify-center text-center transition-all cursor-pointer group"
                  >
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#dfaf27]/20 text-[#233d76] flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
                      <ClipboardCheck className="w-4 h-4 text-[#233d76]" />
                    </div>
                    <span className="text-xs font-bold text-slate-800">
                      {language === 'mr' ? '३. पूर्व / उत्तर चाचण्या' : '3. Pre / Post'}
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 truncate max-w-full">
                      {language === 'mr' ? 'चाचणी नोंदी' : 'Tests'}
                    </span>
                  </button>
                </div>

                {/* Dedicated School Documents & Seal Action Bar */}
                {(() => {
                  const schoolDocs = schoolDocuments.filter((d) => d.schoolId === school.id);
                  const hasLetter = schoolDocs.some((d) => d.documentType === 'REQUEST_LETTER');
                  const hasStamp = schoolDocs.some((d) => d.documentType === 'STAMPED_COMPLETION_SHEET');
                  const docsCount = (hasLetter ? 1 : 0) + (hasStamp ? 1 : 0);
                  const isMissingRequiredDocs = docsCount < 2;

                  return (
                    <div className="px-3 sm:px-4 pb-4 bg-white">
                      <button
                        onClick={() => {
                          setSelectedSchool(school);
                          onNavigateToTab?.('DOCUMENTS');
                        }}
                        className={`w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer group shadow-2xs ${
                          isMissingRequiredDocs
                            ? 'bg-rose-50/40 hover:bg-rose-50 border-rose-200 hover:border-rose-400'
                            : 'bg-slate-50/80 hover:bg-[#f0da9a]/30 border-slate-200 hover:border-[#dfaf27]'
                        }`}
                      >
                        <div className="flex items-start sm:items-center space-x-2.5 min-w-0 w-full sm:w-auto">
                          <div className="relative w-9 h-9 rounded-lg bg-[#dfaf27]/25 text-[#233d76] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                            <FileText className="w-4 h-4 text-[#233d76]" />
                            {isMissingRequiredDocs && (
                              <PendingDot title={language === 'mr' ? 'कागदपत्रे अपलोड बाकी' : 'Required documents pending'} />
                            )}
                          </div>
                          <div className="text-left min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2 w-full">
                              <span className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                                {language === 'mr'
                                  ? 'शाळा कागदपत्रे व अधिकृत शिक्का'
                                  : 'School Documents & Official Seal'}
                              </span>
                              {isMissingRequiredDocs && (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-extrabold text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-full shrink-0 ml-auto">
                                  <PendingDot placement="inline" />
                                  <span>{language === 'mr' ? 'अपलोड बाकी' : 'Required'}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 block mt-0.5 leading-snug">
                              {language === 'mr'
                                ? 'मुख्याध्यापक संमती पत्र व अंतिम लॉगबुक शिक्का'
                                : 'HM Permission Letter & Stamped Logbook'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`w-full sm:w-auto flex items-center justify-center space-x-1.5 shrink-0 text-xs font-extrabold px-3 py-2 sm:py-1.5 rounded-lg border whitespace-nowrap ${
                            isMissingRequiredDocs
                              ? 'text-rose-700 bg-white border-rose-300 group-hover:border-rose-500'
                              : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                          }`}
                        >
                          {isMissingRequiredDocs && <PendingDot placement="inline" />}
                          <span>
                            {isMissingRequiredDocs
                              ? language === 'mr'
                                ? `कागदपत्रे अपलोड (${docsCount}/२)`
                                : `Upload Docs (${docsCount}/2)`
                              : language === 'mr'
                              ? 'पूर्ण (२/२)'
                              : '2/2 Uploaded ✓'}
                          </span>
                          <span className={isMissingRequiredDocs ? 'text-rose-600' : 'text-emerald-600'}>→</span>
                        </div>
                      </button>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}

      {/* Registration Modal only callable by Field Trainers */}
      {!isTrustAdmin && (
        <SchoolRegistrationModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      )}
    </div>
  );
};
