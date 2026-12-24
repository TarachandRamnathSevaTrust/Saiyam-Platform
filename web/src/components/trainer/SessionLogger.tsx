import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { ALL_25_SESSIONS } from '@saiyam/shared';
import { ActiveSchoolBanner } from './ActiveSchoolBanner';
import { ActionToast } from '../common/ActionToast';
import { PendingDot } from '../common/PendingDot';
import { getScopedSchoolsForUser, canEditFieldRecords } from '../../lib/userGuards';
import { matchesFinancialYear } from '../../lib/formatters';
import { validateUploadFile, isSafeMediaUrl } from '../../lib/security';
import {
  BookOpen,
  Camera,
  Upload,
  Trash2,
  Image as ImageIcon,
  Save,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  Calendar,
  Filter,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  onBack?: () => void;
  onNavigate?: (tab: string) => void;
}

export const SessionLogger: React.FC<Props> = ({ onBack }) => {
  const {
    selectedSchool,
    setSelectedSchool,
    schools,
    organizations,
    sessionLogs,
    saveSessionLog,
    language,
    financialYear,
    currentUser,
    curriculumSessions,
    curriculumModules,
  } = useApp();

  const isTrustAdmin = !canEditFieldRecords(currentUser);

  // Scoped schools for current user & active Financial Year
  const availableSchools = getScopedSchoolsForUser(schools, currentUser, organizations).filter((s) =>
    matchesFinancialYear(s.financialYear, financialYear)
  );

  const activeSchool =
    (selectedSchool && availableSchools.find((s) => s.id === selectedSchool.id)) ||
    availableSchools[0] ||
    null;

  const [activeSessionNumber, setActiveSessionNumber] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'WORKSPACE' | 'COMPLETED'>('WORKSPACE');
  const [activeTab, setActiveTab] = useState<'LOG' | 'PHOTOS'>('LOG');
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<number | 'ALL'>('ALL');
  const [mobileActiveView, setMobileActiveView] = useState<'LIST' | 'FORM'>('LIST');
  const [completedClassFilter, setCompletedClassFilter] = useState<string>('ALL');

  // Form state (Class & Division per session — start blank so previous class data never confuses FT)
  const [sessionStandard, setSessionStandard] = useState<string>('');
  const [sessionDivision, setSessionDivision] = useState<string>('');
  const [conductedDate, setConductedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [durationMinutes, setDurationMinutes] = useState<number | string>(45);
  const [girlsPresent, setGirlsPresent] = useState<number | string>('');
  const [boysPresent, setBoysPresent] = useState<number | string>('');
  const [toolsUsed, setToolsUsed] = useState('');
  const [specialNotes, setSpecialNotes] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toastKey, setToastKey] = useState(0);

  // Uploaded media state: 2 Required Session Photos (Parent Meeting Photo removed)
  const [sessionPhoto1, setSessionPhoto1] = useState<string>('');
  const [sessionPhoto2, setSessionPhoto2] = useState<string>('');
  const [photoValidationError, setPhotoValidationError] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<'COMPLETED_CLASS' | 'MODULE_FILTER' | null>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-session-dropdown]')) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openDropdown]);

  const cleanStandard = sessionStandard.trim();
  const cleanDivision = sessionDivision.trim().toUpperCase();

  const uploadedPhotoCount = (sessionPhoto1 ? 1 : 0) + (sessionPhoto2 ? 1 : 0);
  const hasAllRequiredPhotos = Boolean(sessionPhoto1 && sessionPhoto2);

  // Official 25 Curriculum Sessions mapped to the 10 Modules (from context or shared)
  const allSessionSlots =
    curriculumSessions && curriculumSessions.length > 0 ? curriculumSessions : ALL_25_SESSIONS;

  const filteredSessions =
    selectedModuleFilter === 'ALL'
      ? allSessionSlots
      : allSessionSlots.filter((s) => s.moduleNumber === selectedModuleFilter);

  const activeSession =
    allSessionSlots.find((s) => s.sessionNumber === activeSessionNumber) || allSessionSlots[0];

  const schoolSessionLogs = activeSchool
    ? sessionLogs.filter((l) => l.schoolId === activeSchool.id)
    : [];

  const existingLog =
    cleanStandard && cleanDivision
      ? schoolSessionLogs.find(
          (l) =>
            l.sessionNumber === activeSessionNumber &&
            (l.standard || '8').trim() === cleanStandard &&
            (l.division || 'A').trim().toUpperCase() === cleanDivision
        )
      : undefined;

  const activeSchoolId = activeSchool?.id;

  // Auto-populate form only when an existing class/division log is explicitly selected or typed
  useEffect(() => {
    if (!activeSchoolId) return;
    const log =
      cleanStandard && cleanDivision
        ? sessionLogs.find(
            (l) =>
              l.schoolId === activeSchoolId &&
              l.sessionNumber === activeSessionNumber &&
              (l.standard || '8').trim() === cleanStandard &&
              (l.division || 'A').trim().toUpperCase() === cleanDivision
          )
        : undefined;
    queueMicrotask(() => {
      setPhotoValidationError(null);
      if (log) {
        setConductedDate(log.conductedDate || new Date().toISOString().split('T')[0]);
        setDurationMinutes(log.durationMinutes ?? 45);
        setGirlsPresent(log.girlsPresent !== undefined && log.girlsPresent !== null ? log.girlsPresent : '');
        setBoysPresent(log.boysPresent !== undefined && log.boysPresent !== null ? log.boysPresent : '');
        setToolsUsed(log.toolsUsed || '');
        setSpecialNotes(log.specialNotes || '');

        const validMedia = (log.media || []).filter(
          (m) =>
            isSafeMediaUrl(m.fileUrl) &&
            !m.fileUrl.includes('example.com') &&
            !(m.fileName || '').toLowerCase().includes('parent_meeting')
        );
        const s1Media =
          validMedia.find((m) => (m.fileName || '').toLowerCase().includes('photo_1')) ||
          validMedia[0];
        const s2Media =
          validMedia.find(
            (m) => (m.fileName || '').toLowerCase().includes('photo_2') && m !== s1Media
          ) || validMedia.find((m) => m !== s1Media);

        setSessionPhoto1(s1Media?.fileUrl || '');
        setSessionPhoto2(s2Media?.fileUrl || '');

        // Lazy-load photo URLs if summary sync omitted heavy base64 file_url strings
        const needsMediaHydration = (log.media || []).some((m) => !m.fileUrl);
        if (needsMediaHydration) {
          void apiService.getSessionMediaByLogId(log.id).then((loadedMedia) => {
            if (loadedMedia.length === 0) return;
            const filtered = loadedMedia.filter(
              (m) => !(m.fileName || '').toLowerCase().includes('parent_meeting')
            );
            const p1 =
              filtered.find((m) => (m.fileName || '').toLowerCase().includes('photo_1')) ||
              filtered[0];
            const p2 =
              filtered.find(
                (m) => (m.fileName || '').toLowerCase().includes('photo_2') && m !== p1
              ) || filtered.find((m) => m !== p1);
            setSessionPhoto1(p1?.fileUrl || '');
            setSessionPhoto2(p2?.fileUrl || '');
          });
        }
      } else {
        setConductedDate(new Date().toISOString().split('T')[0]);
        setDurationMinutes(45);
        setGirlsPresent('');
        setBoysPresent('');
        setToolsUsed('');
        setSpecialNotes('');
        setSessionPhoto1('');
        setSessionPhoto2('');
      }
    });
  }, [activeSessionNumber, activeSchoolId, cleanStandard, cleanDivision, sessionLogs]);

  // Clean numeric input handler:
  // 1. Allows deleting completely with Backspace/Delete (setting empty string '')
  // 2. Eliminates leading zeros (e.g. typing "10" over "0" or "010" becomes 10)
  const handleNumericInput = (
    val: string,
    setter: (v: number | string) => void,
    max?: number
  ) => {
    if (val === '') {
      setter('');
      return;
    }
    const cleanDigits = val.replace(/\D/g, '');
    if (cleanDigits === '') {
      setter('');
      return;
    }
    let parsed = parseInt(cleanDigits, 10);
    if (isNaN(parsed)) {
      setter('');
      return;
    }
    if (max !== undefined && parsed > max) {
      parsed = max;
    }
    setter(parsed);
  };

  if (!activeSchool) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-xl mx-auto shadow-2xs">
        <p className="text-slate-600 font-semibold mb-3">
          {language === 'mr' ? 'कोणतीही शाळा उपलब्ध नाही. कृपया आधी शाळा नोंदणी करा.' : 'No schools available. Please register a school first.'}
        </p>
        {onBack && (
          <button
            onClick={onBack}
            className="text-xs bg-[#233d76] text-white font-bold py-2.5 px-5 rounded-xl cursor-pointer hover:bg-[#1b2f5c] transition-colors"
          >
            {language === 'mr' ? '← शाळा यादीकडे जा' : '← Back to Schools'}
          </button>
        )}
      </div>
    );
  }

  const handleSelectSession = (sessionNum: number) => {
    setActiveSessionNumber(sessionNum);
    setSessionStandard('');
    setSessionDivision('');
    setSaveSuccess(false);
    setMobileActiveView('FORM');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrevSession = () => {
    if (activeSessionNumber > 1) {
      setActiveSessionNumber(activeSessionNumber - 1);
      setSessionStandard('');
      setSessionDivision('');
      setSaveSuccess(false);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleNextSession = () => {
    if (activeSessionNumber < 25) {
      setActiveSessionNumber(activeSessionNumber + 1);
      setSessionStandard('');
      setSessionDivision('');
      setSaveSuccess(false);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleSaveLog = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isTrustAdmin || isSaving) return;

    if (!cleanStandard || !cleanDivision) {
      setActiveTab('LOG');
      alert(
        language === 'mr'
          ? 'कृपया सत्रासाठी इयत्ता (Class) आणि तुकडी (Division) भरा.'
          : 'Please enter Class (Standard) and Division before saving.'
      );
      return;
    }

    if (!hasAllRequiredPhotos) {
      setPhotoValidationError(
        language === 'mr'
          ? 'कृपया सत्राचे दोन्ही आवश्यक फोटो अपलोड करा. त्याशिवाय सत्र सेव्ह किंवा अपडेट करता येणार नाही.'
          : 'Both Session Photos (Photo 1 & Photo 2) are required before saving or updating this session.'
      );
      setActiveTab('PHOTOS');
      return;
    }

    setPhotoValidationError(null);
    setSaveError(null);
    setSaveSuccess(false);
    setIsSaving(true);
    const numGirls = Number(girlsPresent) || 0;
    const numBoys = Number(boysPresent) || 0;
    const totalAttendance = numGirls + numBoys;

    const result = await saveSessionLog({
      schoolId: activeSchool.id,
      standard: cleanStandard,
      division: cleanDivision,
      sessionNumber: activeSessionNumber,
      conductedDate,
      durationMinutes: Number(durationMinutes) || 45,
      totalAttendance,
      girlsPresent: numGirls,
      boysPresent: numBoys,
      toolsUsed,
      specialNotes,
      conductedBy: currentUser.id,
      media: [
        {
          id: 'med-s1',
          sessionLogId: `log-${activeSessionNumber}-${cleanStandard}-${cleanDivision}`,
          mediaType: 'PHOTO',
          fileUrl: sessionPhoto1,
          fileName: `session_${activeSessionNumber}_${cleanStandard}${cleanDivision}_photo_1.jpg`,
          uploadedAt: conductedDate,
        },
        {
          id: 'med-s2',
          sessionLogId: `log-${activeSessionNumber}-${cleanStandard}-${cleanDivision}`,
          mediaType: 'PHOTO',
          fileUrl: sessionPhoto2,
          fileName: `session_${activeSessionNumber}_${cleanStandard}${cleanDivision}_photo_2.jpg`,
          uploadedAt: conductedDate,
        },
      ],
    });

    setIsSaving(false);
    if (result.ok) {
      setSaveSuccess(true);
      setToastKey((k) => k + 1);
    } else {
      setSaveError(result.error || 'Failed to save session to database.');
    }
  };

  // Client-side image compression: resizes large camera photos to max 900px
  // and compresses to lightweight ~60KB JPEG to ensure fast uploads & reliable storage
  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const maxDim = 900;

          if (width > height && width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  type PhotoSlotKey = 'SESSION_1' | 'SESSION_2';

  const setPhotoBySlot = (slot: PhotoSlotKey, url: string) => {
    if (slot === 'SESSION_1') setSessionPhoto1(url);
    else setSessionPhoto2(url);
    setPhotoValidationError(null);
  };

  const handleSlotPhotoUpload = async (
    slot: PhotoSlotKey,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (isTrustAdmin) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const check = validateUploadFile(file, false);
    if (!check.valid) {
      alert(
        check.reason === 'SIZE'
          ? language === 'mr'
            ? 'फोटो ५ MB पेक्षा लहान असावा.'
            : 'Photo must be smaller than 5 MB.'
          : language === 'mr'
          ? 'कृपया फक्त JPG, PNG किंवा WEBP फोटो निवडा.'
          : 'Please upload only JPG, PNG, or WEBP photos.'
      );
      e.target.value = '';
      return;
    }

    try {
      const compressed = await compressImage(file);
      if (compressed && isSafeMediaUrl(compressed)) {
        setPhotoBySlot(slot, compressed);
      }
    } catch (err) {
      console.warn('Failed to compress photo:', err);
    }
    e.target.value = '';
  };

  const handleRemoveSlotPhoto = (slot: PhotoSlotKey) => {
    if (isTrustAdmin) return;
    setPhotoBySlot(slot, '');
  };

  const photoSlots: Array<{
    key: PhotoSlotKey;
    inputId: string;
    title: string;
    shortTitle: string;
    subtitle: string;
    url: string;
  }> = [
    {
      key: 'SESSION_1',
      inputId: 'session-photo-slot-1',
      title: language === 'mr' ? '१. सत्र फोटो १' : '1. Session Photo 1',
      shortTitle: language === 'mr' ? 'सत्र १' : 'Session 1',
      subtitle: language === 'mr' ? 'फळा किंवा वर्गातील सत्र' : 'Blackboard / Classroom',
      url: sessionPhoto1,
    },
    {
      key: 'SESSION_2',
      inputId: 'session-photo-slot-2',
      title: language === 'mr' ? '२. सत्र फोटो २' : '2. Session Photo 2',
      shortTitle: language === 'mr' ? 'सत्र २' : 'Session 2',
      subtitle: language === 'mr' ? 'विद्यार्थी सहभाग व कृती' : 'Student Participation',
      url: sessionPhoto2,
    },
  ];

  return (
    <div className="space-y-4 w-full">
      {/* Top Header & Prominent Active School Banner */}
      <ActiveSchoolBanner
        title={language === 'mr' ? 'सत्रांच्या नोंदी' : 'Session Records'}
        activeSchool={activeSchool}
        availableSchools={availableSchools}
        onSelectSchool={(found) => setSelectedSchool(found)}
        selectId="session-log-school-select"
        language={language}
        onBack={onBack}
        actions={
          <>
            {/* Top-level View Switcher: Log Session vs Completed Sessions */}
            <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('WORKSPACE')}
                className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center space-x-1.5 ${
                  viewMode === 'WORKSPACE'
                    ? 'bg-[#233d76] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#dfaf27]" />
                <span>{language === 'mr' ? 'सत्र नोंदवा' : 'Log Session'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('COMPLETED')}
                className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center space-x-1.5 ${
                  viewMode === 'COMPLETED'
                    ? 'bg-[#233d76] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#dfaf27]" />
                <span>
                  {language === 'mr'
                    ? `पूर्ण सत्रे (${schoolSessionLogs.length})`
                    : `Completed Sessions (${schoolSessionLogs.length})`}
                </span>
              </button>
            </div>
          </>
        }
      />

      {viewMode === 'COMPLETED' ? (
        (() => {
          const classKeys = Array.from(
            new Set(
              schoolSessionLogs.map(
                (l) => `${(l.standard || '8').trim()}-${(l.division || 'A').trim().toUpperCase()}`
              )
            )
          ).sort();

          const filteredCompleted = schoolSessionLogs
            .filter((l) => {
              if (completedClassFilter === 'ALL') return true;
              return (
                `${(l.standard || '8').trim()}-${(l.division || 'A').trim().toUpperCase()}` ===
                completedClassFilter
              );
            })
            .sort((a, b) => a.sessionNumber - b.sessionNumber || a.conductedDate.localeCompare(b.conductedDate));

          return (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {language === 'mr'
                      ? 'पूर्ण झालेल्या वर्गनिहाय सत्रांची यादी'
                      : 'Completed Class-Wise Sessions'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {language === 'mr'
                      ? 'कोणत्याही नोंदीवर क्लिक करून ती पाहू किंवा बदलू शकता.'
                      : 'Click any completed record to view or update its log & photos.'}
                  </p>
                </div>

                {classKeys.length > 0 && (
                  <div className="relative" data-session-dropdown="completed">
                    <button
                      type="button"
                      aria-label={language === 'mr' ? 'वर्ग निवडा' : 'Filter by Class'}
                      aria-expanded={openDropdown === 'COMPLETED_CLASS'}
                      onClick={() =>
                        setOpenDropdown((prev) =>
                          prev === 'COMPLETED_CLASS' ? null : 'COMPLETED_CLASS'
                        )
                      }
                      className="w-full sm:w-auto flex items-center justify-between gap-2 text-xs font-bold text-[#233d76] bg-slate-50 border border-slate-300 hover:border-[#233d76] rounded-xl px-3 py-2 focus:outline-hidden focus:ring-2 focus:ring-[#233d76] cursor-pointer"
                    >
                      <span className="truncate">
                        {completedClassFilter === 'ALL'
                          ? language === 'mr'
                            ? `सर्व वर्ग (${schoolSessionLogs.length})`
                            : `All Classes (${schoolSessionLogs.length})`
                          : language === 'mr'
                          ? `इयत्ता ${completedClassFilter}`
                          : `Class ${completedClassFilter}`}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          openDropdown === 'COMPLETED_CLASS' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openDropdown === 'COMPLETED_CLASS' && (
                      <div className="absolute right-0 mt-1.5 w-full sm:w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 max-h-56 overflow-y-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setCompletedClassFilter('ALL');
                            setOpenDropdown(null);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            completedClassFilter === 'ALL'
                              ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                              : 'text-slate-700 hover:bg-slate-50 font-semibold'
                          }`}
                        >
                          <span className="truncate">
                            {language === 'mr'
                              ? `सर्व वर्ग (${schoolSessionLogs.length})`
                              : `All Classes (${schoolSessionLogs.length})`}
                          </span>
                          {completedClassFilter === 'ALL' && (
                            <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                          )}
                        </button>
                        {classKeys.map((ck) => {
                          const isSelected = completedClassFilter === ck;
                          return (
                            <button
                              key={ck}
                              type="button"
                              onClick={() => {
                                setCompletedClassFilter(ck);
                                setOpenDropdown(null);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                isSelected
                                  ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                                  : 'text-slate-700 hover:bg-slate-50 font-semibold'
                              }`}
                            >
                              <span className="truncate">
                                {language === 'mr' ? `इयत्ता ${ck}` : `Class ${ck}`}
                              </span>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {filteredCompleted.length === 0 ? (
                <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-8 text-center space-y-2">
                  <BookOpen className="w-7 h-7 mx-auto text-slate-400" />
                  <p className="text-sm font-bold text-slate-700">
                    {language === 'mr'
                      ? 'अद्याप कोणतेही पूर्ण सत्र नोंदवलेले नाही.'
                      : 'No completed sessions logged yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewMode('WORKSPACE')}
                    className="inline-flex items-center space-x-1.5 bg-[#233d76] text-white font-bold text-xs px-4 py-2 rounded-xl cursor-pointer hover:bg-[#1b2f5c]"
                  >
                    <span>{language === 'mr' ? '+ सत्र नोंदवा' : '+ Log a Session'}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredCompleted.map((log) => {
                    const sMeta = allSessionSlots.find((s) => s.sessionNumber === log.sessionNumber);
                    const std = (log.standard || '8').trim();
                    const div = (log.division || 'A').trim().toUpperCase();
                    const photoCount = (log.media || []).filter(
                      (m) =>
                        isSafeMediaUrl(m.fileUrl) &&
                        !(m.fileName || '').toLowerCase().includes('parent_meeting')
                    ).length;

                    return (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => {
                          setActiveSessionNumber(log.sessionNumber);
                          setSessionStandard(std);
                          setSessionDivision(div);
                          setActiveTab('LOG');
                          setViewMode('WORKSPACE');
                          setMobileActiveView('FORM');
                          setSaveSuccess(false);
                        }}
                        className="w-full text-left bg-slate-50 hover:bg-[#f0da9a]/25 border border-slate-200 hover:border-[#233d76] rounded-xl p-3.5 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black bg-[#233d76] text-white px-2.5 py-0.5 rounded-md">
                              {language === 'mr' ? `सत्र ${log.sessionNumber}` : `Session ${log.sessionNumber}`}
                            </span>
                            <span className="text-xs font-extrabold bg-[#dfaf27]/30 text-[#233d76] px-2.5 py-0.5 rounded-md border border-[#dfaf27]/60">
                              {language === 'mr' ? `इयत्ता ${std}-${div}` : `Class ${std}-${div}`}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium inline-flex items-center space-x-1">
                              <Calendar className="w-3 h-3" />
                              <span>{log.conductedDate}</span>
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-800 truncate">
                            {sMeta
                              ? language === 'mr'
                                ? sMeta.sessionNameMr || sMeta.titleMr
                                : sMeta.sessionNameEn || sMeta.titleEn
                              : `Session ${log.sessionNumber}`}
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0 text-xs">
                          <span className="bg-white border border-slate-200 px-2 py-1 rounded-lg font-bold text-slate-700">
                            {language === 'mr' ? 'उपस्थिती:' : 'Present:'} {log.totalAttendance}
                          </span>
                          <span className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-1 rounded-lg font-bold inline-flex items-center space-x-1">
                            <Camera className="w-3.5 h-3.5" />
                            <span>{photoCount}/2</span>
                          </span>
                          <span className="text-[#233d76] font-bold text-xs">
                            {isTrustAdmin ? (language === 'mr' ? 'पहा →' : 'View →') : (language === 'mr' ? 'बदला →' : 'Edit →')}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()
      ) : (
      /* Main Container: Master (Session List) + Detail (Active Session Form) */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* ============================================================ */}
        {/* COLUMN 1: Sessions List (सत्र १ ते २५)                         */}
        {/* Hidden on mobile when viewing the form                       */}
        {/* ============================================================ */}
        <div
          className={`${
            mobileActiveView === 'FORM' ? 'hidden lg:flex' : 'flex'
          } lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex-col`}
        >
          {/* Header & Filter Dropdown (NO HORIZONTAL SCROLL) */}
          <div className="p-3.5 bg-slate-50 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center space-x-2">
                <BookOpen className="w-4 h-4 text-[#233d76]" />
                <span>{language === 'mr' ? `सर्व ${allSessionSlots.length} सत्रे` : `All ${allSessionSlots.length} Sessions`}</span>
              </h3>
              <span className="text-[11px] font-bold text-slate-500">
                {language === 'mr'
                  ? `${allSessionSlots.length} पैकी ${filteredSessions.length} दाखवत आहे`
                  : `Showing ${filteredSessions.length} of ${allSessionSlots.length}`}
              </span>
            </div>

            {/* Clean Dropdown Filter (Eliminates horizontal scrolling) */}
            <div className="flex items-center space-x-2" data-session-dropdown="module">
              <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <button
                  id="session-module-filter"
                  type="button"
                  aria-label={language === 'mr' ? 'सत्र विभाग निवडा' : 'Filter session modules'}
                  aria-expanded={openDropdown === 'MODULE_FILTER'}
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === 'MODULE_FILTER' ? null : 'MODULE_FILTER'))
                  }
                  className="w-full flex items-center justify-between gap-2 text-xs font-semibold bg-white border border-slate-300 hover:border-[#233d76] rounded-xl px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#233d76] cursor-pointer"
                >
                  <span className="truncate">
                    {(() => {
                      if (selectedModuleFilter === 'ALL') {
                        return language === 'mr'
                          ? 'सर्व विभाग (१ ते २५ सत्रे)'
                          : 'All Modules (Sessions 1 to 25)';
                      }
                      const m = (curriculumModules || []).find(
                        (mod) => mod.moduleNumber === selectedModuleFilter
                      );
                      if (!m) return `Module ${selectedModuleFilter}`;
                      if (m.moduleNumber === 0) {
                        return language === 'mr'
                          ? 'प्रस्तावना: संयम ओळख (सत्र १)'
                          : 'Intro: SAIYAM Intro (Session 1)';
                      }
                      if (m.moduleNumber === 11) {
                        return language === 'mr'
                          ? 'समारोप व उजळणी (सत्र २५)'
                          : 'Review & Wrap-up (Session 25)';
                      }
                      return language === 'mr'
                        ? `विभाग ${m.moduleNumber}: ${m.nameMr}`
                        : `Module ${m.moduleNumber}: ${m.nameEn}`;
                    })()}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                      openDropdown === 'MODULE_FILTER' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openDropdown === 'MODULE_FILTER' && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 max-h-64 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModuleFilter('ALL');
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        selectedModuleFilter === 'ALL'
                          ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                          : 'text-slate-700 hover:bg-slate-50 font-semibold'
                      }`}
                    >
                      <span className="truncate">
                        {language === 'mr'
                          ? 'सर्व विभाग (१ ते २५ सत्रे)'
                          : 'All Modules (Sessions 1 to 25)'}
                      </span>
                      {selectedModuleFilter === 'ALL' && (
                        <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                      )}
                    </button>
                    {(curriculumModules && curriculumModules.length > 0
                      ? curriculumModules
                      : []
                    ).map((m) => {
                      const isSelected = selectedModuleFilter === m.moduleNumber;
                      const label =
                        m.moduleNumber === 0
                          ? language === 'mr'
                            ? 'प्रस्तावना: संयम ओळख (सत्र १)'
                            : 'Intro: SAIYAM Intro (Session 1)'
                          : m.moduleNumber === 11
                          ? language === 'mr'
                            ? 'समारोप व उजळणी (सत्र २५)'
                            : 'Review & Wrap-up (Session 25)'
                          : language === 'mr'
                          ? `विभाग ${m.moduleNumber}: ${m.nameMr}`
                          : `Module ${m.moduleNumber}: ${m.nameEn}`;
                      return (
                        <button
                          key={m.moduleNumber}
                          type="button"
                          onClick={() => {
                            setSelectedModuleFilter(m.moduleNumber);
                            setOpenDropdown(null);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                              : 'text-slate-700 hover:bg-slate-50 font-semibold'
                          }`}
                        >
                          <span className="truncate">{label}</span>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* List of Sessions */}
          <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100 flex-1">
            {filteredSessions.map((sess) => {
              const isSelected = activeSessionNumber === sess.sessionNumber;

              return (
                <button
                  key={sess.sessionNumber}
                  type="button"
                  onClick={() => {
                    handleSelectSession(sess.sessionNumber);
                    setViewMode('WORKSPACE');
                  }}
                  className={`w-full text-left p-3.5 flex items-center justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#f0da9a]/35 border-l-4 border-[#233d76]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="pr-2 min-w-0 flex-1">
                    <div className="flex items-center space-x-2 mb-1">
                      {/* Explicit Session Label - NEVER S-1 / S-2 */}
                      <span
                        className={`text-xs font-black px-2.5 py-0.5 rounded-lg shrink-0 ${
                          isSelected
                            ? 'bg-[#233d76] text-white'
                            : 'bg-slate-100 text-[#233d76] border border-slate-200'
                        }`}
                      >
                        {language === 'mr'
                          ? `सत्र ${sess.sessionNumber}`
                          : `Session ${sess.sessionNumber}`}
                      </span>

                      {(sess.moduleNameMr || sess.moduleNameEn) && (
                        <span className="text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded truncate">
                          {language === 'mr' ? sess.moduleNameMr : sess.moduleNameEn}
                        </span>
                      )}
                    </div>

                    <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                      {language === 'mr'
                        ? sess.sessionNameMr || sess.titleMr
                        : sess.sessionNameEn || sess.titleEn}
                    </span>

                    <span className="lg:hidden inline-block mt-1 text-[11px] font-bold text-[#233d76]">
                      {language === 'mr' ? 'नोंद करा →' : 'Open Form →'}
                    </span>
                  </div>

                  <div className="shrink-0 pl-1">
                    <ChevronRight className="w-5 h-5 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================ */}
        {/* COLUMN 2: Form Area (Active Session Detail)                   */}
        {/* Hidden on mobile when viewing the sessions list              */}
        {/* ============================================================ */}
        <div
          className={`${
            mobileActiveView === 'LIST' ? 'hidden lg:block' : 'block'
          } lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden`}
        >
          {/* Prominent Mobile Header Navigation Bar (lg:hidden) */}
          <div className="lg:hidden p-3 bg-[#233d76] text-white flex items-center justify-between border-b border-[#1b2f5c]">
            <button
              type="button"
              onClick={() => setMobileActiveView('LIST')}
              className="flex items-center space-x-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 active:bg-white/30 text-white px-3 py-2 rounded-xl transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'mr' ? '← सर्व सत्रांची यादी' : '← All 25 Sessions'}</span>
            </button>

            {/* Prev / Next Session Stepper on Mobile */}
            <div className="flex items-center space-x-1">
              <button
                type="button"
                disabled={activeSessionNumber <= 1}
                onClick={handlePrevSession}
                className="flex items-center space-x-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors bg-white/15 hover:bg-white/25 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title={language === 'mr' ? 'मागील सत्र' : 'Previous Session'}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{language === 'mr' ? 'मागील' : 'Prev'}</span>
              </button>
              <span className="text-xs font-black px-1.5 text-[#f0da9a]">
                {activeSessionNumber}/25
              </span>
              <button
                type="button"
                disabled={activeSessionNumber >= 25}
                onClick={handleNextSession}
                className="flex items-center space-x-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors bg-white/15 hover:bg-white/25 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title={language === 'mr' ? 'पुढील सत्र' : 'Next Session'}
              >
                <span>{language === 'mr' ? 'पुढील' : 'Next'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Form Header: Session Info & Desktop Prev/Next Steppers */}
          <div className="p-4 bg-slate-50 border-b border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="text-xs font-black text-[#233d76] bg-[#f0da9a]/60 px-2.5 py-0.5 rounded-lg uppercase border border-[#dfaf27]/40">
                    {language === 'mr'
                      ? `${allSessionSlots.length} पैकी सत्र ${activeSession.sessionNumber}`
                      : `Session ${activeSession.sessionNumber} of ${allSessionSlots.length}`}
                  </span>
                  {(activeSession.moduleNameMr || activeSession.moduleNameEn) && (
                    <span className="text-xs font-bold text-amber-900 bg-amber-100/70 px-2 py-0.5 rounded border border-amber-200/60">
                      {language === 'mr' ? activeSession.moduleNameMr : activeSession.moduleNameEn}
                    </span>
                  )}
                  {activeSession.phaseNumber && (
                    <span className="text-[11px] font-semibold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded">
                      {language === 'mr'
                        ? `टप्पा ${activeSession.phaseNumber}`
                        : `Phase ${activeSession.phaseNumber}`}
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-base sm:text-lg text-slate-900 mt-1.5 leading-snug">
                  {language === 'mr'
                    ? activeSession.sessionNameMr || activeSession.titleMr
                    : activeSession.sessionNameEn || activeSession.titleEn}
                </h3>
                {(activeSession.descriptionMr ||
                  activeSession.descriptionEn ||
                  activeSession.description) && (
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {language === 'mr'
                      ? activeSession.descriptionMr || activeSession.description
                      : activeSession.descriptionEn || activeSession.description}
                  </p>
                )}
              </div>

              {/* Desktop Steppers (hidden on mobile since mobile header already has them) */}
              <div className="hidden lg:flex items-center space-x-1.5 shrink-0">
                <button
                  type="button"
                  disabled={activeSessionNumber <= 1}
                  onClick={handlePrevSession}
                  className="flex items-center space-x-1 text-xs font-bold px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title={language === 'mr' ? 'मागील सत्र' : 'Previous Session'}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{language === 'mr' ? 'मागील सत्र' : 'Prev'}</span>
                </button>
                <button
                  type="button"
                  disabled={activeSessionNumber >= 25}
                  onClick={handleNextSession}
                  className="flex items-center space-x-1 text-xs font-bold px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title={language === 'mr' ? 'पुढील सत्र' : 'Next Session'}
                >
                  <span>{language === 'mr' ? 'पुढील सत्र' : 'Next'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sub-Tabs: Logbook vs Photos */}
            <div className="flex bg-slate-200/70 p-1 rounded-xl mt-3.5 w-full sm:w-auto sm:inline-flex">
              <button
                type="button"
                onClick={() => setActiveTab('LOG')}
                className={`text-xs font-bold flex-1 sm:flex-none px-4 py-2 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'LOG'
                    ? 'bg-[#233d76] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'mr' ? '१. नोंद वही फॉर्म' : '1. Logbook Form'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PHOTOS')}
                className={`relative text-xs font-bold flex-1 sm:flex-none px-4 py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                  activeTab === 'PHOTOS'
                    ? 'bg-[#233d76] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{language === 'mr' ? '२. फोटो (पुरावे)' : '2. Photos (Evidence)'}</span>
                {!hasAllRequiredPhotos && !isTrustAdmin && (
                  <PendingDot title={language === 'mr' ? 'आवश्यक फोटो अपलोड बाकी' : 'Required photos pending'} />
                )}
              </button>
            </div>
          </div>

          {/* Trust Admin Read-Only Audit Notice Banner */}
          {isTrustAdmin && (
            <div className="mx-4 sm:mx-6 mt-4 bg-[#233d76] text-white p-3.5 rounded-xl flex items-center space-x-2.5 text-xs shadow-xs">
              <span className="text-base">👁️</span>
              <span className="font-semibold">
                {language === 'mr'
                  ? 'विश्वस्त तपासणी मोड: सत्राच्या नोंदी केवळ नेमून दिलेले क्षेत्रीय प्रशिक्षक भरू शकतात.'
                  : 'Trust Audit View: Only assigned field trainers can record or edit session logs on-ground.'}
              </span>
            </div>
          )}

          {/* Error Banner if Supabase sync fails */}
          {saveError && (
            <div className="m-4 p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 text-rose-900 text-xs font-bold">
              {saveError}
            </div>
          )}

          {/* Success Banner when saved */}
          {saveSuccess && (
            <div className="m-4 p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-emerald-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Check className="w-5 h-5 font-black" />
                </div>
                <div>
                  <p className="text-sm font-bold">
                    {language === 'mr'
                      ? `सत्र ${activeSessionNumber} ची नोंद यशस्वीपणे सेव्ह झाली!`
                      : `Session ${activeSessionNumber} log saved successfully!`}
                  </p>
                  <p className="text-xs text-emerald-700">
                    {language === 'mr'
                      ? 'माहिती सुरक्षित साठवली गेली आहे.'
                      : 'Record is safely recorded in the database.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setViewMode('COMPLETED')}
                  className="text-xs font-bold bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  {language === 'mr'
                    ? `पूर्ण सत्रे पहा (${schoolSessionLogs.length})`
                    : `View Completed (${schoolSessionLogs.length})`}
                </button>
                {activeSessionNumber < 25 ? (
                  <button
                    type="button"
                    onClick={handleNextSession}
                    className="flex-1 sm:flex-none text-xs font-bold bg-[#233d76] hover:bg-[#1b2f5c] text-white px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center space-x-1"
                  >
                    <span>
                      {language === 'mr'
                        ? `पुढील सत्र ${activeSessionNumber + 1} कडे जा →`
                        : `Next: Session ${activeSessionNumber + 1} →`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMobileActiveView('LIST')}
                    className="flex-1 sm:flex-none text-xs font-bold bg-[#233d76] hover:bg-[#1b2f5c] text-white px-4 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    {language === 'mr' ? 'सर्व सत्रांची यादी पहा' : 'View All Sessions'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Tab 1: नोंद वही माहिती (Logbook Form) */}
          {activeTab === 'LOG' && (
            <form onSubmit={handleSaveLog} className="p-4 sm:p-6 space-y-4">
              {/* Class & Division Selection for this Session */}
              <div className="bg-[#f0da9a]/25 p-3.5 sm:p-4 rounded-2xl border border-[#dfaf27]/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#233d76]">
                    {language === 'mr'
                      ? 'वर्ग आणि तुकडी निवडा (एकाच शाळेत वेगवेगळ्या वर्गांसाठी स्वतंत्र नोंद)'
                      : 'Class & Division (Log separately for each Class in this school)'}
                  </span>
                  {existingLog ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {language === 'mr'
                        ? `इयत्ता ${cleanStandard}-${cleanDivision} ची नोंद आधी सेव्ह आहे`
                        : `Saved log loaded for Std ${cleanStandard}-${cleanDivision}`}
                    </span>
                  ) : cleanStandard && cleanDivision ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#233d76] border border-[#233d76]/20">
                      {language === 'mr'
                        ? `नवीन नोंद: इयत्ता ${cleanStandard}-${cleanDivision}`
                        : `New record for Std ${cleanStandard}-${cleanDivision}`}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200">
                      {language === 'mr'
                        ? 'कृपया वर्ग व तुकडी भरा'
                        : 'Enter Class & Division'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="session-standard-input" className="block text-xs font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'इयत्ता (Class) *' : 'Class (Standard) *'}
                    </label>
                    <input
                      id="session-standard-input"
                      name="standard"
                      type="text"
                      required
                      disabled={isTrustAdmin}
                      placeholder="e.g. 8, 9"
                      value={sessionStandard}
                      onChange={(e) => !isTrustAdmin && setSessionStandard(e.target.value)}
                      className={`w-full text-sm px-3.5 py-2 rounded-xl border font-bold focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                        isTrustAdmin
                          ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                          : 'bg-white border-slate-300 text-[#233d76]'
                      }`}
                    />
                  </div>
                  <div>
                    <label htmlFor="session-division-input" className="block text-xs font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'तुकडी (Division) *' : 'Division *'}
                    </label>
                    <input
                      id="session-division-input"
                      name="division"
                      type="text"
                      required
                      disabled={isTrustAdmin}
                      placeholder="e.g. A, B"
                      value={sessionDivision}
                      onChange={(e) => !isTrustAdmin && setSessionDivision(e.target.value.toUpperCase())}
                      className={`w-full text-sm px-3.5 py-2 rounded-xl border font-bold uppercase focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                        isTrustAdmin
                          ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                          : 'bg-white border-slate-300 text-[#233d76]'
                      }`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="session-conducted-date" className="block text-xs font-bold text-slate-700 mb-1.5">
                    {language === 'mr' ? 'सत्र घेतल्याचा दिनांक *' : 'Conducted Date *'}
                  </label>
                  <input
                    id="session-conducted-date"
                    name="conductedDate"
                    type="date"
                    required
                    disabled={isTrustAdmin}
                    value={conductedDate}
                    onChange={(e) => !isTrustAdmin && setConductedDate(e.target.value)}
                    className={`w-full text-sm px-3.5 py-2.5 rounded-xl border focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                      isTrustAdmin
                        ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                        : 'bg-white border-slate-300'
                    }`}
                  />
                </div>

                <div>
                  <label htmlFor="session-duration-minutes" className="block text-xs font-bold text-slate-700 mb-1.5">
                    {language === 'mr' ? 'सत्राचा कालावधी (मिनिटे) *' : 'Duration in Minutes *'}
                  </label>
                  <input
                    id="session-duration-minutes"
                    name="durationMinutes"
                    type="number"
                    required
                    disabled={isTrustAdmin}
                    min={15}
                    max={180}
                    placeholder="45"
                    value={durationMinutes}
                    onFocus={(e) => !isTrustAdmin && e.target.select()}
                    onChange={(e) => !isTrustAdmin && handleNumericInput(e.target.value, setDurationMinutes, 180)}
                    className={`w-full text-sm px-3.5 py-2.5 rounded-xl border font-semibold focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                      isTrustAdmin
                        ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                        : 'bg-white border-slate-300'
                    }`}
                  />
                </div>
              </div>

              {/* Attendance Breakdown (Girls & Boys) */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold text-slate-700 block">
                    {language === 'mr' ? 'उपस्थिती तपशील (मुले व मुली)' : 'Attendance Breakdown (Boys & Girls)'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isTrustAdmin
                      ? language === 'mr'
                        ? 'विश्वस्त तपासणी (बदल करता येत नाही)'
                        : 'Trust Audit (Read-only)'
                      : language === 'mr'
                      ? 'बॅकस्पेसने सहज संख्या बदला'
                      : 'Tap to edit or backspace freely'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                  <div>
                    <label htmlFor="session-girls-present" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {language === 'mr' ? 'उपस्थित मुली' : 'Girls'}
                    </label>
                    <input
                      id="session-girls-present"
                      name="girlsPresent"
                      type="number"
                      min={0}
                      disabled={isTrustAdmin}
                      placeholder="0"
                      value={girlsPresent}
                      onFocus={(e) => !isTrustAdmin && e.target.select()}
                      onChange={(e) => !isTrustAdmin && handleNumericInput(e.target.value, setGirlsPresent)}
                      className={`w-full text-base sm:text-lg px-2.5 py-2 rounded-xl border font-bold text-center focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                        isTrustAdmin
                          ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    />
                  </div>
                  <div>
                    <label htmlFor="session-boys-present" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {language === 'mr' ? 'उपस्थित मुलगे' : 'Boys'}
                    </label>
                    <input
                      id="session-boys-present"
                      name="boysPresent"
                      type="number"
                      min={0}
                      disabled={isTrustAdmin}
                      placeholder="0"
                      value={boysPresent}
                      onFocus={(e) => !isTrustAdmin && e.target.select()}
                      onChange={(e) => !isTrustAdmin && handleNumericInput(e.target.value, setBoysPresent)}
                      className={`w-full text-base sm:text-lg px-2.5 py-2 rounded-xl border font-bold text-center focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                        isTrustAdmin
                          ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {language === 'mr' ? 'एकूण उपस्थिती' : 'Total'}
                    </label>
                    <div className="w-full text-base sm:text-lg bg-[#233d76] text-white px-2.5 py-2 rounded-xl font-black text-center flex items-center justify-center">
                      {(Number(girlsPresent) || 0) + (Number(boysPresent) || 0)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tools Used */}
              <div>
                <label htmlFor="session-tools-used" className="block text-xs font-bold text-slate-700 mb-1.5">
                  {language === 'mr' ? 'वापरलेली साधने (उदा. तक्ते, फलक, पेन)' : 'Tools / Materials Used'}
                </label>
                <input
                  id="session-tools-used"
                  name="toolsUsed"
                  type="text"
                  disabled={isTrustAdmin}
                  placeholder={
                    language === 'mr'
                      ? 'उदा. तक्ता, खडू, प्रात्यक्षिक साहित्य...'
                      : 'e.g. Charts, Blackboard, Demonstration Kit...'
                  }
                  value={toolsUsed}
                  onChange={(e) => !isTrustAdmin && setToolsUsed(e.target.value)}
                  className={`w-full text-sm px-3.5 py-2.5 rounded-xl border focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                    isTrustAdmin
                      ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                      : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              {/* Special Notes */}
              <div>
                <label htmlFor="session-special-notes" className="block text-xs font-bold text-slate-700 mb-1.5">
                  {language === 'mr' ? 'विशेष नोंदी व निरीक्षणे' : 'Special Notes & Observations'}
                </label>
                <textarea
                  id="session-special-notes"
                  name="specialNotes"
                  rows={3}
                  disabled={isTrustAdmin}
                  placeholder={
                    language === 'mr'
                      ? 'उदा. विद्यार्थ्यांचा सहभाग उत्तम होता, संकल्पना स्पष्ट समजल्या...'
                      : 'Enter session observations and feedback...'
                  }
                  value={specialNotes}
                  onChange={(e) => !isTrustAdmin && setSpecialNotes(e.target.value)}
                  className={`w-full text-sm px-3.5 py-2.5 rounded-xl border focus:ring-2 focus:ring-[#233d76] focus:outline-hidden ${
                    isTrustAdmin
                      ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed select-none'
                      : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              {/* Evidence Photos Widget inside Tab 1 */}
              <div
                className={`p-3.5 sm:p-4 rounded-2xl border space-y-2 ${
                  !hasAllRequiredPhotos && !isTrustAdmin
                    ? 'bg-rose-50/40 border-rose-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <div className="relative inline-flex items-center justify-center">
                      <Camera className="w-4 h-4 text-[#233d76]" />
                      {!hasAllRequiredPhotos && !isTrustAdmin && (
                        <PendingDot title={language === 'mr' ? 'आवश्यक फोटो अपलोड बाकी' : 'Required photos pending'} />
                      )}
                    </div>
                    <span className="text-xs font-bold text-slate-800">
                      {language === 'mr'
                        ? 'आवश्यक सत्र छायाचित्रे (२ फोटो)'
                        : 'Required Session Photos (2 Photos)'}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full inline-flex items-center space-x-1 ${
                        !hasAllRequiredPhotos && !isTrustAdmin
                          ? 'bg-rose-100 text-rose-700 border border-rose-200'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {!hasAllRequiredPhotos && !isTrustAdmin && <PendingDot placement="inline" />}
                      <span>
                        {uploadedPhotoCount} / 2
                        {!hasAllRequiredPhotos && !isTrustAdmin
                          ? language === 'mr'
                            ? ' (आवश्यक)'
                            : ' (Required)'
                          : ' ✓'}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('PHOTOS')}
                    className="text-xs font-bold text-[#233d76] hover:underline cursor-pointer flex items-center space-x-1"
                  >
                    <span>
                      {isTrustAdmin
                        ? language === 'mr'
                          ? 'छायाचित्रे पहा →'
                          : 'View Photos →'
                        : language === 'mr'
                        ? 'फोटो अपलोड / बदला →'
                        : 'Upload / Manage Photos →'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
                  {photoSlots.map((slot) => (
                    <div
                      key={slot.key}
                      onClick={() => setActiveTab('PHOTOS')}
                      className={`relative rounded-xl overflow-hidden border cursor-pointer transition-colors ${
                        slot.url
                          ? 'border-emerald-300 bg-white shadow-2xs'
                          : 'border-dashed border-rose-300 bg-rose-50/40 hover:border-[#233d76]'
                      }`}
                    >
                      {slot.url ? (
                        <img
                          src={isSafeMediaUrl(slot.url) ? slot.url : ''}
                          alt={slot.title}
                          className="w-full h-24 object-cover"
                        />
                      ) : (
                        <div className="h-24 flex flex-col items-center justify-center p-2 text-center">
                          <Camera className="w-4 h-4 text-rose-500 mb-1" />
                          <span className="text-[10px] font-bold text-rose-700">
                            {language === 'mr' ? 'अपलोड बाकी' : 'Required'}
                          </span>
                        </div>
                      )}
                      <div
                        className={`text-white text-[10px] px-2 py-0.5 font-bold truncate ${
                          slot.url ? 'bg-[#233d76]/90' : 'bg-rose-600/90'
                        }`}
                      >
                        {slot.shortTitle}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {!isTrustAdmin && !hasAllRequiredPhotos && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {language === 'mr'
                      ? `सत्र सेव्ह/अपडेट करण्यासाठी ${2 - uploadedPhotoCount} आवश्यक सत्र फोटो बाकी आहेत.`
                      : `${2 - uploadedPhotoCount} required session photo(s) still missing to save or update this session.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('PHOTOS')}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer shrink-0"
                  >
                    {language === 'mr' ? 'फोटो अपलोड करा →' : 'Go to Photos →'}
                  </button>
                </div>
              )}

              {/* Submit Button */}
              <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100">
                <span className="text-xs text-slate-500 font-medium">
                  {language === 'mr'
                    ? existingLog
                      ? `सत्र ${activeSessionNumber} ची नोंद आधी भरलेली आहे (बदल करू शकता)`
                      : `सत्र ${activeSessionNumber} ची नवीन नोंद भरा`
                    : existingLog
                    ? `Session ${activeSessionNumber} record already exists (can update)`
                    : `Fill new record for Session ${activeSessionNumber}`}
                </span>

                {!isTrustAdmin ? (
                  <button
                    type="submit"
                    disabled={!hasAllRequiredPhotos}
                    className={`flex items-center justify-center space-x-2 font-bold text-sm px-6 py-3 rounded-xl shadow-xs transition-colors w-full sm:w-auto ${
                      hasAllRequiredPhotos
                        ? 'bg-[#233d76] hover:bg-[#1b2f5c] text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Save className={`w-4 h-4 ${hasAllRequiredPhotos ? 'text-[#dfaf27]' : 'text-slate-400'}`} />
                    <span>
                      {language === 'mr'
                        ? `सत्र ${activeSessionNumber} नोंद सेव्ह करा`
                        : `Save Session ${activeSessionNumber} Log`}
                    </span>
                  </button>
                ) : (
                  <span className="text-xs bg-[#f0da9a]/60 text-[#233d76] font-extrabold px-4 py-2.5 rounded-xl border border-[#dfaf27]/40 text-center">
                    {language === 'mr' ? 'केवळ वाचन मोड' : 'Audit View Only'}
                  </span>
                )}
              </div>
            </form>
          )}

          {/* Tab 2: छायाचित्रे (2 Required Session Photos) */}
          {activeTab === 'PHOTOS' && (
            <div className="p-4 sm:p-6 space-y-4">
              {/* Informational Guidance Banner */}
              <div className="bg-[#f0da9a]/30 p-3.5 rounded-xl border border-[#dfaf27]/40 text-xs text-[#233d76] leading-relaxed flex items-start space-x-2.5">
                <Camera className="w-4 h-4 text-[#233d76] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {language === 'mr'
                      ? `सत्र ${activeSessionNumber} (इयत्ता ${cleanStandard}-${cleanDivision}) साठी दोन्ही आवश्यक सत्र फोटो जोडा.`
                      : `Upload both required Session Photos for Session ${activeSessionNumber} (Std ${cleanStandard}-${cleanDivision}).`}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {language === 'mr'
                      ? 'दोन्ही सत्र फोटो अपलोड केल्याशिवाय सत्र सेव्ह किंवा अपडेट करता येणार नाही.'
                      : 'The session cannot be saved or updated until both required session photos are uploaded.'}
                  </p>
                </div>
              </div>

              {photoValidationError && (
                <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 text-xs font-bold">
                  {photoValidationError}
                </div>
              )}

              {/* 2 Dedicated Required Session Photo Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {photoSlots.map((slot) => {
                  const isMissing = !slot.url;
                  return (
                    <div
                      key={slot.key}
                      className={`relative rounded-2xl border p-4 flex flex-col justify-between transition-all ${
                        isMissing && !isTrustAdmin
                          ? 'bg-rose-50/30 border-rose-200'
                          : 'bg-white border-slate-200 shadow-2xs'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <div className="flex items-center space-x-2 min-w-0">
                            <div className="relative w-8 h-8 rounded-lg bg-[#233d76]/10 text-[#233d76] flex items-center justify-center shrink-0">
                              <ImageIcon className="w-4 h-4" />
                              {isMissing && !isTrustAdmin && (
                                <PendingDot
                                  title={language === 'mr' ? 'अपलोड आवश्यक' : 'Required photo'}
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-xs font-extrabold text-slate-900 leading-tight">
                                {slot.title} {!isTrustAdmin && <span className="text-rose-600">*</span>}
                              </h4>
                              <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                                {slot.subtitle}
                              </p>
                            </div>
                          </div>

                          {isMissing ? (
                            !isTrustAdmin && (
                              <span className="inline-flex items-center space-x-1 text-[10px] font-extrabold text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                                <PendingDot placement="inline" />
                                <span>{language === 'mr' ? 'आवश्यक' : 'Required'}</span>
                              </span>
                            )
                          ) : (
                            <span className="inline-flex items-center space-x-1 text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                              <Check className="w-3 h-3" />
                              <span>{language === 'mr' ? 'पूर्ण' : 'Done'}</span>
                            </span>
                          )}
                        </div>

                        {slot.url ? (
                          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                            <img
                              src={isSafeMediaUrl(slot.url) ? slot.url : ''}
                              alt={slot.title}
                              className="w-full h-44 object-cover"
                            />
                            {!isTrustAdmin && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSlotPhoto(slot.key)}
                                className="absolute top-2 right-2 p-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white shadow-md cursor-pointer transition-colors"
                                title={language === 'mr' ? 'फोटो हटवा' : 'Remove Photo'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="border-2 border-dashed border-slate-300 bg-white rounded-xl p-5 text-center space-y-2.5">
                            <Camera className="w-7 h-7 mx-auto text-slate-400" />
                            <p className="text-[11px] font-semibold text-slate-600">
                              {isTrustAdmin
                                ? language === 'mr'
                                  ? 'अद्याप फोटो अपलोड झालेला नाही'
                                  : 'Awaiting photo upload'
                                : language === 'mr'
                                ? 'कॅमेरा किंवा गॅलरीतून फोटो निवडा'
                                : 'Take photo or choose from gallery'}
                            </p>
                            {!isTrustAdmin && (
                              <label
                                htmlFor={slot.inputId}
                                className="inline-flex items-center space-x-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-4 py-2 rounded-xl shadow-xs transition-colors cursor-pointer"
                              >
                                <Upload className="w-3.5 h-3.5 text-[#dfaf27]" />
                                <span>{language === 'mr' ? '+ फोटो जोडा' : '+ Upload Photo'}</span>
                                <input
                                  id={slot.inputId}
                                  name={slot.inputId}
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  capture="environment"
                                  onChange={(e) => handleSlotPhotoUpload(slot.key, e)}
                                  className="hidden"
                                />
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Submit / Save Button for Photos Tab */}
              <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200 mt-2">
                <span
                  className={`text-xs font-semibold ${
                    !hasAllRequiredPhotos && !isTrustAdmin ? 'text-rose-700' : 'text-slate-600'
                  }`}
                >
                  {isTrustAdmin
                    ? language === 'mr'
                      ? `एकूण ${uploadedPhotoCount} / २ फोटो उपलब्ध आहेत.`
                      : `${uploadedPhotoCount} / 2 photos attached.`
                    : hasAllRequiredPhotos
                    ? language === 'mr'
                      ? 'दोन्ही आवश्यक सत्र फोटो जोडले आहेत. सेव्ह करण्यासाठी बटण दाबा.'
                      : 'Both required session photos uploaded. Ready to save session.'
                    : language === 'mr'
                    ? `सेव्ह/अपडेट करण्यासाठी अजून ${2 - uploadedPhotoCount} आवश्यक सत्र फोटो बाकी आहेत.`
                    : `Upload remaining ${2 - uploadedPhotoCount} required session photo(s) before saving or updating.`}
                </span>

                {!isTrustAdmin ? (
                  <button
                    type="button"
                    disabled={!hasAllRequiredPhotos}
                    onClick={() => handleSaveLog()}
                    className={`flex items-center justify-center space-x-2 font-bold text-sm px-6 py-3 rounded-xl shadow-xs transition-colors w-full sm:w-auto ${
                      hasAllRequiredPhotos
                        ? 'bg-[#233d76] hover:bg-[#1b2f5c] text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Save className={`w-4 h-4 ${hasAllRequiredPhotos ? 'text-[#dfaf27]' : 'text-slate-400'}`} />
                    <span>
                      {language === 'mr'
                        ? `छायाचित्रे व सत्र ${activeSessionNumber} नोंद सेव्ह करा`
                        : `Save Photos & Session ${activeSessionNumber} Log`}
                    </span>
                  </button>
                ) : (
                  <span className="text-xs bg-[#f0da9a]/60 text-[#233d76] font-extrabold px-4 py-2.5 rounded-xl border border-[#dfaf27]/40 text-center">
                    {language === 'mr' ? 'केवळ वाचन मोड' : 'Audit View Only'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      <ActionToast
        message={
          saveSuccess
            ? language === 'mr'
              ? `सत्र ${activeSessionNumber} ची नोंद यशस्वीपणे सेव्ह झाली!`
              : `Session ${activeSessionNumber} log saved successfully!`
            : null
        }
        flashKey={toastKey}
        onDismiss={() => setSaveSuccess(false)}
        actionLabel={
          activeSessionNumber < allSessionSlots.length
            ? language === 'mr'
              ? `सत्र ${activeSessionNumber + 1} →`
              : `Next: #${activeSessionNumber + 1} →`
            : undefined
        }
        onAction={activeSessionNumber < allSessionSlots.length ? handleNextSession : undefined}
      />
    </div>
  );
};
