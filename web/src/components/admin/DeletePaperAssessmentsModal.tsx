import React, { useState, useMemo, useEffect } from 'react';
import { PaperType } from '@saiyam/shared';
import { useApp } from '../../context/AppContext';
import { matchesFinancialYear } from '../../lib/formatters';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Trash2, X } from 'lucide-react';

interface DeletePaperAssessmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DeletePaperAssessmentsModal: React.FC<DeletePaperAssessmentsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    schools,
    students,
    assessmentPairs,
    financialYear,
    language,
    deleteAssessmentsByScope,
  } = useApp();

  const fySchools = useMemo(
    () => schools.filter((s) => matchesFinancialYear(s.financialYear, financialYear)),
    [schools, financialYear]
  );

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(fySchools[0]?.id || '');
  const [selectedClassDiv, setSelectedClassDiv] = useState<string>('ALL');
  const [selectedPaper, setSelectedPaper] = useState<PaperType | 'ALL'>('ALL');
  const [selectedPhase, setSelectedPhase] = useState<'PRE' | 'POST' | 'BOTH'>('PRE');
  const [openDropdown, setOpenDropdown] = useState<'SCHOOL' | 'CLASS' | 'PAPER' | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-delete-paper-dropdown]')) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openDropdown]);

  const activeSchoolId = useMemo(() => {
    if (fySchools.some((s) => s.id === selectedSchoolId)) return selectedSchoolId;
    return fySchools[0]?.id || '';
  }, [fySchools, selectedSchoolId]);

  const classDivOptions = useMemo(() => {
    const set = new Set<string>();
    students
      .filter(
        (st) =>
          st.schoolId === activeSchoolId &&
          matchesFinancialYear(st.financialYear, financialYear)
      )
      .forEach((st) => {
        set.add(`${st.standard}-${st.division.toUpperCase()}`);
      });
    return Array.from(set).sort();
  }, [students, activeSchoolId, financialYear]);

  const matchingCount = useMemo(() => {
    if (!activeSchoolId) return 0;
    const [std, div] =
      selectedClassDiv !== 'ALL' ? selectedClassDiv.split('-') : [undefined, undefined];

    const matchingStudentIds = new Set(
      students
        .filter(
          (st) =>
            st.schoolId === activeSchoolId &&
            matchesFinancialYear(st.financialYear, financialYear) &&
            (!std || st.standard === std) &&
            (!div || st.division.toUpperCase() === div)
        )
        .map((st) => st.id)
    );

    let count = 0;
    assessmentPairs.forEach((pair) => {
      if (
        (selectedPaper !== 'ALL' && pair.paperType !== selectedPaper) ||
        !matchingStudentIds.has(pair.studentId)
      ) {
        return;
      }
      if ((selectedPhase === 'PRE' || selectedPhase === 'BOTH') && pair.preTest) count += 1;
      if ((selectedPhase === 'POST' || selectedPhase === 'BOTH') && pair.postTest) count += 1;
    });
    return count;
  }, [
    activeSchoolId,
    selectedClassDiv,
    selectedPaper,
    selectedPhase,
    students,
    assessmentPairs,
    financialYear,
  ]);

  if (!isOpen) return null;

  const handleDelete = async () => {
    if (!activeSchoolId || isDeleting || matchingCount === 0) return;
    setIsDeleting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const [std, div] =
      selectedClassDiv !== 'ALL' ? selectedClassDiv.split('-') : [undefined, undefined];

    const res = await deleteAssessmentsByScope({
      schoolId: activeSchoolId,
      paperType: selectedPaper,
      phase: selectedPhase,
      standard: std,
      division: div,
      financialYear,
    });
    setIsDeleting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to delete paper assessments.');
      return;
    }

    setSuccessMsg(
      language === 'mr'
        ? `${selectedPaper} (${selectedPhase}) च्या ${res.deletedCount || matchingCount} चाचण्या यशस्वीरीत्या हटवल्या!`
        : `Deleted ${res.deletedCount || matchingCount} ${selectedPaper} (${selectedPhase}) assessment record(s)!`
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-rose-200 overflow-hidden animate-fadeIn">
        <div className="bg-rose-600 px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-200 shrink-0" />
            <div>
              <h3 className="font-bold text-base leading-tight">
                {language === 'mr'
                  ? 'पेपरनुसार चाचणी डेटा हटवा'
                  : 'Delete Uploaded Paper Data (Paper-Wise)'}
              </h3>
              <p className="text-[11px] text-rose-100">
                {language === 'mr'
                  ? 'चुकीचा अपलोड झाल्यास शाळा, वर्ग आणि पेपरनुसार Pre/Post डेटा हटवा.'
                  : 'Safely remove Pre or Post assessments by School, Class & Paper.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="text-rose-100 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* School Custom Dropdown */}
            <div className="sm:col-span-2 relative" data-delete-paper-dropdown="school">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'शाळा निवडा *' : 'Select School *'}
              </label>
              <button
                type="button"
                disabled={isDeleting || fySchools.length === 0}
                onClick={() =>
                  setOpenDropdown((prev) => (prev === 'SCHOOL' ? null : 'SCHOOL'))
                }
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:border-[#233d76] bg-white text-sm font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
              >
                <span className="truncate">
                  {fySchools.length === 0
                    ? 'No schools in selected FY'
                    : (() => {
                        const active = fySchools.find((s) => s.id === activeSchoolId);
                        return active
                          ? `${active.name} (${active.financialYear || '2026-27'})`
                          : '';
                      })()}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    openDropdown === 'SCHOOL' ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openDropdown === 'SCHOOL' && fySchools.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl shadow-2xl border border-slate-200 z-50 max-h-56 overflow-y-auto py-1">
                  {fySchools.map((s) => {
                    const isSelected = activeSchoolId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedSchoolId(s.id);
                          setSelectedClassDiv('ALL');
                          setSuccessMsg(null);
                          setErrorMsg(null);
                          setOpenDropdown(null);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span className="truncate">
                          {s.name} ({s.financialYear || '2026-27'})
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Class / Division Custom Dropdown */}
            <div className="relative" data-delete-paper-dropdown="class">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'इयत्ता व तुकडी' : 'Class / Division'}
              </label>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() =>
                  setOpenDropdown((prev) => (prev === 'CLASS' ? null : 'CLASS'))
                }
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:border-[#233d76] bg-white text-sm font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
              >
                <span className="truncate">
                  {selectedClassDiv === 'ALL'
                    ? language === 'mr'
                      ? 'सर्व वर्ग (All Classes)'
                      : 'All Classes'
                    : selectedClassDiv}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    openDropdown === 'CLASS' ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openDropdown === 'CLASS' && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl shadow-2xl border border-slate-200 z-50 max-h-48 overflow-y-auto py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClassDiv('ALL');
                      setSuccessMsg(null);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      selectedClassDiv === 'ALL'
                        ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                        : 'text-slate-700 hover:bg-slate-50 font-semibold'
                    }`}
                  >
                    <span>{language === 'mr' ? 'सर्व वर्ग (All Classes)' : 'All Classes'}</span>
                    {selectedClassDiv === 'ALL' && (
                      <Check className="w-3.5 h-3.5 text-[#233d76]" />
                    )}
                  </button>
                  {classDivOptions.map((cd) => {
                    const isSelected = selectedClassDiv === cd;
                    return (
                      <button
                        key={cd}
                        type="button"
                        onClick={() => {
                          setSelectedClassDiv(cd);
                          setSuccessMsg(null);
                          setOpenDropdown(null);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span>{cd}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Paper Custom Dropdown */}
            <div className="relative" data-delete-paper-dropdown="paper">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'पेपर निवडा *' : 'Paper *'}
              </label>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() =>
                  setOpenDropdown((prev) => (prev === 'PAPER' ? null : 'PAPER'))
                }
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:border-[#233d76] bg-white text-sm font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
              >
                <span className="truncate">
                  {selectedPaper === 'ALL'
                    ? language === 'mr'
                      ? 'सर्व पेपर्स'
                      : 'All Papers'
                    : selectedPaper === 'MKMH'
                    ? '1. MKMH'
                    : selectedPaper === 'MMAT'
                    ? '2. MMAT'
                    : '3. MMET (ERT)'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    openDropdown === 'PAPER' ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openDropdown === 'PAPER' && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl shadow-2xl border border-slate-200 z-50 py-1 overflow-hidden">
                  {(
                    [
                      { id: 'ALL', label: language === 'mr' ? 'सर्व पेपर्स (All)' : 'All Papers' },
                      { id: 'MKMH', label: '1. MKMH' },
                      { id: 'MMAT', label: '2. MMAT' },
                      { id: 'ERT', label: '3. MMET (ERT)' },
                    ] as const
                  ).map((opt) => {
                    const isSelected = selectedPaper === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSelectedPaper(opt.id);
                          setSuccessMsg(null);
                          setOpenDropdown(null);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {language === 'mr' ? 'चाचणी टप्पा (Phase) *' : 'Assessment Phase *'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'PRE', label: 'PRE Only' },
                  { id: 'POST', label: 'POST Only' },
                  { id: 'BOTH', label: 'PRE + POST' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    setSelectedPhase(opt.id);
                    setSuccessMsg(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedPhase === opt.id
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-rose-50/80 border border-rose-200 rounded-xl p-3 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              {language === 'mr'
                ? 'हटवल्या जाणाऱ्या चाचणी नोंदी:'
                : 'Matching test records to delete:'}
            </span>
            <span className="text-base font-black text-rose-700">{matchingCount}</span>
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs font-bold flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isDeleting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {language === 'mr' ? 'बंद करा' : 'Close'}
            </button>
            <button
              type="button"
              disabled={isDeleting || matchingCount === 0}
              onClick={() => void handleDelete()}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isDeleting
                  ? language === 'mr'
                    ? 'हटवत आहे...'
                    : 'Deleting...'
                  : language === 'mr'
                  ? `${selectedPaper} (${selectedPhase}) डेटा हटवा`
                  : `Delete ${selectedPaper} (${selectedPhase})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
