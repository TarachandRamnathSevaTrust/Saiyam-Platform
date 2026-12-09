import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { PaperType } from '@saiyam/shared';
import { ActiveSchoolBanner } from './ActiveSchoolBanner';
import { ActionToast } from '../common/ActionToast';
import { getScopedSchoolsForUser, canEditFieldRecords } from '../../lib/userGuards';
import { matchesFinancialYear } from '../../lib/formatters';
import {
  Check,
  RotateCcw,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Save,
  UserPlus,
  Search,
  FileText,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface Props {
  onBack?: () => void;
  onNavigate?: (tab: string) => void;
}

export const AssessmentDataEntry: React.FC<Props> = ({ onBack, onNavigate }) => {
  const {
    selectedSchool,
    setSelectedSchool,
    schools,
    organizations,
    students,
    questions,
    saveAssessmentSubmission,
    assessmentPairs,
    language,
    financialYear,
    currentUser,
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

  // 1. Default to Paper 1 (MKMH) as expected by field trainers
  const [phase, setPhase] = useState<'PRE' | 'POST'>('PRE');
  const [selectedPaper, setSelectedPaper] = useState<PaperType>('MKMH');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  // Local state for answers being entered
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [toastKey, setToastKey] = useState<number>(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepperCardRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef<number>(0);
  const scrollAccumRef = useRef<number>(0);
  const [showFloatingStudentBar, setShowFloatingStudentBar] = useState(false);
  const [floatingTopOffset, setFloatingTopOffset] = useState(88);

  // Release focus from any descendant inside the floating bar before hiding it
  useEffect(() => {
    if (!showFloatingStudentBar && floatingBarRef.current) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && floatingBarRef.current.contains(activeEl)) {
        activeEl.blur();
      }
    }
  }, [showFloatingStudentBar]);

  // Student filter & search for easy navigation
  const [divisionSelection, setDivisionSelection] = useState<{ schoolId?: string; key: string }>({
    key: 'ALL',
  });
  const selectedDivisionKey =
    divisionSelection.schoolId === activeSchool?.id ? divisionSelection.key : 'ALL';
  const setSelectedDivisionKey = (key: string) =>
    setDivisionSelection({ schoolId: activeSchool?.id, key });
  const [studentFilter, setStudentFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [openStudentMenuId, setOpenStudentMenuId] = useState<string | null>(null);
  const [studentMenuSearch, setStudentMenuSearch] = useState('');

  useEffect(() => {
    if (!openStudentMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest(`[data-student-menu="${openStudentMenuId}"]`)) {
        setOpenStudentMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openStudentMenuId]);

  const allSchoolStudents = activeSchool
    ? students
        .filter((s) => s.schoolId === activeSchool.id)
        .sort((a, b) => a.bundleSequenceNo - b.bundleSequenceNo)
    : [];

  const divisionOptions = Array.from(
    new Map(
      allSchoolStudents.map((s) => {
        const std = (s.standard || '').trim() || '8';
        const div = (s.division || '').trim().toUpperCase() || 'A';
        const key = `${std}-${div}`;
        return [key, { key, standard: std, division: div }];
      })
    ).values()
  )
    .map((opt) => ({
      ...opt,
      count: allSchoolStudents.filter(
        (s) =>
          `${(s.standard || '').trim() || '8'}-${(s.division || '').trim().toUpperCase() || 'A'}` ===
          opt.key
      ).length,
    }))
    .sort((a, b) => a.key.localeCompare(b.key));

  const schoolStudents =
    selectedDivisionKey === 'ALL'
      ? allSchoolStudents
      : allSchoolStudents.filter(
          (s) =>
            `${(s.standard || '').trim() || '8'}-${(s.division || '').trim().toUpperCase() || 'A'}` ===
            selectedDivisionKey
        );

  const activeStudent =
    schoolStudents.find((s) => s.id === selectedStudentId) || schoolStudents[0];
  const paperQuestions = questions.filter((q) => q.paperType === selectedPaper);

  const activePair = assessmentPairs.find(
    (p) => p.studentId === activeStudent?.id && p.paperType === selectedPaper
  );
  const savedRecord = phase === 'PRE' ? activePair?.preTest : activePair?.postTest;

  // Student stepper calculation (Sequential physical paper grading S-1, S-2...)
  const currentStudentIndex = activeStudent
    ? schoolStudents.findIndex((s) => s.id === activeStudent.id)
    : -1;
  const hasPrevStudent = currentStudentIndex > 0;
  const hasNextStudent =
    currentStudentIndex >= 0 && currentStudentIndex < schoolStudents.length - 1;
  const prevStudent = hasPrevStudent ? schoolStudents[currentStudentIndex - 1] : null;
  const nextStudent = hasNextStudent ? schoolStudents[currentStudentIndex + 1] : null;

  // Statistics per paper
  const getPaperStats = (pType: PaperType) => {
    const done = schoolStudents.filter((st) => {
      const pair = assessmentPairs.find(
        (p) => p.studentId === st.id && p.paperType === pType
      );
      return phase === 'PRE' ? Boolean(pair?.preTest) : Boolean(pair?.postTest);
    }).length;
    return { done, total: schoolStudents.length };
  };

  const mkmhStats = getPaperStats('MKMH');
  const mmatStats = getPaperStats('MMAT');
  const ertStats = getPaperStats('ERT');

  // Filtered student list for left sidebar
  const filteredStudents = schoolStudents.filter((st) => {
    const pair = assessmentPairs.find(
      (p) => p.studentId === st.id && p.paperType === selectedPaper
    );
    const isDone = phase === 'PRE' ? Boolean(pair?.preTest) : Boolean(pair?.postTest);

    if (studentFilter === 'PENDING' && isDone) return false;
    if (studentFilter === 'DONE' && !isDone) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchesName = st.fullName.toLowerCase().includes(q);
      const matchesBundle =
        `s-${st.bundleSequenceNo}`.includes(q) || `${st.bundleSequenceNo}` === q;
      return matchesName || matchesBundle;
    }
    return true;
  });

  const activeStudentId = activeStudent?.id;

  // Auto-populate saved answers whenever activeStudent, selectedPaper, phase, or assessmentPairs change
  useEffect(() => {
    if (!activeStudentId) {
      queueMicrotask(() => setAnswers({}));
      return;
    }

    // 1. Look in local assessmentPairs first for instant response
    const pair = assessmentPairs.find(
      (p) => p.studentId === activeStudentId && p.paperType === selectedPaper
    );
    const record = phase === 'PRE' ? pair?.preTest : pair?.postTest;

    if (record?.responses && record.responses.length > 0) {
      const map: Record<string, string> = {};
      record.responses.forEach((r) => {
        if (r.selectedOptionCode) {
          map[r.questionId] = r.selectedOptionCode;
        }
      });
      queueMicrotask(() => setAnswers(map));
      return;
    }

    // 2. Query Supabase backend if not in memory
    if (apiService.isConnected()) {
      let active = true;
      apiService
        .getStudentAssessmentResponses(activeStudentId, selectedPaper, phase)
        .then((backendMap) => {
          if (!active) return;
          if (backendMap && Object.keys(backendMap).length > 0) {
            setAnswers(backendMap);
          } else {
            setAnswers({});
          }
        })
        .catch(() => {
          if (active) setAnswers({});
        });
      return () => {
        active = false;
      };
    } else {
      queueMicrotask(() => setAnswers({}));
    }
  }, [activeStudentId, selectedPaper, phase, assessmentPairs]);

  // Navigate directly to a student and scroll to top
  const goToStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setSaveMessage(null);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrevStudent = () => {
    if (prevStudent) {
      goToStudent(prevStudent.id);
    }
  };

  const handleNextStudent = () => {
    if (nextStudent) {
      goToStudent(nextStudent.id);
    }
  };

  // Toggle answer selection (Clicking once selects; clicking again unselects it)
  const handleSelectOption = (questionId: string, optionCode: string) => {
    setAnswers((prev) => {
      const current = prev[questionId];
      if (current === optionCode) {
        const copy = { ...prev };
        delete copy[questionId];
        return copy;
      }
      return { ...prev, [questionId]: optionCode };
    });
  };

  // Save handler with optional auto-advance to next student
  const handleSave = (advanceToNext: boolean = false) => {
    if (!activeStudent) return;

    const payload = paperQuestions.map((q) => ({
      questionId: q.id,
      questionNumber: q.questionNumber,
      selectedOptionCode: answers[q.id],
    }));

    saveAssessmentSubmission(activeStudent.id, selectedPaper, phase, payload);

    if (advanceToNext && nextStudent) {
      setSaveMessage(
        language === 'mr'
          ? `✓ S-${activeStudent.bundleSequenceNo} (${activeStudent.fullName}) सेव्ह झाले! आता पुढील विद्यार्थी S-${nextStudent.bundleSequenceNo} (${nextStudent.fullName}) चा पेपर समोर आहे.`
          : `✓ S-${activeStudent.bundleSequenceNo} (${activeStudent.fullName}) saved! Now grading S-${nextStudent.bundleSequenceNo} (${nextStudent.fullName}).`
      );
      setSelectedStudentId(nextStudent.id);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      setSaveMessage(
        language === 'mr'
          ? `✓ S-${activeStudent.bundleSequenceNo} (${activeStudent.fullName}) यशस्वीरित्या सेव्ह झाले!`
          : `✓ S-${activeStudent.bundleSequenceNo} (${activeStudent.fullName}) saved successfully!`
      );
    }

    setToastKey((k) => k + 1);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      setSaveMessage(null);
    }, 4500);
  };

  const answeredCount = paperQuestions.filter((q) => Boolean(answers[q.id])).length;
  const currentPaperStats = getPaperStats(selectedPaper);

  // Show floating student switcher on upward scroll while past the inline stepper;
  // use asymmetric hysteresis (18px up to reveal, 90px down to hide) so small nudges don't dismiss it.
  useEffect(() => {
    if (typeof window === 'undefined' || !activeStudentId) {
      queueMicrotask(() => setShowFloatingStudentBar(false));
      return;
    }

    lastScrollYRef.current = window.scrollY;
    scrollAccumRef.current = 0;

    const getStickyNavBottom = () => {
      const stickyBar = document.getElementById('app-top-sticky-bar');
      if (stickyBar) {
        return Math.max(0, Math.round(stickyBar.getBoundingClientRect().bottom));
      }
      const headerEl = document.querySelector('header');
      return headerEl ? Math.max(0, Math.round(headerEl.getBoundingClientRect().bottom)) : 0;
    };

    const handleScrollOrResize = () => {
      const currentY = window.scrollY;
      const topOffset = getStickyNavBottom();
      setFloatingTopOffset((prev) => (prev !== topOffset ? topOffset : prev));

      const stepperEl = stepperCardRef.current;
      if (!stepperEl) {
        setShowFloatingStudentBar(false);
        lastScrollYRef.current = currentY;
        scrollAccumRef.current = 0;
        return;
      }

      const stepperBottom = stepperEl.getBoundingClientRect().bottom;
      const isPastStepper = stepperBottom <= topOffset + 4;

      if (!isPastStepper) {
        setShowFloatingStudentBar(false);
        lastScrollYRef.current = currentY;
        scrollAccumRef.current = 0;
        return;
      }

      const step = currentY - lastScrollYRef.current;
      lastScrollYRef.current = currentY;
      if (step === 0) return;

      // Reset accumulated scroll distance whenever direction reverses
      if ((step > 0 && scrollAccumRef.current < 0) || (step < 0 && scrollAccumRef.current > 0)) {
        scrollAccumRef.current = 0;
      }
      scrollAccumRef.current += step;

      if (scrollAccumRef.current <= -18) {
        setShowFloatingStudentBar(true);
        scrollAccumRef.current = 0;
      } else if (scrollAccumRef.current >= 90) {
        setShowFloatingStudentBar(false);
        scrollAccumRef.current = 0;
      }
    };

    handleScrollOrResize();
    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [activeStudentId, selectedPaper, phase]);

  const selectPhase = (nextPhase: 'PRE' | 'POST', scrollTop = false) => {
    setPhase(nextPhase);
    setSaveMessage(null);
    if (scrollTop && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const selectPaper = (nextPaper: PaperType, scrollTop = false) => {
    setSelectedPaper(nextPaper);
    setSaveMessage(null);
    if (scrollTop && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const paperOptions: { type: PaperType; numLabel: string; stats: { done: number; total: number } }[] = [
    { type: 'MKMH', numLabel: language === 'mr' ? 'चाचणी १ • MKMH' : 'Paper 1 • MKMH', stats: mkmhStats },
    { type: 'MMAT', numLabel: language === 'mr' ? 'चाचणी २ • MMAT' : 'Paper 2 • MMAT', stats: mmatStats },
    { type: 'ERT', numLabel: language === 'mr' ? 'चाचणी ३ • ERT' : 'Paper 3 • ERT', stats: ertStats },
  ];

  const renderSaveActions = (compact = false) => {
    if (!activeStudent || isTrustAdmin) return null;
    const primaryBtn = hasNextStudent && nextStudent ? (
      <button
        type="button"
        onClick={() => handleSave(true)}
        className={`${
          compact ? 'w-full py-2 px-3' : 'flex-1 sm:flex-initial px-5 py-2.5'
        } inline-flex items-center justify-center space-x-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer`}
      >
        <Save className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
        <span className="truncate">
          {language === 'mr'
            ? `सेव्ह व पुढील (S-${nextStudent.bundleSequenceNo}) →`
            : `Save & Next (S-${nextStudent.bundleSequenceNo}) →`}
        </span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => handleSave(false)}
        className={`${
          compact ? 'w-full py-2 px-3' : 'flex-1 sm:flex-initial px-5 py-2.5'
        } inline-flex items-center justify-center space-x-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer`}
      >
        <Check className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
        <span className="truncate">
          {language === 'mr' ? 'सेव्ह करा (शेवटचा) ✓' : 'Save Final Student ✓'}
        </span>
      </button>
    );

    const secondaryBtn = (
      <button
        type="button"
        onClick={() => handleSave(false)}
        className={`${
          compact ? 'w-full py-1.5 px-3' : 'flex-1 sm:flex-initial px-4 py-2.5'
        } inline-flex items-center justify-center space-x-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer`}
      >
        <Save className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span>{language === 'mr' ? 'फक्त सेव्ह करा' : 'Save Only'}</span>
      </button>
    );

    return compact ? (
      <div className="space-y-1.5">
        {primaryBtn}
        {secondaryBtn}
      </div>
    ) : (
      <>
        {secondaryBtn}
        {primaryBtn}
      </>
    );
  };

  const renderStudentStepperControls = (selectId: string) => {
    if (!activeStudent) return null;
    return (
      <div className="flex items-center justify-between gap-2">
        {/* Previous Student Button */}
        <button
          type="button"
          disabled={!hasPrevStudent}
          onClick={handlePrevStudent}
          className={`inline-flex items-center justify-center space-x-1 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
            hasPrevStudent
              ? 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer shadow-2xs'
              : 'border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed'
          }`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">
            {language === 'mr'
              ? prevStudent
                ? `S-${prevStudent.bundleSequenceNo}`
                : 'मागील'
              : prevStudent
              ? `S-${prevStudent.bundleSequenceNo}`
              : 'Prev'}
          </span>
        </button>

        {/* Active Student Custom Dropdown Jumper & Info */}
        <div className="flex-1 min-w-0 relative" data-student-menu={selectId}>
          {(() => {
            const activeIdx = schoolStudents.findIndex((s) => s.id === activeStudent.id);
            const activePair = assessmentPairs.find(
              (p) => p.studentId === activeStudent.id && p.paperType === selectedPaper
            );
            const activeRec = phase === 'PRE' ? activePair?.preTest : activePair?.postTest;
            const isMenuOpen = openStudentMenuId === selectId;
            const qMenu = studentMenuSearch.trim().toLowerCase();
            const menuStudents = qMenu
              ? schoolStudents.filter(
                  (st) =>
                    st.fullName.toLowerCase().includes(qMenu) ||
                    `s-${st.bundleSequenceNo}`.includes(qMenu) ||
                    `${st.bundleSequenceNo}` === qMenu
                )
              : schoolStudents;

            return (
              <>
                <button
                  id={selectId}
                  type="button"
                  onClick={() => {
                    setStudentMenuSearch('');
                    setOpenStudentMenuId(isMenuOpen ? null : selectId);
                  }}
                  className="w-full text-xs font-bold text-[#233d76] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl py-2 px-3 flex items-center justify-between gap-2 cursor-pointer focus:ring-1 focus:ring-[#233d76] transition-colors"
                >
                  <span className="truncate">
                    {activeIdx + 1}. {activeRec ? '✓ ' : '○ '}S-{activeStudent.bundleSequenceNo}:{' '}
                    {activeStudent.fullName}{' '}
                    {activeRec ? `(${activeRec.scorePercentage}%)` : ''}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isMenuOpen && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl z-40 overflow-hidden">
                    {schoolStudents.length > 6 && (
                      <div className="p-2 border-b border-slate-100 bg-slate-50">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                          <input
                            type="text"
                            value={studentMenuSearch}
                            onChange={(e) => setStudentMenuSearch(e.target.value)}
                            placeholder={
                              language === 'mr' ? 'नाव किंवा S-क्र. शोधा...' : 'Search name or S-#'
                            }
                            className="w-full text-xs pl-8 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-[#233d76]"
                            autoFocus
                          />
                        </div>
                      </div>
                    )}
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {menuStudents.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-400">
                          {language === 'mr' ? 'विद्यार्थी सापडला नाही' : 'No matching student'}
                        </div>
                      ) : (
                        menuStudents.map((st) => {
                          const origIdx = schoolStudents.findIndex((x) => x.id === st.id);
                          const pair = assessmentPairs.find(
                            (p) => p.studentId === st.id && p.paperType === selectedPaper
                          );
                          const record = phase === 'PRE' ? pair?.preTest : pair?.postTest;
                          const isDone = Boolean(record);
                          const isSelected = st.id === activeStudent.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => {
                                goToStudent(st.id);
                                setOpenStudentMenuId(null);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#233d76] text-white font-bold'
                                  : 'text-slate-800 hover:bg-[#f0da9a]/30 font-semibold'
                              }`}
                            >
                              <span className="truncate">
                                {origIdx + 1}. S-{st.bundleSequenceNo} : {st.fullName}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  isSelected
                                    ? 'bg-white/20 text-[#f0da9a]'
                                    : isDone
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {isDone
                                  ? `${record?.scorePercentage}%`
                                  : language === 'mr'
                                  ? 'बाकी'
                                  : 'Pending'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* Next Student Button */}
        <button
          type="button"
          disabled={!hasNextStudent}
          onClick={handleNextStudent}
          className={`inline-flex items-center justify-center space-x-1 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
            hasNextStudent
              ? 'border-slate-300 bg-white hover:bg-slate-50 text-[#233d76] cursor-pointer shadow-2xs font-extrabold'
              : 'border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed'
          }`}
        >
          <span className="hidden sm:inline">
            {language === 'mr'
              ? nextStudent
                ? `S-${nextStudent.bundleSequenceNo}`
                : 'पुढील'
              : nextStudent
              ? `S-${nextStudent.bundleSequenceNo}`
              : 'Next'}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  };

  if (!activeSchool) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-xl mx-auto shadow-2xs">
        <p className="text-slate-600 font-semibold mb-3">
          {language === 'mr' ? 'कोणतीही शाळा उपलब्ध नाही.' : 'No schools available.'}
        </p>
        {onBack && (
          <button
            onClick={onBack}
            className="text-xs bg-[#233d76] text-white font-bold py-2 px-4 rounded-xl cursor-pointer"
          >
            {language === 'mr' ? '← शाळा यादीकडे जा' : '← Back to Schools'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full">
      {/* Scroll-Up Floating Student Switcher Header (Mobile/Tablet; desktop uses sticky sidebar) */}
      {activeStudent && (
        <div
          ref={floatingBarRef}
          style={{ top: `${floatingTopOffset}px` }}
          inert={!showFloatingStudentBar}
          className={`lg:hidden fixed inset-x-0 z-[19] px-3 sm:px-8 pt-2 transition-all duration-200 ease-out pointer-events-none ${
            showFloatingStudentBar ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'
          }`}
        >
          <div
            className={`max-w-[1650px] mx-auto ${
              showFloatingStudentBar ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div className="bg-white/95 backdrop-blur-md rounded-2xl border-2 border-[#233d76]/20 shadow-lg p-2 sm:p-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                {/* Quick Pre / Post Toggle */}
                <div className="bg-slate-100 p-0.5 rounded-lg flex items-center space-x-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => selectPhase('PRE', true)}
                    className={`px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-bold transition-all cursor-pointer ${
                      phase === 'PRE'
                        ? 'bg-[#233d76] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {language === 'mr' ? 'पूर्व' : 'Pre'}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPhase('POST', true)}
                    className={`px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-bold transition-all cursor-pointer ${
                      phase === 'POST'
                        ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {language === 'mr' ? 'उत्तर' : 'Post'}
                  </button>
                </div>

                {/* Quick Paper Selector (MKMH / MMAT / ERT) */}
                <div className="bg-slate-100 p-0.5 rounded-lg flex items-center space-x-0.5 shrink-0">
                  {paperOptions.map((p) => (
                    <button
                      key={p.type}
                      type="button"
                      onClick={() => selectPaper(p.type, true)}
                      className={`px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${
                        selectedPaper === p.type
                          ? 'bg-[#233d76] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {p.type}
                    </button>
                  ))}
                </div>

                {/* Answered Count Pill */}
                <span className="text-[10px] sm:text-[11px] font-extrabold text-[#233d76] bg-[#f0da9a]/50 border border-[#dfaf27]/40 px-2 py-0.5 rounded-full shrink-0 ml-auto sm:ml-0">
                  {answeredCount}/{paperQuestions.length}
                </span>
              </div>
              {renderStudentStepperControls('assessment-floating-student-select')}
            </div>
          </div>
        </div>
      )}

      {/* Top Header & Prominent Active School Banner */}
      <ActiveSchoolBanner
        title={language === 'mr' ? 'विद्यार्थी चाचण्या नोंदणी (Pre / Post Tests)' : 'Pre & Post Assessments Entry'}
        activeSchool={activeSchool}
        availableSchools={availableSchools}
        onSelectSchool={(found) => {
          setSelectedSchool(found);
          setSelectedStudentId('');
          setAnswers({});
        }}
        selectId="assessment-school-select"
        language={language}
        onBack={onBack}
        actions={
          <div className="hidden sm:inline-flex items-center space-x-1.5 text-xs text-[#233d76] bg-[#f0da9a]/40 px-3 py-2 rounded-xl border border-[#dfaf27]/40 font-semibold shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
            <span>
              {language === 'mr'
                ? 'बंडल क्रमानुसार (S-1, S-2...) सलग उत्तरे भरा'
                : 'Enter marks sequentially (S-1, S-2...)'}
            </span>
          </div>
        }
      />

      {/* Compact Assessment Mode Toolbar (Pre/Post Phase & 3 Test Papers) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-2.5 sm:p-3 space-y-2">
        {/* Row 1: Phase Segmented Buttons */}
        <div className="bg-slate-100 p-1 rounded-xl flex space-x-1">
          <button
            type="button"
            onClick={() => selectPhase('PRE')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              phase === 'PRE'
                ? 'bg-[#233d76] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{language === 'mr' ? '१. पूर्व चाचणी (सत्राच्या आधी)' : '1. Pre-Test (Baseline)'}</span>
            {phase === 'PRE' && <CheckCircle2 className="w-3.5 h-3.5 text-[#dfaf27]" />}
          </button>
          <button
            type="button"
            onClick={() => selectPhase('POST')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              phase === 'POST'
                ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{language === 'mr' ? '२. उत्तर चाचणी (सत्राच्या नंतर)' : '2. Post-Test (Outcome)'}</span>
            {phase === 'POST' && <CheckCircle2 className="w-3.5 h-3.5 text-[#233d76]" />}
          </button>
        </div>

        {/* Row 2: 3 Papers Pills with Live Counts */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {paperOptions.map((paper) => (
            <button
              key={paper.type}
              type="button"
              onClick={() => selectPaper(paper.type)}
              className={`py-2 px-1 rounded-xl text-center border transition-all cursor-pointer ${
                selectedPaper === paper.type
                  ? 'bg-[#233d76] text-white border-[#233d76] font-bold shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className="block text-xs font-black truncate">{paper.numLabel}</span>
              <span
                className={`block text-[10px] ${
                  selectedPaper === paper.type ? 'text-[#f0da9a]' : 'text-slate-500'
                }`}
              >
                {paper.stats.done}/{paper.stats.total} {language === 'mr' ? 'पूर्ण' : 'done'}
              </span>
            </button>
          ))}
        </div>

        {/* Row 3: Division Filter Pills */}
        {divisionOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-0.5">
              {language === 'mr' ? 'तुकडी:' : 'Division:'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDivisionKey('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                selectedDivisionKey === 'ALL'
                  ? 'bg-[#233d76] text-white border-[#233d76] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {language === 'mr'
                ? `सर्व (${allSchoolStudents.length})`
                : `All (${allSchoolStudents.length})`}
            </button>
            {divisionOptions.map((divOpt) => (
              <button
                key={divOpt.key}
                type="button"
                onClick={() => setSelectedDivisionKey(divOpt.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  selectedDivisionKey === divOpt.key
                    ? 'bg-[#233d76] text-white border-[#233d76] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {language === 'mr'
                  ? `इ. ${divOpt.key} (${divOpt.count})`
                  : `${divOpt.key} (${divOpt.count})`}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Section: Sticky PC Control Sidebar (Left) + Question Paper Stepper (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Sticky Student & Paper Control Panel (Desktop only) */}
        <div
          style={{
            top: `${floatingTopOffset + 12}px`,
            maxHeight: `calc(100vh - ${floatingTopOffset + 24}px)`,
          }}
          className="hidden lg:flex lg:col-span-4 lg:sticky bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex-col"
        >
          {/* Compact Active Context & Quick Mode Bar */}
          <div className="p-3 bg-[#233d76] text-white space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] uppercase tracking-wider text-[#f0da9a] font-bold block">
                  {language === 'mr' ? 'सध्याचे मूल्यमापन' : 'Active Grading'}
                </span>
                <p className="text-xs font-extrabold truncate">
                  {activeStudent
                    ? `S-${activeStudent.bundleSequenceNo} • ${activeStudent.fullName}`
                    : language === 'mr'
                    ? 'विद्यार्थी नाही'
                    : 'No student'}
                </p>
              </div>
              {activeStudent && (
                <span className="text-[11px] font-black bg-[#dfaf27] text-[#233d76] px-2 py-0.5 rounded-full shrink-0">
                  {answeredCount}/{paperQuestions.length}
                </span>
              )}
            </div>

            {/* Quick Pre/Post + Paper Switcher */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="bg-[#1a2d57] p-0.5 rounded-lg flex items-center space-x-0.5">
                <button
                  type="button"
                  onClick={() => selectPhase('PRE', true)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                    phase === 'PRE' ? 'bg-white text-[#233d76]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {language === 'mr' ? 'पूर्व' : 'Pre'}
                </button>
                <button
                  type="button"
                  onClick={() => selectPhase('POST', true)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                    phase === 'POST' ? 'bg-[#dfaf27] text-[#233d76] font-black' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {language === 'mr' ? 'उत्तर' : 'Post'}
                </button>
              </div>

              <div className="bg-[#1a2d57] p-0.5 rounded-lg flex items-center space-x-0.5">
                {paperOptions.map((p) => (
                  <button
                    key={p.type}
                    type="button"
                    onClick={() => selectPaper(p.type, true)}
                    className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition-all cursor-pointer ${
                      selectedPaper === p.type
                        ? 'bg-white text-[#233d76]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {p.type}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center space-x-1.5">
                <span>{language === 'mr' ? 'विद्यार्थी यादी (बंडल क्रम)' : 'Student Bundle Roster'}</span>
              </h4>
              <span className="text-[11px] font-bold text-[#233d76] bg-[#f0da9a]/50 px-2 py-0.5 rounded">
                {currentPaperStats.done} / {currentPaperStats.total} {language === 'mr' ? 'पूर्ण' : 'Graded'}
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-[#233d76] h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: `${
                    currentPaperStats.total > 0
                      ? (currentPaperStats.done / currentPaperStats.total) * 100
                      : 0
                  }%`,
                }}
              />
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                id="assessment-student-search"
                name="studentSearch"
                aria-label={language === 'mr' ? 'विद्यार्थी नाव किंवा S-क्र. शोधा' : 'Search by name or S-number'}
                type="text"
                placeholder={
                  language === 'mr'
                    ? 'विद्यार्थी नाव किंवा S-क्र. शोधा...'
                    : 'Search by name or S-number...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-8 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#233d76]"
              />
            </div>

            {/* Division Filter Chips */}
            {divisionOptions.length > 0 && (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedDivisionKey('ALL')}
                  className={`text-[10px] font-bold px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    selectedDivisionKey === 'ALL'
                      ? 'bg-[#233d76] text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {language === 'mr'
                    ? `सर्व तुकड्या (${allSchoolStudents.length})`
                    : `All Div (${allSchoolStudents.length})`}
                </button>
                {divisionOptions.map((divOpt) => (
                  <button
                    key={divOpt.key}
                    type="button"
                    onClick={() => setSelectedDivisionKey(divOpt.key)}
                    className={`text-[10px] font-bold px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                      selectedDivisionKey === divOpt.key
                        ? 'bg-[#233d76] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {divOpt.key} ({divOpt.count})
                  </button>
                ))}
              </div>
            )}

            {/* Quick Filter Chips */}
            <div className="flex space-x-1">
              <button
                type="button"
                onClick={() => setStudentFilter('ALL')}
                className={`text-[10px] font-bold px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  studentFilter === 'ALL'
                    ? 'bg-[#233d76] text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {language === 'mr' ? `सर्व (${schoolStudents.length})` : `All (${schoolStudents.length})`}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('PENDING')}
                className={`text-[10px] font-bold px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  studentFilter === 'PENDING'
                    ? 'bg-amber-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {language === 'mr'
                  ? `शिल्लक (${schoolStudents.length - currentPaperStats.done})`
                  : `Pending (${schoolStudents.length - currentPaperStats.done})`}
              </button>
              <button
                type="button"
                onClick={() => setStudentFilter('DONE')}
                className={`text-[10px] font-bold px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  studentFilter === 'DONE'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {language === 'mr'
                  ? `पूर्ण (${currentPaperStats.done})`
                  : `Done (${currentPaperStats.done})`}
              </button>
            </div>
          </div>

          {/* Student List Items (independently scrollable inside sticky sidebar) */}
          <div className="flex-1 min-h-[120px] overflow-y-auto divide-y divide-slate-100">
            {schoolStudents.length === 0 ? (
              <div className="p-6 text-center text-xs space-y-3">
                <p className="text-slate-500 font-medium">
                  {language === 'mr'
                    ? 'या शाळेत अद्याप विद्यार्थी नोंदवलेले नाहीत'
                    : 'No students registered for this school yet'}
                </p>
                {onNavigate && (
                  <button
                    onClick={() => onNavigate('STUDENTS')}
                    className="inline-flex items-center space-x-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-4 py-2 rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#dfaf27]" />
                    <span>{language === 'mr' ? 'विद्यार्थी नोंदणी करा' : 'Register Students'}</span>
                  </button>
                )}
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {language === 'mr' ? 'कोणतेही विद्यार्थी आढळले नाहीत' : 'No matching students found'}
              </div>
            ) : (
              filteredStudents.map((st) => {
                const isSelected = activeStudent?.id === st.id;
                const pair = assessmentPairs.find(
                  (p) => p.studentId === st.id && p.paperType === selectedPaper
                );
                const record = phase === 'PRE' ? pair?.preTest : pair?.postTest;
                const hasTaken = Boolean(record);

                return (
                  <button
                    key={st.id}
                    onClick={() => goToStudent(st.id)}
                    className={`w-full text-left p-3 flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#f0da9a]/30 border-l-4 border-[#233d76]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 rounded shrink-0 ${
                          isSelected
                            ? 'bg-[#233d76] text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        S-{st.bundleSequenceNo}
                      </span>
                      <div className="truncate">
                        <span
                          className={`text-xs block truncate ${
                            isSelected ? 'font-black text-[#233d76]' : 'font-bold text-slate-800'
                          }`}
                        >
                          {st.fullName}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {st.gender === 'FEMALE'
                            ? language === 'mr'
                              ? 'मुलगी'
                              : 'Female'
                            : language === 'mr'
                            ? 'मुलगा'
                            : 'Male'}
                          {record ? ` • ${record.scorePercentage}%` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 ml-2">
                      {hasTaken ? (
                        <span className="inline-flex items-center space-x-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>{language === 'mr' ? 'पूर्ण' : 'Done'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                          <Clock className="w-3 h-3 text-amber-500" />
                          <span>{language === 'mr' ? 'शिल्लक' : 'Pending'}</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Sticky Sidebar Quick Save Footer (PC only) */}
          {activeStudent && !isTrustAdmin && (
            <div className="p-3 bg-slate-50 border-t border-slate-200 shrink-0">
              {renderSaveActions(true)}
            </div>
          )}
        </div>

        {/* Right Column: Question Paper & Sequential Stepper */}
        <div className="lg:col-span-8 space-y-4">
          {activeStudent ? (
            <>
              {/* Sequential Student Navigation Stepper (With direct dropdown jumper) */}
              <div
                ref={stepperCardRef}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-2.5 sm:p-3.5"
              >
                {renderStudentStepperControls('assessment-active-student-select')}
              </div>

              {/* Success Notification Alert */}
              {saveMessage && (
                <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl p-3.5 text-xs font-bold flex items-center space-x-2.5 shadow-xs animate-in fade-in duration-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>{saveMessage}</span>
                </div>
              )}

              {/* Previously Saved Status Banner */}
              {savedRecord && !saveMessage && (
                <div className="bg-emerald-50/80 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-2xs">
                  <div className="flex items-center space-x-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {language === 'mr'
                        ? `या विद्यार्थ्याची नोंद आधीच सेव्ह आहे: ${savedRecord.answeredCount}/${savedRecord.totalQuestions} उत्तरे • गुण: ${savedRecord.scorePercentage}%`
                        : `Saved assessment: ${savedRecord.answeredCount}/${savedRecord.totalQuestions} answered • Score: ${savedRecord.scorePercentage}%`}
                    </span>
                  </div>
                  <span className="text-[10px] text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded font-bold">
                    {language === 'mr' ? 'पुन्हा बदलू शकता' : 'Editable'}
                  </span>
                </div>
              )}

              {/* Questions Container */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 space-y-4">
                {/* Questions Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#233d76] shrink-0" />
                    <h3 className="font-bold text-sm text-slate-900 truncate">
                      {selectedPaper === 'MKMH' &&
                        (language === 'mr'
                          ? 'चाचणी १: माझे ज्ञान, माझे आरोग्य (MKMH)'
                          : 'Paper 1: My Knowledge, My Health (MKMH)')}
                      {selectedPaper === 'MMAT' &&
                        (language === 'mr'
                          ? 'चाचणी २: व्यसनाधीनता समज व गैरसमज (MMAT)'
                          : 'Paper 2: Myths & Misconceptions Test (MMAT)')}
                      {selectedPaper === 'ERT' &&
                        (language === 'mr'
                          ? 'चाचणी ३: स्व-भावना नियमन चाचणी (ERT)'
                          : 'Paper 3: Emotion Regulation Test (ERT)')}
                    </h3>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <span className="hidden lg:inline-flex items-center text-[11px] font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full">
                      S-{activeStudent.bundleSequenceNo} • {activeStudent.fullName}
                    </span>
                    <span className="text-xs font-extrabold text-[#233d76] bg-[#f0da9a]/40 px-2.5 py-1 rounded-full border border-[#dfaf27]/40">
                      {answeredCount} / {paperQuestions.length}{' '}
                      {language === 'mr' ? 'उत्तरे नोंदवली' : 'answered'}
                    </span>
                  </div>
                </div>

                {/* Dynamic Questions List */}
                <div className="space-y-3 sm:space-y-3.5">
                  {paperQuestions.length === 0 ? (
                    <div className="p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <div className="w-12 h-12 rounded-full bg-[#f0da9a]/40 text-[#233d76] flex items-center justify-center mx-auto mb-3">
                        <Sparkles className="w-6 h-6 text-[#233d76]" />
                      </div>
                      <h4 className="font-bold text-slate-800 text-sm">
                        {language === 'mr'
                          ? `${selectedPaper} चाचणीचे प्रश्न उपलब्ध नाहीत`
                          : `No questions found for ${selectedPaper}`}
                      </h4>
                    </div>
                  ) : (
                    paperQuestions.map((q) => {
                      const selectedCode = answers[q.id];

                      return (
                        <div
                          key={q.id}
                          className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 transition-colors"
                        >
                          <div className="flex items-start justify-between">
                            <p className="text-sm font-semibold text-slate-800 leading-relaxed">
                              <strong className="text-[#233d76] mr-1.5 font-bold">
                                {language === 'mr' ? `प्र. ${q.questionNumber}.` : `Q. ${q.questionNumber}.`}
                              </strong>
                              {language === 'mr' ? q.textMr : q.textEn}
                            </p>

                            {/* Clear/Unselect button */}
                            {selectedCode && (
                              <button
                                type="button"
                                onClick={() => handleSelectOption(q.id, selectedCode)}
                                className="text-[11px] text-slate-400 hover:text-rose-600 flex items-center ml-2 cursor-pointer transition-colors shrink-0"
                                title={language === 'mr' ? 'पर्याय रद्द करा' : 'Clear selection'}
                              >
                                <RotateCcw className="w-3 h-3 mr-0.5" />
                                {language === 'mr' ? 'रद्द' : 'Clear'}
                              </button>
                            )}
                          </div>

                          {/* Dynamic Option Buttons (Auto-adapts to 3 or 4 options) */}
                          <div
                            className={`grid gap-2.5 mt-3.5 ${
                              q.options.length === 4
                                ? 'grid-cols-2 sm:grid-cols-4'
                                : 'grid-cols-3'
                            }`}
                          >
                            {q.options.map((opt) => {
                              const isOptSelected = selectedCode === opt.code;

                              return (
                                <button
                                  key={opt.code}
                                  type="button"
                                  disabled={isTrustAdmin}
                                  onClick={() => handleSelectOption(q.id, opt.code)}
                                  className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center transition-all ${
                                    isTrustAdmin ? 'cursor-default' : 'cursor-pointer'
                                  } ${
                                    isOptSelected
                                      ? 'bg-[#233d76] text-white border-[#233d76] shadow-xs ring-2 ring-[#233d76]/20'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-[#f0da9a]/30'
                                  }`}
                                >
                                  <span>{language === 'mr' ? opt.labelMr : opt.labelEn}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Bottom Action Footer with "Save & Next Student" */}
                {saveMessage && (
                  <div className="bg-emerald-50 border-2 border-emerald-400 text-emerald-900 rounded-xl p-3 text-xs font-bold flex items-center space-x-2 shadow-2xs animate-toast-flash">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{saveMessage}</span>
                  </div>
                )}

                <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 text-center sm:text-left">
                    {isTrustAdmin
                      ? language === 'mr'
                        ? '👁️ विश्वस्त केवळ नोंदी तपासू शकतात (वाचन मोड)'
                        : '👁️ Trust Audit View: Inspection only (read-only mode)'
                      : language === 'mr'
                      ? 'विद्यार्थ्याने सोडवलेल्या प्रत्यक्ष उत्तरांची खात्री करून सेव्ह करा.'
                      : 'Verify student answers before saving.'}
                  </span>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto">
                    {!isTrustAdmin ? (
                      renderSaveActions(false)
                    ) : (
                      <span className="text-xs bg-[#f0da9a]/60 text-[#233d76] font-extrabold px-4 py-2 rounded-xl border border-[#dfaf27]/40">
                        {language === 'mr' ? 'केवळ वाचन मोड' : 'Audit View Only'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-12 text-center text-slate-400 text-xs">
              {language === 'mr' ? 'डावीकडून विद्यार्थी निवडा' : 'Select a student on the left'}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Link to Sessions */}
      {onNavigate && (
        <div className="flex flex-col sm:flex-row justify-between items-center bg-white p-4 rounded-2xl border border-slate-200 gap-3">
          <span className="text-xs text-slate-500">
            {language === 'mr'
              ? 'चाचण्या नोंदवल्यानंतर २५ सत्रांची नोंद करा'
              : 'After recording assessment tests, proceed to log the 25 sessions'}
          </span>
          <button
            onClick={() => onNavigate('SESSIONS')}
            className="flex items-center space-x-1.5 bg-[#dfaf27] hover:bg-[#b88d18] text-[#233d76] font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <span>{language === 'mr' ? '२५ सत्र नोंदींकडे जा →' : '25 Session Logs →'}</span>
          </button>
        </div>
      )}

      <ActionToast
        message={saveMessage}
        flashKey={toastKey}
        onDismiss={() => setSaveMessage(null)}
      />
    </div>
  );
};
