import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { matchesFinancialYear } from '../../lib/formatters';
import { School, PaperType } from '@saiyam/shared';
import { Search, X, Stamp, Eye, FileText, ChevronDown, Check, Upload, Download, Trash2 } from 'lucide-react';
import { BundleAuditDesk } from './BundleAuditDesk';
import { SchoolDocsModal } from './SchoolDocsModal';
import { BulkUploadModal } from './BulkUploadModal';
import { DeletePaperAssessmentsModal } from './DeletePaperAssessmentsModal';

interface Props {
  onNavigateToTab?: (tab: string) => void;
}

export const AdminSupervisionTables: React.FC<Props> = () => {
  const {
    schools,
    students,
    assessmentPairs,
    sessionLogs,
    users,
    bundleAudits,
    schoolDocuments,
    financialYear,
    exportToExcel,
    language,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'SCHOOLS' | 'TRAINERS' | 'STUDENTS' | 'AUDIT'>('SCHOOLS');
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);
  const [isDeletePaperOpen, setIsDeletePaperOpen] = useState(false);
  const [auditTargetSchoolId, setAuditTargetSchoolId] = useState<string | undefined>(undefined);
  const [auditTargetStudentId, setAuditTargetStudentId] = useState<string | undefined>(undefined);
  const [docsModalSchool, setDocsModalSchool] = useState<School | null>(null);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSchoolId, setFilterSchoolId] = useState('ALL');
  const [filterOrg] = useState('ALL');
  const [filterClassDivision, setFilterClassDivision] = useState('ALL');
  const [openStudentDropdown, setOpenStudentDropdown] = useState<'SCHOOL' | 'CLASS' | null>(null);

  useEffect(() => {
    if (!openStudentDropdown) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-supervision-dropdown]')) {
        setOpenStudentDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openStudentDropdown]);

  const fieldTrainers = users.filter((u) => u.role === 'FIELD_TRAINER');

  // Helper: Trainer name for a school
  const getTrainerName = (school?: School) => {
    if (!school) return '-';
    if (school.assignedTrainerName) return school.assignedTrainerName;
    if (school.assignedTrainerId) {
      const tr = users.find((u) => u.id === school.assignedTrainerId);
      if (tr?.fullName) return tr.fullName;
    }
    return language === 'mr' ? 'नेमलेले नाही' : 'Unassigned';
  };

  // Helper: Render Pre, Post & Delta % for a student & paper (accurate for all 3 papers including ERT Likert scale)
  const renderPaperCell = (studentId: string, paper: PaperType) => {
    const pair = assessmentPairs.find(
      (p) => p.studentId === studentId && p.paperType === paper
    );
    const prePct = pair?.preTest ? Number(pair.preTest.scorePercentage.toFixed(1)) : null;
    const postPct = pair?.postTest ? Number(pair.postTest.scorePercentage.toFixed(1)) : null;

    if (prePct === null && postPct === null) {
      return <span className="text-slate-400 font-normal">-</span>;
    }

    const delta =
      prePct !== null && postPct !== null ? Number((postPct - prePct).toFixed(1)) : null;

    return (
      <div className="inline-flex flex-col items-center gap-0.5 leading-tight">
        <div className="text-xs font-mono font-bold text-slate-800 whitespace-nowrap">
          <span>{prePct !== null ? `${prePct}%` : '-'}</span>
          <span className="text-slate-400 mx-1">→</span>
          <span className={postPct !== null ? 'text-[#233d76]' : 'text-slate-400'}>
            {postPct !== null ? `${postPct}%` : '-'}
          </span>
        </div>
        {delta !== null ? (
          <span
            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
              delta > 0
                ? 'bg-emerald-50 text-emerald-700'
                : delta < 0
                ? 'bg-rose-50 text-rose-700'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {delta > 0 ? `+${delta}%` : `${delta}%`}
          </span>
        ) : (
          <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
            {postPct === null
              ? language === 'mr'
                ? 'उत्तर बाकी'
                : 'Post Pending'
              : language === 'mr'
              ? 'पूर्व बाकी'
              : 'Pre Pending'}
          </span>
        )}
      </div>
    );
  };

  // --- Filtered Data ---
  const q = searchTerm.toLowerCase().trim();

  const fySchools = schools.filter((s) => matchesFinancialYear(s.financialYear, financialYear));
  const fySchoolIds = new Set(fySchools.map((s) => s.id));
  const fyStudents = students.filter(
    (st) => matchesFinancialYear(st.financialYear, financialYear) && fySchoolIds.has(st.schoolId)
  );
  const fySessionLogs = sessionLogs.filter(
    (l) => matchesFinancialYear(l.financialYear, financialYear) && fySchoolIds.has(l.schoolId)
  );

  // 1. Filtered Schools
  const filteredSchools = fySchools.filter((s) => {
    if (filterOrg !== 'ALL' && (s.organizationCode || 'TRST_DIRECT') !== filterOrg) return false;
    if (q) {
      const match =
        s.name.toLowerCase().includes(q) ||
        (s.village || '').toLowerCase().includes(q) ||
        getTrainerName(s).toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  // 2. Filtered Trainers (scoped to selected Financial Year when FY !== 'ALL')
  const filteredTrainers = fieldTrainers.filter((tr) => {
    if (filterOrg !== 'ALL' && (tr.organizationCode || 'TRST_DIRECT') !== filterOrg) return false;
    if (financialYear !== 'ALL') {
      const hasFySchool = fySchools.some(
        (s) =>
          s.assignedTrainerId === tr.id ||
          (tr.authUserId && s.assignedTrainerId === tr.authUserId) ||
          s.assignedTrainerName === tr.fullName
      );
      const hasFySession = fySessionLogs.some((l) => l.conductedBy === tr.id);
      if (!hasFySchool && !hasFySession) return false;
    }
    if (q) {
      const match =
        tr.fullName.toLowerCase().includes(q) ||
        (tr.phone || '').toLowerCase().includes(q) ||
        (tr.email || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  // 3. Available Std & Class/Division options for current school scope
  const availableClassDivisions = Array.from(
    new Set(
      fyStudents
        .filter((st) => filterSchoolId === 'ALL' || st.schoolId === filterSchoolId)
        .map((st) => `${(st.standard || '8').trim()}-${(st.division || 'A').trim().toUpperCase()}`)
    )
  ).sort((a, b) => a.localeCompare(b));

  // 4. Filtered Students
  const filteredStudents = fyStudents.filter((st) => {
    if (filterSchoolId !== 'ALL' && st.schoolId !== filterSchoolId) return false;
    const stClassKey = `${(st.standard || '8').trim()}-${(st.division || 'A').trim().toUpperCase()}`;
    if (filterClassDivision !== 'ALL' && stClassKey !== filterClassDivision) return false;
    if (q) {
      const sch = fySchools.find((s) => s.id === st.schoolId);
      const match =
        st.fullName.toLowerCase().includes(q) ||
        `s-${st.bundleSequenceNo}`.includes(q) ||
        (sch?.name || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const handleTabChange = (tab: 'SCHOOLS' | 'TRAINERS' | 'STUDENTS' | 'AUDIT') => {
    setActiveTab(tab);
    setSearchTerm('');
  };

  const openSchoolBundleAudit = (schoolId: string) => {
    setAuditTargetStudentId(undefined);
    setAuditTargetSchoolId(schoolId);
    setActiveTab('AUDIT');
  };

  const openStudentAnswerAudit = (studentId: string, schoolId: string) => {
    setAuditTargetSchoolId(schoolId);
    setAuditTargetStudentId(studentId);
    setActiveTab('AUDIT');
  };

  return (
    <div className="space-y-4 w-full">
      {/* Simple Sub-Tabs */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => handleTabChange('SCHOOLS')}
            className={`px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center ${
              activeTab === 'SCHOOLS'
                ? 'bg-[#233d76] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {language === 'mr' ? `शाळा (${fySchools.length})` : `Schools (${fySchools.length})`}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('TRAINERS')}
            className={`px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center ${
              activeTab === 'TRAINERS'
                ? 'bg-[#233d76] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {language === 'mr'
              ? `प्रशिक्षक (${filteredTrainers.length})`
              : `Trainers (${filteredTrainers.length})`}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('STUDENTS')}
            className={`px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center ${
              activeTab === 'STUDENTS'
                ? 'bg-[#233d76] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {language === 'mr' ? `विद्यार्थी (${fyStudents.length})` : `Students (${fyStudents.length})`}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('AUDIT')}
            className={`inline-flex items-center justify-center space-x-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center ${
              activeTab === 'AUDIT'
                ? 'bg-[#233d76] text-white'
                : 'bg-[#f0da9a]/40 text-[#233d76] hover:bg-[#f0da9a]/70 border border-[#dfaf27]/50'
            }`}
          >
            <Stamp className="w-3.5 h-3.5 text-[#dfaf27]" />
            <span>{language === 'mr' ? 'गठ्ठा पडताळणी (Audit)' : 'Bundle Audit'}</span>
          </button>
        </div>

        {/* Search, Filter, Bulk Upload & Excel Export Controls */}
        {activeTab !== 'AUDIT' && (
          <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-2 w-full lg:w-auto justify-end">
          <button
            type="button"
            onClick={() => setIsBulkUploadOpen(true)}
            className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold bg-[#233d76] hover:bg-[#1a2f5c] text-white shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#dfaf27]" />
            <span>{language === 'mr' ? 'बल्क अपलोड' : 'Bulk Upload'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDeletePaperOpen(true)}
            className="inline-flex items-center justify-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-extrabold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            title={language === 'mr' ? 'पेपरनुसार चाचणी डेटा हटवा' : 'Delete uploaded paper data (MKMH / MMAT / ERT)'}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{language === 'mr' ? 'पेपर डेटा हटवा' : 'Delete Paper Data'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportToExcel(filterSchoolId !== 'ALL' ? filterSchoolId : undefined)}
            className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold bg-[#dfaf27] hover:bg-[#cfa01e] text-[#233d76] shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#233d76]" />
            <span>{language === 'mr' ? 'एक्सेल डाउनलोड (.xlsx)' : 'Download Excel (.xlsx)'}</span>
          </button>

          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="supervision-search"
              name="supervisionSearch"
              aria-label={language === 'mr' ? 'शोधा' : 'Search'}
              type="text"
              placeholder={language === 'mr' ? 'शोधा...' : 'Search...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-sm pl-9 pr-8 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:border-[#233d76] bg-white"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {activeTab === 'STUDENTS' && (
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              {/* School Filter Dropdown */}
              <div className="relative" data-supervision-dropdown="school">
                <button
                  id="supervision-school-filter"
                  type="button"
                  aria-label={language === 'mr' ? 'शाळा निवडा' : 'Filter by school'}
                  aria-expanded={openStudentDropdown === 'SCHOOL'}
                  onClick={() =>
                    setOpenStudentDropdown((prev) => (prev === 'SCHOOL' ? null : 'SCHOOL'))
                  }
                  className="w-full sm:w-52 flex items-center justify-between gap-2 text-sm bg-white border border-slate-300 hover:border-[#233d76] rounded-lg px-3 py-2 text-slate-700 font-semibold cursor-pointer"
                >
                  <span className="truncate">
                    {filterSchoolId === 'ALL'
                      ? language === 'mr'
                        ? 'सर्व शाळा'
                        : 'All Schools'
                      : fySchools.find((s) => s.id === filterSchoolId)?.name || 'School'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      openStudentDropdown === 'SCHOOL' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openStudentDropdown === 'SCHOOL' && (
                  <div className="absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 max-h-60 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterSchoolId('ALL');
                        setFilterClassDivision('ALL');
                        setOpenStudentDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        filterSchoolId === 'ALL'
                          ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                          : 'text-slate-700 hover:bg-slate-50 font-semibold'
                      }`}
                    >
                      <span>{language === 'mr' ? 'सर्व शाळा' : 'All Schools'}</span>
                      {filterSchoolId === 'ALL' && (
                        <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                      )}
                    </button>
                    {fySchools.map((s) => {
                      const isSelected = filterSchoolId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setFilterSchoolId(s.id);
                            setFilterClassDivision('ALL');
                            setOpenStudentDropdown(null);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                              : 'text-slate-700 hover:bg-slate-50 font-semibold'
                          }`}
                        >
                          <span className="truncate">{s.name}</span>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Std & Class/Division Filter Dropdown */}
              <div className="relative" data-supervision-dropdown="class">
                <button
                  id="supervision-class-filter"
                  type="button"
                  aria-label={language === 'mr' ? 'इयत्ता व वर्ग निवडा' : 'Filter by Std & Class'}
                  aria-expanded={openStudentDropdown === 'CLASS'}
                  onClick={() =>
                    setOpenStudentDropdown((prev) => (prev === 'CLASS' ? null : 'CLASS'))
                  }
                  className="w-full sm:w-44 flex items-center justify-between gap-2 text-sm bg-white border border-slate-300 hover:border-[#233d76] rounded-lg px-3 py-2 text-slate-700 font-semibold cursor-pointer"
                >
                  <span className="truncate">
                    {filterClassDivision === 'ALL'
                      ? language === 'mr'
                        ? 'सर्व इयत्ता / वर्ग'
                        : 'All Std & Class'
                      : language === 'mr'
                      ? `इयत्ता ${filterClassDivision}`
                      : `Std. ${filterClassDivision}`}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      openStudentDropdown === 'CLASS' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openStudentDropdown === 'CLASS' && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 max-h-60 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterClassDivision('ALL');
                        setOpenStudentDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        filterClassDivision === 'ALL'
                          ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                          : 'text-slate-700 hover:bg-slate-50 font-semibold'
                      }`}
                    >
                      <span>{language === 'mr' ? 'सर्व इयत्ता / वर्ग' : 'All Std & Class'}</span>
                      {filterClassDivision === 'ALL' && (
                        <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />
                      )}
                    </button>
                    {availableClassDivisions.map((cd) => {
                      const isSelected = filterClassDivision === cd;
                      return (
                        <button
                          key={cd}
                          type="button"
                          onClick={() => {
                            setFilterClassDivision(cd);
                            setOpenStudentDropdown(null);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                              : 'text-slate-700 hover:bg-slate-50 font-semibold'
                          }`}
                        >
                          <span>{language === 'mr' ? `इयत्ता ${cd}` : `Std. ${cd}`}</span>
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
          )}
          </div>
        )}
      </div>

      {/* ======================================================= */}
      {/* 1. SIMPLE SCHOOLS TABLE                                 */}
      {/* ======================================================= */}
      {activeTab === 'SCHOOLS' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-xs sm:text-sm">
                  <th className="py-3 px-4 text-center w-12">#</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'शाळेचे नाव' : 'School Name'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'गाव / तालुका' : 'Location'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'क्षेत्र प्रशिक्षक' : 'Field Trainer'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'तुकडी व चाचण्या' : 'Divisions & Tests'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'विद्यार्थी' : 'Students'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'सत्रे' : 'Sessions'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'शाळा कागदपत्रे' : 'School Docs'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'गठ्ठा पडताळणी' : 'Bundle Audit'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSchools.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      {language === 'mr' ? 'शाळा आढळली नाही' : 'No schools found'}
                    </td>
                  </tr>
                ) : (
                  filteredSchools.map((school, i) => {
                    const schoolSts = fyStudents.filter((s) => s.schoolId === school.id);
                    const studentCount = schoolSts.length;
                    const divSet = Array.from(
                      new Set(schoolSts.map((s) => `${s.standard || '8'}-${s.division || 'A'}`))
                    );
                    const preCount = schoolSts.filter((st) =>
                      assessmentPairs.some((p) => p.studentId === st.id && Boolean(p.preTest))
                    ).length;
                    const postCount = schoolSts.filter((st) =>
                      assessmentPairs.some((p) => p.studentId === st.id && Boolean(p.postTest))
                    ).length;
                    const sessionCount = fySessionLogs.filter((l) => l.schoolId === school.id).length;
                    const schoolAudits = bundleAudits.filter(
                      (a) => a.schoolId === school.id && matchesFinancialYear(a.financialYear, financialYear)
                    );
                    const isVerified = schoolAudits.some((a) => a.status === 'VERIFIED_FOR_PAYMENT');
                    const needsFix = !isVerified && schoolAudits.some((a) => a.status === 'NEEDS_CORRECTION');

                    const schoolDocs = schoolDocuments.filter((d) => d.schoolId === school.id);
                    const hasReqLetter = schoolDocs.some((d) => d.documentType === 'REQUEST_LETTER');
                    const hasStamped = schoolDocs.some((d) => d.documentType === 'STAMPED_COMPLETION_SHEET');
                    const docsCount = (hasReqLetter ? 1 : 0) + (hasStamped ? 1 : 0);

                    return (
                      <tr key={school.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 text-center text-slate-400 font-medium">
                          {i + 1}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {school.name}
                          <span className="text-xs text-slate-400 font-normal ml-2">
                            ({school.organizationCode || 'TRST_DIRECT'})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {school.village}, {school.district}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {getTrainerName(school)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-bold text-[#233d76]">
                            {divSet.length > 0 ? divSet.join(', ') : '-'}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            Pre: {preCount}/{studentCount} • Post: {postCount}/{studentCount}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-slate-800">
                          {studentCount}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md text-xs">
                            {sessionCount}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setDocsModalSchool(school)}
                            className={`inline-flex items-center space-x-1 text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              docsCount === 2
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            <FileText className="w-3 h-3" />
                            <span>{docsCount}/2</span>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => openSchoolBundleAudit(school.id)}
                            className={`inline-flex items-center space-x-1 text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              isVerified
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                : needsFix
                                ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                : 'bg-[#233d76] text-white border-[#233d76] hover:bg-[#1a2d57]'
                            }`}
                          >
                            <Stamp className="w-3 h-3" />
                            <span>
                              {isVerified
                                ? language === 'mr'
                                  ? 'तपासले ✓'
                                  : 'Checked ✓'
                                : needsFix
                                ? language === 'mr'
                                  ? 'दुरुस्ती'
                                  : 'Needs Fix'
                                : language === 'mr'
                                ? 'तपासा →'
                                : 'Audit →'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* 2. SIMPLE TRAINERS TABLE                                */}
      {/* ======================================================= */}
      {activeTab === 'TRAINERS' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-xs sm:text-sm">
                  <th className="py-3 px-4 text-center w-12">#</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'प्रशिक्षकाचे नाव' : 'Trainer Name'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'संस्था' : 'Organization'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'फोन / संपर्क' : 'Contact'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'नेमलेल्या शाळा' : 'Assigned Schools'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'विद्यार्थी' : 'Students'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'नोंदवलेली सत्रे' : 'Sessions Logged'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrainers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      {language === 'mr' ? 'प्रशिक्षक आढळले नाहीत' : 'No trainers found'}
                    </td>
                  </tr>
                ) : (
                  filteredTrainers.map((tr, i) => {
                    const assigned = fySchools.filter(
                      (s) =>
                        s.assignedTrainerId === tr.id ||
                        (tr.authUserId && s.assignedTrainerId === tr.authUserId) ||
                        s.assignedTrainerName === tr.fullName
                    );
                    const assignedIds = new Set(assigned.map((s) => s.id));
                    const studentCount = fyStudents.filter((st) => assignedIds.has(st.schoolId)).length;
                    const sessionCount = fySessionLogs.filter(
                      (l) => assignedIds.has(l.schoolId) || l.conductedBy === tr.id
                    ).length;

                    return (
                      <tr key={tr.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 text-center text-slate-400 font-medium">
                          {i + 1}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{tr.fullName}</td>
                        <td className="py-3 px-4 text-slate-600 font-medium">
                          {tr.organizationCode || 'TRST_DIRECT'}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {tr.phone || tr.email || '-'}
                        </td>
                        <td className="py-3 px-4 text-slate-800">
                          {assigned.length > 0
                            ? assigned.map((s) => s.name).join(', ')
                            : '-'}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-slate-800">
                          {studentCount}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md text-xs">
                            {sessionCount}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* 3. SIMPLE STUDENTS TABLE                                */}
      {/* ======================================================= */}
      {activeTab === 'STUDENTS' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-xs sm:text-sm">
                  <th className="py-3 px-4 text-center w-20">{language === 'mr' ? 'गठ्ठा क्र.' : 'Bundle #'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'विद्यार्थ्याचे नाव' : 'Student Name'}</th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'लिंग' : 'Gender'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'शाळा' : 'School'}</th>
                  <th className="py-3 px-4">{language === 'mr' ? 'क्षेत्र प्रशिक्षक' : 'Field Trainer'}</th>
                  <th className="py-3 px-4 text-center">
                    <div>{language === 'mr' ? 'चाचणी १ (MKMH)' : 'Paper 1 (MKMH)'}</div>
                    <div className="text-[10px] font-medium text-slate-500">
                      {language === 'mr' ? 'पूर्व → उत्तर' : 'Pre → Post'}
                    </div>
                  </th>
                  <th className="py-3 px-4 text-center">
                    <div>{language === 'mr' ? 'चाचणी २ (MMAT)' : 'Paper 2 (MMAT)'}</div>
                    <div className="text-[10px] font-medium text-slate-500">
                      {language === 'mr' ? 'पूर्व → उत्तर' : 'Pre → Post'}
                    </div>
                  </th>
                  <th className="py-3 px-4 text-center">
                    <div>{language === 'mr' ? 'चाचणी ३ (ERT)' : 'Paper 3 (ERT)'}</div>
                    <div className="text-[10px] font-medium text-slate-500">
                      {language === 'mr' ? 'पूर्व → उत्तर' : 'Pre → Post'}
                    </div>
                  </th>
                  <th className="py-3 px-4 text-center">{language === 'mr' ? 'पर्याय पहा' : 'Inspect'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      {language === 'mr' ? 'विद्यार्थी आढळले नाहीत' : 'No students found'}
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((st) => {
                    const sch = schools.find((s) => s.id === st.schoolId);

                    return (
                      <tr key={st.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 text-center font-mono font-bold text-[#233d76]">
                          S-{st.bundleSequenceNo}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {st.fullName}
                          <span className="text-xs text-slate-500 font-medium ml-1.5">
                            ({language === 'mr' ? `इ. ${st.standard || '८'}-${st.division || 'A'}` : `Std. ${st.standard || '8'}-${st.division || 'A'}`})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                              st.gender === 'FEMALE'
                                ? 'bg-pink-50 text-pink-700 border-pink-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {st.gender === 'FEMALE'
                              ? language === 'mr' ? 'मुलगी' : 'Girl'
                              : language === 'mr' ? 'मुलगा' : 'Boy'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{sch?.name || '-'}</td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{getTrainerName(sch)}</td>
                        <td className="py-3 px-4 text-center">
                          {renderPaperCell(st.id, 'MKMH')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {renderPaperCell(st.id, 'MMAT')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {renderPaperCell(st.id, 'ERT')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => openStudentAnswerAudit(st.id, st.schoolId)}
                            className="inline-flex items-center space-x-1 text-xs font-bold text-[#233d76] bg-slate-100 hover:bg-[#f0da9a]/60 px-2.5 py-1 rounded-lg border border-slate-200 cursor-pointer transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{language === 'mr' ? 'उत्तरे' : 'Check'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* 4. PHYSICAL BUNDLE AUDIT & PAYMENT VERIFICATION DESK    */}
      {/* ======================================================= */}
      {activeTab === 'AUDIT' && (
        <BundleAuditDesk
          initialSchoolId={auditTargetSchoolId}
          initialStudentId={auditTargetStudentId}
          onBackToSchools={() => setActiveTab('SCHOOLS')}
        />
      )}

      {docsModalSchool && (
        <SchoolDocsModal
          school={docsModalSchool}
          documents={schoolDocuments.filter((d) => d.schoolId === docsModalSchool.id)}
          language={language}
          onClose={() => setDocsModalSchool(null)}
        />
      )}

      {isBulkUploadOpen && (
        <BulkUploadModal
          isOpen={isBulkUploadOpen}
          onClose={() => setIsBulkUploadOpen(false)}
        />
      )}

      {isDeletePaperOpen && (
        <DeletePaperAssessmentsModal
          isOpen={isDeletePaperOpen}
          onClose={() => setIsDeletePaperOpen(false)}
        />
      )}
    </div>
  );
};
