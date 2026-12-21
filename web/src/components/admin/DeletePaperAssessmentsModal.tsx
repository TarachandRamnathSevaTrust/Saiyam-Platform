import React, { useState, useMemo } from 'react';
import { PaperType } from '@saiyam/shared';
import { useApp } from '../../context/AppContext';
import { matchesFinancialYear } from '../../lib/formatters';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';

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
  const [selectedPaper, setSelectedPaper] = useState<PaperType>('MKMH');
  const [selectedPhase, setSelectedPhase] = useState<'PRE' | 'POST' | 'BOTH'>('PRE');
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
      if (pair.paperType !== selectedPaper || !matchingStudentIds.has(pair.studentId)) return;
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'शाळा निवडा *' : 'Select School *'}
              </label>
              <select
                value={activeSchoolId}
                onChange={(e) => {
                  setSelectedSchoolId(e.target.value);
                  setSelectedClassDiv('ALL');
                  setSuccessMsg(null);
                  setErrorMsg(null);
                }}
                disabled={isDeleting}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
              >
                {fySchools.length === 0 ? (
                  <option value="">No schools in selected FY</option>
                ) : (
                  fySchools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.financialYear || '2026-27'})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'इयत्ता व तुकडी' : 'Class / Division'}
              </label>
              <select
                value={selectedClassDiv}
                onChange={(e) => {
                  setSelectedClassDiv(e.target.value);
                  setSuccessMsg(null);
                }}
                disabled={isDeleting}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
              >
                <option value="ALL">
                  {language === 'mr' ? 'सर्व वर्ग (All Classes)' : 'All Classes'}
                </option>
                {classDivOptions.map((cd) => (
                  <option key={cd} value={cd}>
                    {cd}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'पेपर निवडा *' : 'Paper *'}
              </label>
              <select
                value={selectedPaper}
                onChange={(e) => {
                  setSelectedPaper(e.target.value as PaperType);
                  setSuccessMsg(null);
                }}
                disabled={isDeleting}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
              >
                <option value="MKMH">1. MKMH</option>
                <option value="MMAT">2. MMAT</option>
                <option value="ERT">3. MMET (ERT)</option>
              </select>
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
