import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { matchesFinancialYear } from '../../lib/formatters';
import { ActionToast } from '../common/ActionToast';
import { SchoolDocsModal } from './SchoolDocsModal';
import { BundleAuditStatus, PaperType, School } from '@saiyam/shared';
import {
  CheckCircle2,
  AlertTriangle,
  Users,
  Calendar,
  BookOpen,
  FileText,
  UserCheck,
  Check,
  RotateCcw,
  Stamp,
  Search,
  Eye,
  ArrowLeft,
  ListChecks,
} from 'lucide-react';

interface BundleAuditDeskProps {
  initialSchoolId?: string;
  initialStudentId?: string;
  onBackToSchools?: () => void;
}

export const BundleAuditDesk: React.FC<BundleAuditDeskProps> = ({
  initialSchoolId,
  initialStudentId,
  onBackToSchools,
}) => {
  const {
    schools,
    students,
    users,
    assessmentPairs,
    sessionLogs,
    schoolDocuments,
    questions,
    bundleAudits,
    saveBundleAudit,
    financialYear,
    language,
    currentUser,
  } = useApp();

  const fySchools = useMemo(
    () => schools.filter((s) => matchesFinancialYear(s.financialYear, financialYear)),
    [schools, financialYear]
  );

  const fieldTrainers = useMemo(
    () => users.filter((u) => u.role === 'FIELD_TRAINER'),
    [users]
  );

  const [selectedTrainerId, setSelectedTrainerId] = useState<string>('ALL');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    initialSchoolId || fySchools[0]?.id || ''
  );
  const [selectedDivisionKey, setSelectedDivisionKey] = useState<string>('ALL');

  // Toggle between Student Answer Spot-Check vs Session Presenty Table
  const [inspectView, setInspectView] = useState<'ANSWERS' | 'PRESENTY'>('ANSWERS');
  const [compactAnswerGrid, setCompactAnswerGrid] = useState<boolean>(true);

  // Spot-check answer viewer state
  const [selectedStudentId, setSelectedStudentId] = useState<string>(initialStudentId || '');
  const [inspectPhase, setInspectPhase] = useState<'PRE' | 'POST'>('PRE');
  const [inspectPaper, setInspectPaper] = useState<PaperType>('MKMH');
  const [studentSearch, setStudentSearch] = useState('');
  const [fetchedResponses, setFetchedResponses] = useState<Record<string, string>>({});
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);

  // Payment Sign-off remarks & toast
  const [remarksInput, setRemarksInput] = useState('');
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastKey, setToastKey] = useState(0);

  // Sync external navigation props ("Audit ->" on Schools or "Check" on Students)
  useEffect(() => {
    if (initialSchoolId) {
      queueMicrotask(() => {
        setSelectedTrainerId('ALL');
        setSelectedSchoolId(initialSchoolId);
      });
    }
  }, [initialSchoolId]);

  useEffect(() => {
    if (initialStudentId) {
      const targetStudent = students.find((st) => st.id === initialStudentId);
      if (targetStudent) {
        queueMicrotask(() => {
          setSelectedTrainerId('ALL');
          setSelectedSchoolId(targetStudent.schoolId);
          setSelectedDivisionKey(`${targetStudent.standard || '8'}||${targetStudent.division || 'A'}`);
          setSelectedStudentId(targetStudent.id);
          setInspectView('ANSWERS');
        });
      }
    }
  }, [initialStudentId, students]);

  const getTrainerName = (school?: School) => {
    if (!school) return '-';
    if (school.assignedTrainerName) return school.assignedTrainerName;
    if (school.assignedTrainerId) {
      const tr = users.find(
        (u) => u.id === school.assignedTrainerId || u.authUserId === school.assignedTrainerId
      );
      if (tr?.fullName) return tr.fullName;
    }
    return language === 'mr' ? 'नेमलेले नाही' : 'Unassigned';
  };

  // Schools filtered by selected Field Trainer
  const trainerFilteredSchools = useMemo(() => {
    if (selectedTrainerId === 'ALL') return fySchools;
    const trainer = fieldTrainers.find((t) => t.id === selectedTrainerId);
    return fySchools.filter(
      (s) =>
        s.assignedTrainerId === selectedTrainerId ||
        Boolean(trainer?.authUserId && s.assignedTrainerId === trainer.authUserId) ||
        (trainer?.fullName &&
          (s.assignedTrainerName || '').trim().toLowerCase() ===
            trainer.fullName.trim().toLowerCase())
    );
  }, [fySchools, selectedTrainerId, fieldTrainers]);

  const activeSchool: School | undefined =
    trainerFilteredSchools.find((s) => s.id === selectedSchoolId) || trainerFilteredSchools[0];

  const schoolStudents = useMemo(
    () =>
      activeSchool
        ? students
            .filter(
              (st) =>
                st.schoolId === activeSchool.id &&
                matchesFinancialYear(st.financialYear, financialYear)
            )
            .sort((a, b) => a.bundleSequenceNo - b.bundleSequenceNo)
        : [],
    [activeSchool, students, financialYear]
  );

  // Class + Division bundles inside this school
  const divisionOptions = useMemo(() => {
    const map = new Map<string, { key: string; standard: string; division: string; count: number }>();
    for (const st of schoolStudents) {
      const std = (st.standard || '8').trim();
      const div = (st.division || 'A').trim();
      const key = `${std}||${div}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, standard: std, division: div, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [schoolStudents]);

  useEffect(() => {
    if (divisionOptions.length === 0) {
      if (selectedDivisionKey !== 'ALL') {
        queueMicrotask(() => setSelectedDivisionKey('ALL'));
      }
      return;
    }
    if (selectedDivisionKey !== 'ALL' && !divisionOptions.some((d) => d.key === selectedDivisionKey)) {
      const nextKey = divisionOptions[0].key;
      queueMicrotask(() => setSelectedDivisionKey(nextKey));
    }
  }, [activeSchool?.id, divisionOptions, selectedDivisionKey]);

  const activeDivisionMeta = useMemo(() => {
    if (selectedDivisionKey === 'ALL') {
      return { standard: 'ALL', division: 'ALL' };
    }
    const [standard, division] = selectedDivisionKey.split('||');
    return { standard: standard || 'ALL', division: division || 'ALL' };
  }, [selectedDivisionKey]);

  const cohortStudents = useMemo(() => {
    if (selectedDivisionKey === 'ALL') return schoolStudents;
    return schoolStudents.filter(
      (st) =>
        (st.standard || '8').trim() === activeDivisionMeta.standard &&
        (st.division || 'A').trim() === activeDivisionMeta.division
    );
  }, [schoolStudents, selectedDivisionKey, activeDivisionMeta]);

  const cohortStudentIds = useMemo(
    () => new Set(cohortStudents.map((st) => st.id)),
    [cohortStudents]
  );

  useEffect(() => {
    if (cohortStudents.length === 0) {
      if (selectedStudentId !== '') {
        queueMicrotask(() => setSelectedStudentId(''));
      }
      return;
    }
    if (!cohortStudents.some((st) => st.id === selectedStudentId)) {
      const nextId = cohortStudents[0].id;
      queueMicrotask(() => setSelectedStudentId(nextId));
    }
  }, [cohortStudents, selectedStudentId]);

  const activeAuditFY =
    financialYear === 'ALL' ? activeSchool?.financialYear || '2026-27' : financialYear;

  const currentAudit = useMemo(() => {
    if (!activeSchool) return undefined;
    return bundleAudits.find(
      (a) =>
        a.schoolId === activeSchool.id &&
        (a.financialYear || activeAuditFY) === activeAuditFY &&
        a.standard === activeDivisionMeta.standard &&
        a.division === activeDivisionMeta.division
    );
  }, [bundleAudits, activeSchool, activeAuditFY, activeDivisionMeta]);

  useEffect(() => {
    const nextRemarks = currentAudit?.remarks || '';
    queueMicrotask(() => setRemarksInput(nextRemarks));
  }, [currentAudit?.id, currentAudit?.remarks]);

  const spotCheckedSet = useMemo(
    () => new Set(currentAudit?.spotCheckedStudentIds || []),
    [currentAudit?.spotCheckedStudentIds]
  );

  const countDoneByPaper = (paper: PaperType, phase: 'PRE' | 'POST') =>
    cohortStudents.filter((st) => {
      const pair = assessmentPairs.find((p) => p.studentId === st.id && p.paperType === paper);
      return phase === 'PRE' ? Boolean(pair?.preTest) : Boolean(pair?.postTest);
    }).length;

  const uniqueStudentsWithTest = (phase: 'PRE' | 'POST') =>
    cohortStudents.filter((st) =>
      assessmentPairs.some(
        (p) => p.studentId === st.id && (phase === 'PRE' ? Boolean(p.preTest) : Boolean(p.postTest))
      )
    ).length;

  const preStudentCount = uniqueStudentsWithTest('PRE');
  const postStudentCount = uniqueStudentsWithTest('POST');
  const girlsCount = cohortStudents.filter((st) => st.gender === 'FEMALE').length;
  const boysCount = cohortStudents.filter((st) => st.gender === 'MALE').length;

  const schoolLogs = useMemo(
    () =>
      activeSchool
        ? sessionLogs
            .filter((l) => {
              if (l.schoolId !== activeSchool.id) return false;
              if (!matchesFinancialYear(l.financialYear, financialYear)) return false;
              if (selectedDivisionKey !== 'ALL') {
                const lStd = (l.standard || '8').trim();
                const lDiv = (l.division || 'A').trim().toUpperCase();
                if (
                  lStd !== activeDivisionMeta.standard ||
                  lDiv !== activeDivisionMeta.division.toUpperCase()
                ) {
                  return false;
                }
              }
              return true;
            })
            .sort((a, b) => a.sessionNumber - b.sessionNumber)
        : [],
    [activeSchool, sessionLogs, financialYear, selectedDivisionKey, activeDivisionMeta]
  );

  const sortedLogDates = useMemo(
    () =>
      schoolLogs
        .map((l) => l.conductedDate)
        .filter(Boolean)
        .sort(),
    [schoolLogs]
  );

  const startDateDisplay = activeSchool?.programStartDate || sortedLogDates[0] || '-';
  const endDateDisplay =
    sortedLogDates.length > 0 ? sortedLogDates[sortedLogDates.length - 1] : '-';

  const avgAttendance =
    schoolLogs.length > 0
      ? Math.round(schoolLogs.reduce((sum, l) => sum + (l.totalAttendance || 0), 0) / schoolLogs.length)
      : 0;

  const schoolDocs = activeSchool
    ? schoolDocuments.filter((d) => d.schoolId === activeSchool.id)
    : [];
  const hasRequestLetter = schoolDocs.some((d) => d.documentType === 'REQUEST_LETTER');
  const hasStampedSheet = schoolDocs.some((d) => d.documentType === 'STAMPED_COMPLETION_SHEET');

  const inspectedStudent = cohortStudents.find((st) => st.id === selectedStudentId);
  const paperQuestions = useMemo(
    () => questions.filter((q) => q.paperType === inspectPaper),
    [questions, inspectPaper]
  );
  const inspectedPair = assessmentPairs.find(
    (p) => p.studentId === inspectedStudent?.id && p.paperType === inspectPaper
  );
  const inspectedRecord = inspectPhase === 'PRE' ? inspectedPair?.preTest : inspectedPair?.postTest;

  const inspectedStudentId = inspectedStudent?.id;

  useEffect(() => {
    if (!inspectedStudentId) {
      queueMicrotask(() => setFetchedResponses({}));
      return;
    }

    if (inspectedRecord?.responses && inspectedRecord.responses.length > 0) {
      const map: Record<string, string> = {};
      inspectedRecord.responses.forEach((r) => {
        if (r.selectedOptionCode) map[r.questionId] = r.selectedOptionCode;
      });
      queueMicrotask(() => {
        setFetchedResponses(map);
        setIsLoadingResponses(false);
      });
      return;
    }

    if (apiService.isConnected()) {
      let active = true;
      queueMicrotask(() => {
        if (active) setIsLoadingResponses(true);
      });
      apiService
        .getStudentAssessmentResponses(inspectedStudentId, inspectPaper, inspectPhase)
        .then((map) => {
          if (active) {
            setFetchedResponses(map || {});
            setIsLoadingResponses(false);
          }
        })
        .catch(() => {
          if (active) {
            setFetchedResponses({});
            setIsLoadingResponses(false);
          }
        });
      return () => {
        active = false;
      };
    } else {
      queueMicrotask(() => {
        setFetchedResponses({});
        setIsLoadingResponses(false);
      });
    }
  }, [inspectedStudentId, inspectPaper, inspectPhase, inspectedRecord]);

  const filteredSpotStudents = useMemo(() => {
    if (!studentSearch.trim()) return cohortStudents;
    const q = studentSearch.trim().toLowerCase();
    return cohortStudents.filter(
      (st) =>
        st.fullName.toLowerCase().includes(q) ||
        `s-${st.bundleSequenceNo}`.includes(q) ||
        `${st.bundleSequenceNo}` === q
    );
  }, [cohortStudents, studentSearch]);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setToastKey((k) => k + 1);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const persistAuditUpdate = (
    overrides: Partial<{
      parentMeetingDone: boolean;
      spotCheckedStudentIds: string[];
      status: BundleAuditStatus;
      remarks: string;
    }>,
    feedback?: string
  ) => {
    if (!activeSchool || currentUser.role !== 'TRUST_ADMIN') return;
    saveBundleAudit({
      schoolId: activeSchool.id,
      financialYear: activeAuditFY,
      standard: activeDivisionMeta.standard,
      division: activeDivisionMeta.division,
      parentMeetingDone: overrides.parentMeetingDone ?? currentAudit?.parentMeetingDone ?? false,
      spotCheckedStudentIds:
        overrides.spotCheckedStudentIds ?? currentAudit?.spotCheckedStudentIds ?? [],
      status: overrides.status ?? currentAudit?.status ?? 'PENDING',
      remarks: overrides.remarks !== undefined ? overrides.remarks : remarksInput,
    });
    if (feedback) triggerToast(feedback);
  };

  const toggleSpotCheckedStudent = (studentId: string) => {
    const next = spotCheckedSet.has(studentId)
      ? Array.from(spotCheckedSet).filter((id) => id !== studentId)
      : [...Array.from(spotCheckedSet), studentId];
    persistAuditUpdate({ spotCheckedStudentIds: next });
  };

  if (fySchools.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
        {language === 'mr'
          ? 'सध्याच्या आर्थिक वर्षात पडताळणीसाठी शाळा उपलब्ध नाहीत.'
          : 'No schools available in the active Financial Year to audit.'}
      </div>
    );
  }

  const auditStatus = currentAudit?.status || 'PENDING';
  const divisionDisplay =
    activeDivisionMeta.standard === 'ALL'
      ? language === 'mr'
        ? 'सर्व वर्ग / तुकड्या'
        : 'All Classes & Divisions'
      : language === 'mr'
      ? `इ. ${activeDivisionMeta.standard} वी • तुकडी ${activeDivisionMeta.division}`
      : `Std. ${activeDivisionMeta.standard} • Div ${activeDivisionMeta.division}`;

  const checkedInCohortCount = Array.from(spotCheckedSet).filter((id) =>
    cohortStudentIds.has(id)
  ).length;

  return (
    <div className="space-y-4 w-full">
      {/* ================================================================= */}
      {/* STEP 1: PICK THE BUNDLE (FT -> SCHOOL -> DIVISION)                */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5">
            {onBackToSchools && (
              <button
                type="button"
                onClick={onBackToSchools}
                className="inline-flex items-center space-x-1 text-xs font-bold text-[#233d76] bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{language === 'mr' ? 'सर्व शाळा' : 'All Schools'}</span>
              </button>
            )}
            <span className="text-xs font-black uppercase tracking-wider text-[#233d76]">
              {language === 'mr'
                ? 'पायरी १: हातातील गठ्ठा निवडा (FT ➔ शाळा ➔ तुकडी)'
                : 'Step 1: Match Your Physical Bundle (FT ➔ School ➔ Division)'}
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-500">FY {activeAuditFY}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* 1A: Filter by FT Name */}
          <div>
            <label
              htmlFor="audit-trainer-select"
              className="block text-[11px] font-bold text-slate-600 mb-1"
            >
              {language === 'mr' ? '१. FT चे नाव (प्रशिक्षक)' : '1. Field Trainer (FT Name)'}
            </label>
            <select
              id="audit-trainer-select"
              value={selectedTrainerId}
              onChange={(e) => {
                setSelectedTrainerId(e.target.value);
                setSelectedDivisionKey('ALL');
              }}
              className="w-full text-xs font-bold text-[#233d76] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 cursor-pointer"
            >
              <option value="ALL">
                {language === 'mr'
                  ? `सर्व प्रशिक्षक (${fySchools.length} शाळा)`
                  : `All Trainers (${fySchools.length} schools)`}
              </option>
              {fieldTrainers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.fullName} ({tr.organizationCode || 'TRST_DIRECT'})
                </option>
              ))}
            </select>
          </div>

          {/* 1B: Pick School */}
          <div>
            <label
              htmlFor="audit-school-select"
              className="block text-[11px] font-bold text-slate-600 mb-1"
            >
              {language === 'mr' ? '२. शाळेचे नाव' : '2. School Name'}
            </label>
            <select
              id="audit-school-select"
              value={activeSchool?.id || ''}
              onChange={(e) => {
                setSelectedSchoolId(e.target.value);
                setSelectedDivisionKey('ALL');
              }}
              className="w-full text-xs font-bold text-[#233d76] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 cursor-pointer"
            >
              {trainerFilteredSchools.length === 0 ? (
                <option value="">{language === 'mr' ? 'शाळा नाही' : 'No schools for this FT'}</option>
              ) : (
                trainerFilteredSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.village})
                  </option>
                ))
              )}
            </select>
          </div>

          {/* 1C: Pick Division */}
          <div>
            <span className="block text-[11px] font-bold text-slate-600 mb-1">
              {language === 'mr' ? '३. वर्ग व तुकडी' : '3. Class & Division'}
            </span>
            {divisionOptions.length <= 3 ? (
              <div className="flex flex-wrap gap-1.5">
                {divisionOptions.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setSelectedDivisionKey(d.key)}
                    className={`px-3 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                      selectedDivisionKey === d.key
                        ? 'bg-[#233d76] text-white border-[#233d76]'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {language === 'mr'
                      ? `इ. ${d.standard}-${d.division} (${d.count})`
                      : `${d.standard}-${d.division} (${d.count})`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedDivisionKey('ALL')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    selectedDivisionKey === 'ALL'
                      ? 'bg-[#233d76] text-white border-[#233d76]'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {language === 'mr' ? `सर्व (${schoolStudents.length})` : `All (${schoolStudents.length})`}
                </button>
              </div>
            ) : (
              <select
                id="audit-division-select"
                value={selectedDivisionKey}
                onChange={(e) => setSelectedDivisionKey(e.target.value)}
                className="w-full text-xs font-bold text-[#233d76] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 cursor-pointer"
              >
                {divisionOptions.map((d) => (
                  <option key={d.key} value={d.key}>
                    {language === 'mr'
                      ? `इ. ${d.standard} वी - ${d.division} (${d.count} विद्यार्थी)`
                      : `Std. ${d.standard} - Div ${d.division} (${d.count} students)`}
                  </option>
                ))}
                <option value="ALL">
                  {language === 'mr'
                    ? `सर्व तुकड्या एकत्रित (${schoolStudents.length})`
                    : `All Divisions Combined (${schoolStudents.length})`}
                </option>
              </select>
            )}
          </div>
        </div>
      </div>

      {!activeSchool ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          {language === 'mr' ? 'या प्रशिक्षकासाठी शाळा नोंदलेली नाही.' : 'No schools found for this Field Trainer.'}
        </div>
      ) : (
        <>
          {/* =============================================================== */}
          {/* STEP 2: COVER SHEET CHECK + DIRECT PAYMENT SIGN-OFF             */}
          {/* =============================================================== */}
          <div className="bg-white rounded-2xl border-2 border-[#233d76]/20 shadow-xs overflow-hidden grid grid-cols-1 xl:grid-cols-12">
            {/* Left 8 Cols: Cover Slip Fields */}
            <div className="xl:col-span-8 p-4 sm:p-5 space-y-3.5 border-b xl:border-b-0 xl:border-r border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#233d76] bg-[#f0da9a]/60 px-2 py-0.5 rounded">
                    {language === 'mr'
                      ? 'पायरी २: गठ्ठा मुखपृष्ठ पडताळणी'
                      : 'Step 2: Verify Bundle Cover Sheet Details'}
                  </span>
                  <h4 className="text-base sm:text-lg font-black text-slate-900 mt-1">
                    {activeSchool.name}{' '}
                    <span className="text-xs font-bold text-[#233d76]">({divisionDisplay})</span>
                  </h4>
                </div>

                {auditStatus === 'VERIFIED_FOR_PAYMENT' ? (
                  <div className="inline-flex flex-col items-start sm:items-end border-2 border-emerald-600 bg-emerald-50 text-emerald-700 px-3 py-1 rounded-xl -rotate-1">
                    <span className="text-xs font-black uppercase flex items-center space-x-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        {language === 'mr' ? 'डेटा तपासला • पेमेंट मंजूर' : 'Data Checked for Payment'}
                      </span>
                    </span>
                    {currentAudit?.checkedByName && (
                      <span className="text-[10px] font-semibold">
                        {currentAudit.checkedByName} •{' '}
                        {currentAudit.checkedAt
                          ? new Date(currentAudit.checkedAt).toLocaleDateString('en-IN')
                          : ''}
                      </span>
                    )}
                  </div>
                ) : auditStatus === 'NEEDS_CORRECTION' ? (
                  <span className="inline-flex items-center space-x-1 bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1 rounded-xl text-xs font-extrabold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>{language === 'mr' ? 'दुरुस्ती आवश्यक' : 'Needs Correction'}</span>
                  </span>
                ) : null}
              </div>

              {/* Exact Paper Cover Sheet Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'FT चे नाव' : 'FT Name'}
                  </span>
                  <span className="font-extrabold text-[#233d76] block mt-0.5 truncate">
                    {getTrainerName(activeSchool)}
                  </span>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'एकूण विद्यार्थी' : 'Total Students'}
                  </span>
                  <span className="font-black text-lg text-[#233d76] font-mono leading-tight">
                    {cohortStudents.length}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {girlsCount}G • {boysCount}B
                  </span>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'पूर्व चाचणी' : 'Pre-Test'}
                  </span>
                  <span className="font-black text-lg text-[#233d76] font-mono leading-tight">
                    {preStudentCount}/{cohortStudents.length}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono block">
                    M:{countDoneByPaper('MKMH', 'PRE')} T:{countDoneByPaper('MMAT', 'PRE')} E:{countDoneByPaper('ERT', 'PRE')}
                  </span>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'उत्तर चाचणी' : 'Post-Test'}
                  </span>
                  <span className="font-black text-lg text-emerald-700 font-mono leading-tight">
                    {postStudentCount}/{cohortStudents.length}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono block">
                    M:{countDoneByPaper('MKMH', 'POST')} T:{countDoneByPaper('MMAT', 'POST')} E:{countDoneByPaper('ERT', 'POST')}
                  </span>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'उपक्रम सुरुवात' : 'Start Date'}
                  </span>
                  <span className="font-bold text-slate-800 block mt-1">{startDateDisplay}</span>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {language === 'mr' ? 'उपक्रम शेवट' : 'End Date'}
                  </span>
                  <span className="font-bold text-slate-800 block mt-1">{endDateDisplay}</span>
                </div>
              </div>

              {/* Status Pills: Sessions Presenty, Docs, Parent Meeting */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center space-x-1.5 bg-blue-50 text-[#233d76] border border-blue-200 px-2.5 py-1 rounded-lg font-bold">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>
                    {language === 'mr'
                      ? `सत्रे: ${schoolLogs.length} (सरासरी हजेरी: ${avgAttendance})`
                      : `Sessions: ${schoolLogs.length} (Avg Presenty: ${avgAttendance})`}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowDocsModal(true)}
                  title={language === 'mr' ? 'शाळेची कागदपत्रे पहा' : 'View uploaded school documents'}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-colors ${
                    hasRequestLetter && hasStampedSheet
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {language === 'mr'
                      ? `कागदपत्रे: ${(hasRequestLetter ? 1 : 0) + (hasStampedSheet ? 1 : 0)}/२`
                      : `HM Docs: ${(hasRequestLetter ? 1 : 0) + (hasStampedSheet ? 1 : 0)}/2`}
                  </span>
                  <Eye className="w-3 h-3 opacity-75" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !(currentAudit?.parentMeetingDone ?? false);
                    persistAuditUpdate(
                      { parentMeetingDone: nextVal },
                      language === 'mr'
                        ? nextVal
                          ? 'पालक सभा झाली म्हणून नोंदवले.'
                          : 'पालक सभा बाकी म्हणून नोंदवले.'
                        : nextVal
                        ? 'Parent Meeting marked Done.'
                        : 'Parent Meeting marked Pending.'
                    );
                  }}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-colors ${
                    currentAudit?.parentMeetingDone
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>
                    {language === 'mr'
                      ? `पालक सभा: ${currentAudit?.parentMeetingDone ? 'झाली आहे ✓' : 'बाकी (क्लिक करा)'}`
                      : `Parent Meeting: ${currentAudit?.parentMeetingDone ? 'Done ✓' : 'Pending (Click)'}`}
                  </span>
                </button>

                <span className="text-[11px] font-bold text-slate-600 ml-auto">
                  {language === 'mr'
                    ? `तपासलेले पेपर: ${checkedInCohortCount}/${cohortStudents.length}`
                    : `Spot-Checked: ${checkedInCohortCount}/${cohortStudents.length}`}
                </span>
              </div>
            </div>

            {/* Right 4 Cols: Direct Payment Sign-Off (Always visible!) */}
            <div className="xl:col-span-4 p-4 sm:p-5 bg-slate-50/70 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <label
                  htmlFor="audit-remarks"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600"
                >
                  {language === 'mr'
                    ? 'पडताळणी नोंद व पेमेंट मंजुरी'
                    : 'Verification Note & Payment Stamp'}
                </label>
                <textarea
                  id="audit-remarks"
                  rows={2}
                  value={remarksInput}
                  onChange={(e) => setRemarksInput(e.target.value)}
                  placeholder={
                    language === 'mr'
                      ? 'उदा. S-1, S-12 उत्तरे व हजेरी तपासून बरोबर आहे...'
                      : 'e.g. Checked S-1, S-12 options & attendance — OK...'
                  }
                  className="w-full text-xs rounded-xl border border-slate-300 bg-white p-2.5 focus:outline-none focus:ring-1 focus:ring-[#233d76]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    persistAuditUpdate(
                      { status: 'VERIFIED_FOR_PAYMENT', remarks: remarksInput },
                      language === 'mr'
                        ? '✓ गठ्ठा पेमेंटसाठी मंजूर (Data Checked for Payment)!'
                        : '✓ Stamped: Data Checked for Payment!'
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs px-3 py-2.5 rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  <Stamp className="w-4 h-4 shrink-0" />
                  <span>
                    {language === 'mr' ? 'डेटा तपासला • मंजूर' : 'Data Checked for Payment'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    persistAuditUpdate(
                      { status: 'NEEDS_CORRECTION', remarks: remarksInput },
                      language === 'mr' ? 'दुरुस्ती आवश्यक नोंदवले.' : 'Flagged as Needs Correction.'
                    )
                  }
                  className="inline-flex items-center justify-center space-x-1 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs px-3 py-2.5 rounded-xl cursor-pointer transition-colors"
                  title={language === 'mr' ? 'दुरुस्ती आवश्यक' : 'Flag Needs Correction'}
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>{language === 'mr' ? 'त्रुटी' : 'Flag'}</span>
                </button>

                {auditStatus !== 'PENDING' && (
                  <button
                    type="button"
                    onClick={() =>
                      persistAuditUpdate(
                        { status: 'PENDING', remarks: remarksInput },
                        language === 'mr' ? 'स्थिती प्रलंबित केली.' : 'Reset to Pending.'
                      )
                    }
                    className="inline-flex items-center justify-center border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 px-2.5 py-2.5 rounded-xl cursor-pointer"
                    title={language === 'mr' ? 'प्रलंबित करा' : 'Reset to Pending'}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* STEP 3: ONE SIMPLE SWITCH: STUDENT ANSWERS vs SESSION PRESENTY  */}
          {/* =============================================================== */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#233d76]">
                  {language === 'mr' ? 'पायरी ३:' : 'Step 3:'}
                </span>
                <div className="bg-slate-200/80 p-1 rounded-xl flex space-x-1">
                  <button
                    type="button"
                    onClick={() => setInspectView('ANSWERS')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center space-x-1.5 transition-all ${
                      inspectView === 'ANSWERS'
                        ? 'bg-[#233d76] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 text-[#dfaf27]" />
                    <span>
                      {language === 'mr'
                        ? `विद्यार्थी उत्तरे तपासा (${cohortStudents.length})`
                        : `Recheck Student Options (${cohortStudents.length})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInspectView('PRESENTY')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center space-x-1.5 transition-all ${
                      inspectView === 'PRESENTY'
                        ? 'bg-[#233d76] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-[#dfaf27]" />
                    <span>
                      {language === 'mr'
                        ? `सत्र उपस्थिती तपासा (${schoolLogs.length})`
                        : `Check Session Presenty (${schoolLogs.length})`}
                    </span>
                  </button>
                </div>
              </div>

              {inspectView === 'ANSWERS' && (
                <button
                  type="button"
                  onClick={() => setCompactAnswerGrid((v) => !v)}
                  className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#233d76] bg-white border border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-xl cursor-pointer"
                >
                  <ListChecks className="w-3.5 h-3.5 text-[#dfaf27]" />
                  <span>
                    {compactAnswerGrid
                      ? language === 'mr'
                        ? 'पूर्ण प्रश्न दाखवा'
                        : 'Show Full Questions'
                      : language === 'mr'
                      ? 'झटपट ग्रिड मोड'
                      : 'Fast Answer Grid'}
                  </span>
                </button>
              )}
            </div>

            {inspectView === 'ANSWERS' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Left Student Picker */}
                <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
                  <div className="p-3 border-b border-slate-100">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        id="audit-student-search"
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder={
                          language === 'mr' ? 'विद्यार्थी नाव किंवा S-क्र...' : 'Search student or S-#...'
                        }
                        className="w-full text-xs pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#233d76]"
                      />
                    </div>
                  </div>

                  <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100">
                    {filteredSpotStudents.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-400">
                        {language === 'mr' ? 'विद्यार्थी आढळले नाहीत' : 'No students in this division'}
                      </p>
                    ) : (
                      filteredSpotStudents.map((st) => {
                        const isActive = inspectedStudent?.id === st.id;
                        const isSpotChecked = spotCheckedSet.has(st.id);
                        const pair = assessmentPairs.find(
                          (p) => p.studentId === st.id && p.paperType === inspectPaper
                        );
                        const rec = inspectPhase === 'PRE' ? pair?.preTest : pair?.postTest;

                        return (
                          <div
                            key={st.id}
                            onClick={() => setSelectedStudentId(st.id)}
                            className={`p-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#f0da9a]/30 border-l-4 border-[#233d76]'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center space-x-2 min-w-0">
                              <span
                                className={`font-mono text-xs font-bold px-2 py-0.5 rounded shrink-0 ${
                                  isActive
                                    ? 'bg-[#233d76] text-white'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                S-{st.bundleSequenceNo}
                              </span>
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-slate-900 block truncate">
                                  {st.fullName}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {inspectPaper} {inspectPhase}:{' '}
                                  {rec
                                    ? `${rec.answeredCount}/${rec.totalQuestions} (${rec.scorePercentage}%)`
                                    : '-'}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSpotCheckedStudent(st.id);
                              }}
                              className={`text-[10px] font-bold px-2 py-1 rounded-lg border shrink-0 cursor-pointer transition-colors ${
                                isSpotChecked
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#233d76]'
                              }`}
                            >
                              {isSpotChecked ? '✓ OK' : language === 'mr' ? 'तपासा' : 'Verify'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Answer Inspection Area */}
                <div className="lg:col-span-8 p-4 sm:p-5 space-y-3.5">
                  {inspectedStudent ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-black bg-[#233d76] text-white px-2.5 py-1 rounded-lg">
                            S-{inspectedStudent.bundleSequenceNo}
                          </span>
                          <div>
                            <h4 className="font-extrabold text-sm text-slate-900">
                              {inspectedStudent.fullName}
                            </h4>
                            <span className="text-[11px] text-slate-500">
                              {language === 'mr'
                                ? `इ. ${inspectedStudent.standard} • तुकडी ${inspectedStudent.division} • सोडवलेले: ${Object.keys(fetchedResponses).length}/${paperQuestions.length}`
                                : `Std. ${inspectedStudent.standard} • Div ${inspectedStudent.division} • Answered: ${Object.keys(fetchedResponses).length}/${paperQuestions.length}`}
                              {inspectedRecord ? ` • ${inspectedRecord.scorePercentage}%` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="bg-slate-100 p-0.5 rounded-lg flex space-x-0.5">
                            {(['PRE', 'POST'] as const).map((ph) => (
                              <button
                                key={ph}
                                type="button"
                                onClick={() => setInspectPhase(ph)}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                                  inspectPhase === ph
                                    ? ph === 'PRE'
                                      ? 'bg-[#233d76] text-white'
                                      : 'bg-[#dfaf27] text-[#233d76]'
                                    : 'text-slate-600'
                                }`}
                              >
                                {ph === 'PRE' ? (language === 'mr' ? 'पूर्व' : 'Pre') : (language === 'mr' ? 'उत्तर' : 'Post')}
                              </button>
                            ))}
                          </div>

                          <div className="bg-slate-100 p-0.5 rounded-lg flex space-x-0.5">
                            {(['MKMH', 'MMAT', 'ERT'] as PaperType[]).map((pt) => (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => setInspectPaper(pt)}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                                  inspectPaper === pt ? 'bg-[#233d76] text-white' : 'text-slate-600'
                                }`}
                              >
                                {pt}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleSpotCheckedStudent(inspectedStudent.id)}
                            className={`inline-flex items-center space-x-1 text-xs font-bold px-3 py-1.5 rounded-lg border cursor-pointer ${
                              spotCheckedSet.has(inspectedStudent.id)
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-[#233d76] text-white border-[#233d76]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {spotCheckedSet.has(inspectedStudent.id)
                                ? language === 'mr'
                                  ? 'तपासले ✓'
                                  : 'Sheet Checked ✓'
                                : language === 'mr'
                                ? 'तपासले खूण करा'
                                : 'Mark Checked'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {isLoadingResponses ? (
                        <p className="py-8 text-center text-xs text-slate-500">
                          {language === 'mr' ? 'उत्तरे लोड होत आहेत...' : 'Loading answers...'}
                        </p>
                      ) : compactAnswerGrid ? (
                        /* Fast 3-col Answer Grid for matching against physical paper sheets in seconds */
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[420px] overflow-y-auto pr-1">
                          {paperQuestions.map((q) => {
                            const selectedCode = fetchedResponses[q.id];
                            const selectedOpt = q.options.find((o) => o.code === selectedCode);

                            return (
                              <div
                                key={q.id}
                                title={language === 'mr' ? q.textMr : q.textEn}
                                className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-1.5 ${
                                  selectedOpt
                                    ? 'bg-white border-slate-200'
                                    : 'bg-amber-50/70 border-amber-200'
                                }`}
                              >
                                <span className="font-mono font-black text-[#233d76]">
                                  Q.{q.questionNumber}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] truncate ${
                                    selectedOpt
                                      ? 'bg-[#233d76] text-white'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {selectedOpt
                                    ? language === 'mr'
                                      ? selectedOpt.labelMr
                                      : selectedOpt.labelEn
                                    : '-'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        /* Full Question + Selected Option View */
                        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                          {paperQuestions.map((q) => {
                            const selectedCode = fetchedResponses[q.id];
                            const selectedOpt = q.options.find((o) => o.code === selectedCode);

                            return (
                              <div
                                key={q.id}
                                className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                  selectedOpt
                                    ? 'bg-white border-slate-200'
                                    : 'bg-amber-50/50 border-amber-200'
                                }`}
                              >
                                <div className="font-medium text-slate-800">
                                  <strong className="text-[#233d76] mr-1.5">
                                    {language === 'mr'
                                      ? `प्र. ${q.questionNumber}.`
                                      : `Q.${q.questionNumber}.`}
                                  </strong>
                                  <span>{language === 'mr' ? q.textMr : q.textEn}</span>
                                </div>
                                <span
                                  className={`shrink-0 px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                                    selectedOpt
                                      ? 'bg-[#233d76] text-white'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {selectedOpt
                                    ? language === 'mr'
                                      ? selectedOpt.labelMr
                                      : selectedOpt.labelEn
                                    : language === 'mr'
                                    ? 'रिक्त'
                                    : 'Blank'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="py-10 text-center text-xs text-slate-400">
                      {language === 'mr'
                        ? 'तपासण्यासाठी विद्यार्थी निवडा'
                        : 'Select a student on the left'}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              /* Session Presenty Table */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-4">{language === 'mr' ? 'सत्र क्र.' : 'Session #'}</th>
                      <th className="py-2.5 px-4">{language === 'mr' ? 'दिनांक' : 'Date'}</th>
                      <th className="py-2.5 px-4 text-center">{language === 'mr' ? 'मुली' : 'Girls'}</th>
                      <th className="py-2.5 px-4 text-center">{language === 'mr' ? 'मुलगे' : 'Boys'}</th>
                      <th className="py-2.5 px-4 text-center">
                        {language === 'mr' ? 'एकूण हजेरी' : 'Total Presenty'}
                      </th>
                      <th className="py-2.5 px-4 text-center">{language === 'mr' ? 'फोटो' : 'Photos'}</th>
                      <th className="py-2.5 px-4">{language === 'mr' ? 'नोंद / साहित्य' : 'Tools / Notes'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schoolLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          {language === 'mr'
                            ? 'या शाळेसाठी अद्याप सत्र नोंदी नाहीत'
                            : 'No session attendance logs recorded yet'}
                        </td>
                      </tr>
                    ) : (
                      schoolLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono font-bold text-[#233d76]">
                            <Calendar className="w-3 h-3 inline mr-1 text-slate-400" />#
                            {log.sessionNumber}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 font-medium">{log.conductedDate}</td>
                          <td className="py-2.5 px-4 text-center">{log.girlsPresent}</td>
                          <td className="py-2.5 px-4 text-center">{log.boysPresent}</td>
                          <td className="py-2.5 px-4 text-center font-extrabold text-emerald-700">
                            {log.totalAttendance}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono">
                            {log.media?.length || 0}/2
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                            {[log.toolsUsed, log.specialNotes].filter(Boolean).join(' • ') || '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <ActionToast message={toastMsg} flashKey={toastKey} onDismiss={() => setToastMsg(null)} />

      {showDocsModal && activeSchool && (
        <SchoolDocsModal
          school={activeSchool}
          documents={schoolDocs}
          language={language}
          onClose={() => setShowDocsModal(false)}
        />
      )}
    </div>
  );
};
