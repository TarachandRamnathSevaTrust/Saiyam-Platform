import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Users,
  Plus,
  Check,
  UserPlus,
  Info,
  Hash,
  Edit2,
  Trash2,
  X,
  Building2,
  ChevronDown,
} from 'lucide-react';
import { Gender, Student } from '@saiyam/shared';
import { ActiveSchoolBanner } from './ActiveSchoolBanner';
import { ActionToast } from '../common/ActionToast';
import { getScopedSchoolsForUser, canEditFieldRecords } from '../../lib/userGuards';
import { matchesFinancialYear } from '../../lib/formatters';

interface Props {
  onBack?: () => void;
  onNavigate?: (tab: string) => void;
}

export const StudentRoster: React.FC<Props> = ({ onBack, onNavigate }) => {
  const {
    selectedSchool,
    setSelectedSchool,
    schools,
    organizations,
    students,
    sessionLogs,
    addStudent,
    updateStudent,
    deleteStudent,
    language,
    financialYear,
    currentUser,
  } = useApp();

  // Read-only audit mode for Trust Admin and Org Coordinators
  const isTrustAdmin = !canEditFieldRecords(currentUser);

  // Scoped schools for current user & active Financial Year
  const availableSchools = getScopedSchoolsForUser(schools, currentUser, organizations).filter((s) =>
    matchesFinancialYear(s.financialYear, financialYear)
  );

  const activeSchool =
    (selectedSchool && availableSchools.find((s) => s.id === selectedSchool.id)) ||
    availableSchools[0] ||
    null;

  const [isAdding, setIsAdding] = useState(false);
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<Gender>('FEMALE');
  const [standard, setStandard] = useState('8');
  const [division, setDivision] = useState('A');
  const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);
  const classDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isClassDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (classDropdownRef.current && !classDropdownRef.current.contains(e.target as Node)) {
        setIsClassDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isClassDropdownOpen]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastKey, setToastKey] = useState(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setToastKey((k) => k + 1);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3500);
  };

  // Edit Student state
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editGender, setEditGender] = useState<Gender>('FEMALE');
  const [editStandard, setEditStandard] = useState('8');
  const [editDivision, setEditDivision] = useState('A');
  const [editBundleSequenceNo, setEditBundleSequenceNo] = useState<number | string>(1);
  const [isEditClassDropdownOpen, setIsEditClassDropdownOpen] = useState(false);

  useEffect(() => {
    if (!isEditClassDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-edit-class-dropdown]')) {
        setIsEditClassDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isEditClassDropdownOpen]);

  if (!activeSchool) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-xl mx-auto shadow-2xs">
        <p className="text-slate-600 font-semibold mb-3">
          {language === 'mr' ? 'कोणतीही शाळा उपलब्ध नाही. कृपया आधी शाळा नोंदणी करा.' : 'No schools available. Please register a school first.'}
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

  const schoolStudents = students
    .filter((s) => s.schoolId === activeSchool.id)
    .sort((a, b) => a.bundleSequenceNo - b.bundleSequenceNo);

  // Only allow classes & divisions that have been logged in Sessions for this school
  const availableClasses = Array.from(
    new Map(
      sessionLogs
        .filter((l) => l.schoolId === activeSchool.id)
        .map((l) => ({
          standard: (l.standard || '8').trim(),
          division: (l.division || 'A').trim().toUpperCase(),
        }))
        .map((c) => [`${c.standard}-${c.division}`, c])
    ).values()
  ).sort((a, b) => `${a.standard}-${a.division}`.localeCompare(`${b.standard}-${b.division}`));

  const selectedClassKey = `${standard.trim()}-${division.trim().toUpperCase()}`;
  const hasSelectedInDropdown = availableClasses.some(
    (c) => `${c.standard}-${c.division}` === selectedClassKey
  );
  const effectiveStandard =
    availableClasses.length > 0
      ? hasSelectedInDropdown
        ? standard.trim()
        : availableClasses[0].standard
      : '';
  const effectiveDivision =
    availableClasses.length > 0
      ? hasSelectedInDropdown
        ? division.trim().toUpperCase()
        : availableClasses[0].division
      : '';

  const nextSequenceNo = schoolStudents.length + 1;

  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || availableClasses.length === 0) return;

    const addedName = fullName.trim();
    addStudent({
      schoolId: activeSchool.id,
      bundleSequenceNo: nextSequenceNo,
      fullName: addedName,
      gender,
      standard: effectiveStandard,
      division: effectiveDivision,
    });

    setFullName('');
    triggerToast(
      language === 'mr'
        ? `S-${nextSequenceNo} (${addedName}) ${activeSchool.name} मध्ये नोंदवले!`
        : `S-${nextSequenceNo} (${addedName}) added to ${activeSchool.name}!`
    );
  };

  const handleStartEdit = (student: Student) => {
    setEditingStudentId(student.id);
    setEditFullName(student.fullName);
    setEditGender(student.gender);
    setEditStandard(student.standard);
    setEditDivision(student.division);
    setEditBundleSequenceNo(student.bundleSequenceNo);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudentId || !editFullName.trim()) return;

    updateStudent(editingStudentId, {
      fullName: editFullName.trim(),
      gender: editGender,
      standard: editStandard,
      division: editDivision,
      bundleSequenceNo: Number(editBundleSequenceNo) || 1,
    });

    setEditingStudentId(null);
    triggerToast(
      language === 'mr'
        ? 'विद्यार्थ्याची माहिती अद्ययावत झाली!'
        : 'Student record updated!'
    );
  };

  const handleDelete = (student: Student) => {
    const confirmText =
      language === 'mr'
        ? `खात्री करा: ${student.fullName} (S-${student.bundleSequenceNo}) ची नोंद काढून टाकायची आहे का? यामुळे या विद्यार्थ्याच्या चाचण्यांची नोंदही हटवली जाईल.`
        : `Are you sure you want to delete ${student.fullName} (S-${student.bundleSequenceNo})? This will also remove their test records.`;

    if (window.confirm(confirmText)) {
      deleteStudent(student.id);
    }
  };

  return (
    <div className="space-y-5 w-full">
      {/* Back button, Title & Prominent Active School Banner */}
      <ActiveSchoolBanner
        title={language === 'mr' ? 'विद्यार्थी नोंदणी (Roster)' : 'Student Registration'}
        activeSchool={activeSchool}
        availableSchools={availableSchools}
        onSelectSchool={(found) => setSelectedSchool(found)}
        selectId="roster-school-select"
        language={language}
        onBack={onBack}
        actions={
          isTrustAdmin ? (
            <span className="text-xs bg-[#f0da9a]/60 text-[#233d76] font-bold px-3 py-1.5 rounded-lg border border-[#dfaf27]/40">
              {language === 'mr' ? 'विश्वस्त निरीक्षण (Read-Only)' : 'Trust Audit Mode'}
            </span>
          ) : undefined
        }
      />

      {/* Trust Admin Read-Only Notice */}
      {isTrustAdmin && (
        <div className="bg-[#233d76] text-white p-3 rounded-xl flex items-center justify-between text-xs">
          <span className="font-semibold">
            {language === 'mr'
              ? '👁️ विश्वस्त निरीक्षण मोड: आपण विद्यार्थ्यांची यादी तपासत आहात. केवळ क्षेत्र प्रशिक्षक प्रत्यक्ष नोंदणी करू शकतात.'
              : '👁️ Trust Audit View: Reviewing registered students. Only field trainers can register students on-ground.'}
          </span>
          <span className="font-mono text-[#f0da9a] font-bold">
            {schoolStudents.length} {language === 'mr' ? 'विद्यार्थी' : 'students'}
          </span>
        </div>
      )}

      {/* Physical Paper Bundle Alignment Banner (Matching Page 105 of Manual) */}
      <div className="bg-[#f0da9a]/30 border border-[#dfaf27]/50 rounded-2xl p-4 text-[#233d76] flex items-start space-x-3 shadow-2xs">
        <div className="w-7 h-7 rounded-lg bg-[#dfaf27]/40 text-[#233d76] flex items-center justify-center shrink-0 mt-0.5 font-bold">
          <Info className="w-4 h-4" />
        </div>
        <div className="text-xs leading-relaxed">
          <strong>{language === 'mr' ? 'सूचना: ' : 'Instruction: '}</strong>
          {language === 'mr'
            ? 'पूर्व चाचणीच्या क्रमाने लावलेला आणि नंबर लिहिलेला गठ्ठा घेऊन बसावे. गठ्ठ्याचा क्रम (S-1, S-2...) आणि app मधला क्रम सारखाच असावा. गरज भासल्यास आपण विद्यार्थ्यास संपादित किंवा हटवू शकता.'
            : 'Hold the numbered physical bundle of test sheets. Register students in the exact same serial order (S-1, S-2...). You can edit or delete students anytime.'}
        </div>
      </div>

      {/* Roster & Add Form Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs">
        {/* Quick Add Form (Matching Page 105: विद्यार्थी माहिती) */}
        {!isTrustAdmin && isAdding && !editingStudentId && (
          <form
            onSubmit={handleAddStudent}
            className="bg-slate-50/70 p-5 border-b border-slate-200 animate-fadeIn"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs sm:text-sm font-bold text-[#233d76] flex items-center space-x-1.5">
                <UserPlus className="w-4 h-4 text-[#dfaf27]" />
                <span>
                  {language === 'mr'
                    ? `विद्यार्थी माहिती (गठ्ठा क्र. S-${nextSequenceNo})`
                    : `Student Information (Serial # S-${nextSequenceNo})`}
                </span>
              </span>
              <div className="flex items-center space-x-2">
                <span className="inline-flex items-center space-x-1.5 text-xs font-extrabold bg-[#233d76] text-white px-3 py-1 rounded-lg shadow-2xs">
                  <Building2 className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
                  <span>
                    {language === 'mr'
                      ? `शाळा: ${activeSchool.name} (${activeSchool.village})`
                      : `Adding to: ${activeSchool.name} (${activeSchool.village})`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title={language === 'mr' ? 'फॉर्म बंद करा' : 'Close Form'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {/* Token Number */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {language === 'mr' ? 'गठ्ठा क्र.' : 'Bundle #'}
                </label>
                <div className="w-full text-sm font-mono font-bold bg-white px-3 py-2 rounded-xl border border-slate-300 text-[#233d76] flex items-center justify-center">
                  <Hash className="w-3.5 h-3.5 mr-0.5 text-[#dfaf27]" />
                  S-{nextSequenceNo}
                </div>
              </div>

              {/* Full Name */}
              <div className="sm:col-span-5">
                <label htmlFor="roster-add-full-name" className="block text-[11px] font-bold text-slate-600 mb-1">
                  {language === 'mr' ? 'विद्यार्थ्याचे नाव *' : 'Student Full Name *'}
                </label>
                <input
                  id="roster-add-full-name"
                  name="fullName"
                  type="text"
                  required
                  placeholder={language === 'mr' ? 'विद्यार्थ्याचे पूर्ण नाव' : 'Student Full Name'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full text-sm bg-white px-3 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
                  autoFocus
                />
              </div>

              {/* Gender (2-tap segmented toggle instead of wide native select) */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {language === 'mr' ? 'लिंग *' : 'Gender *'}
                </label>
                <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setGender('FEMALE')}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      gender === 'FEMALE'
                        ? 'bg-[#233d76] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {language === 'mr' ? 'मुलगी' : 'Female'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender('MALE')}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      gender === 'MALE'
                        ? 'bg-[#233d76] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {language === 'mr' ? 'मुलगा' : 'Male'}
                  </button>
                </div>
              </div>

              {/* Class & Division Custom Dropdown (Strictly populated from Sessions) */}
              <div className="sm:col-span-2 relative" ref={classDropdownRef}>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {language === 'mr' ? 'वर्ग व तुकडी *' : 'Class & Div *'}
                </label>
                {availableClasses.length > 0 ? (
                  <>
                    <button
                      id="roster-add-class-select"
                      type="button"
                      onClick={() => setIsClassDropdownOpen((o) => !o)}
                      className="w-full text-sm bg-white px-3 py-2 rounded-xl border border-slate-300 hover:border-[#233d76] font-bold text-[#233d76] flex items-center justify-between focus:ring-2 focus:ring-[#233d76] focus:outline-hidden cursor-pointer transition-colors"
                    >
                      <span className="truncate">
                        {language === 'mr'
                          ? `इयत्ता ${effectiveStandard}-${effectiveDivision}`
                          : `Class ${effectiveStandard}-${effectiveDivision}`}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isClassDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isClassDropdownOpen && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-lg z-30 py-1 max-h-52 overflow-y-auto">
                        {availableClasses.map((c) => {
                          const key = `${c.standard}-${c.division}`;
                          const isSelected =
                            key === `${effectiveStandard}-${effectiveDivision}`;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => {
                                setStandard(c.standard);
                                setDivision(c.division);
                                setIsClassDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#233d76] text-white'
                                  : 'text-slate-800 hover:bg-[#f0da9a]/35'
                              }`}
                            >
                              <span>
                                {language === 'mr' ? `इयत्ता ${key}` : `Class ${key}`}
                              </span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-[#dfaf27]" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2 text-[11px] font-bold text-amber-900 flex items-center justify-between gap-2">
                    <span>
                      {language === 'mr'
                        ? 'आधी १. सत्रांमध्ये वर्ग नोंदवा'
                        : 'Log a Session first to add a class'}
                    </span>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('SESSIONS')}
                        className="text-[#233d76] underline shrink-0 cursor-pointer"
                      >
                        {language === 'mr' ? 'सत्रे →' : 'Sessions →'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Save Button */}
              <div className="sm:col-span-1 flex items-end">
                <button
                  type="submit"
                  disabled={availableClasses.length === 0}
                  className={`w-full font-bold p-2.5 rounded-xl shadow-xs flex items-center justify-center space-x-2 transition-colors ${
                    availableClasses.length > 0
                      ? 'bg-[#233d76] hover:bg-[#1b2f5c] text-white cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                  title={language === 'mr' ? 'जतन करा' : 'Save Student'}
                >
                  <Check className={`w-4 h-4 ${availableClasses.length > 0 ? 'text-[#dfaf27]' : 'text-slate-400'}`} />
                  <span className="sm:hidden font-bold text-xs">
                    {language === 'mr' ? 'विद्यार्थी जतन करा' : 'Save Student'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Student List (Matching Page 106: विद्यार्थी - यादी) */}
        <div className="p-4 bg-slate-50/50 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2">
          <div className="flex items-center space-x-2.5">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              {language === 'mr' ? 'विद्यार्थी - यादी' : 'Student List'}
            </span>
            <span className="text-xs bg-[#233d76] text-white font-bold px-2.5 py-0.5 rounded-full">
              {schoolStudents.length} {language === 'mr' ? 'नोंदवलेले' : 'Registered'}
            </span>
          </div>

          {!isTrustAdmin && schoolStudents.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingStudentId(null);
                setIsAdding(!isAdding);
              }}
              className="flex items-center space-x-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {isAdding ? (
                <X className="w-4 h-4 text-[#dfaf27]" />
              ) : (
                <Plus className="w-4 h-4 text-[#dfaf27]" />
              )}
              <span>
                {isAdding
                  ? language === 'mr'
                    ? 'फॉर्म बंद करा'
                    : 'Close Form'
                  : language === 'mr'
                  ? 'नवीन विद्यार्थी जोडा'
                  : 'Add Student'}
              </span>
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {schoolStudents.length === 0 ? (
            <div className="p-10 text-center text-slate-500">
              <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                {language === 'mr' ? 'अद्याप विद्यार्थी नोंदवलेले नाहीत' : 'No students added yet'}
              </p>
              <p className="text-xs text-slate-400 mt-1 mb-4">
                {language === 'mr'
                  ? 'विद्यार्थी नोंदवण्यासाठी खालील बटणावर क्लिक करा.'
                  : 'Click below to register the first student.'}
              </p>
              {!isTrustAdmin && !isAdding && (
                <button
                  type="button"
                  onClick={() => setIsAdding(true)}
                  className="inline-flex items-center space-x-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#dfaf27]" />
                  <span>{language === 'mr' ? 'नवीन विद्यार्थी जोडा' : 'Add First Student'}</span>
                </button>
              )}
            </div>
          ) : (
            schoolStudents.map((student) => {
              const isEditingThis = editingStudentId === student.id;

              if (isEditingThis) {
                return (
                  <form
                    key={student.id}
                    onSubmit={handleSaveEdit}
                    className="p-4 bg-[#f0da9a]/25 border-y-2 border-[#dfaf27] space-y-3 animate-fadeIn"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#233d76] flex items-center space-x-1.5">
                        <Edit2 className="w-3.5 h-3.5 text-[#dfaf27]" />
                        <span>
                          {language === 'mr'
                            ? `विद्यार्थी माहिती संपादित करा (S-${editBundleSequenceNo})`
                            : `Edit Student Information (S-${editBundleSequenceNo})`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingStudentId(null)}
                        className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                      {/* Bundle Serial # */}
                      <div className="sm:col-span-2">
                        <label htmlFor={`roster-edit-bundle-${student.id}`} className="block text-[11px] font-bold text-slate-600 mb-1">
                          {language === 'mr' ? 'गठ्ठा क्र.' : 'Bundle #'}
                        </label>
                        <input
                          id={`roster-edit-bundle-${student.id}`}
                          name="bundleSequenceNo"
                          type="number"
                          required
                          min={1}
                          value={editBundleSequenceNo}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setEditBundleSequenceNo('');
                              return;
                            }
                            const parsed = parseInt(val.replace(/\D/g, ''), 10);
                            setEditBundleSequenceNo(isNaN(parsed) ? '' : parsed);
                          }}
                          className="w-full font-mono font-bold bg-white px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                        />
                      </div>

                      {/* Full Name */}
                      <div className="sm:col-span-5">
                        <label htmlFor={`roster-edit-name-${student.id}`} className="block text-[11px] font-bold text-slate-600 mb-1">
                          {language === 'mr' ? 'विद्यार्थ्याचे पूर्ण नाव *' : 'Student Full Name *'}
                        </label>
                        <input
                          id={`roster-edit-name-${student.id}`}
                          name="editFullName"
                          type="text"
                          required
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="w-full bg-white px-2.5 py-1.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#233d76]"
                          autoFocus
                        />
                      </div>

                      {/* Gender (Compact 2-button toggle) */}
                      <div className="sm:col-span-2">
                        <span className="block text-[11px] font-bold text-slate-600 mb-1">
                          {language === 'mr' ? 'लिंग' : 'Gender'}
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditGender('FEMALE')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              editGender === 'FEMALE'
                                ? 'bg-[#233d76] text-white border-[#233d76]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {language === 'mr' ? 'मुलगी' : 'Female'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditGender('MALE')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              editGender === 'MALE'
                                ? 'bg-[#233d76] text-white border-[#233d76]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {language === 'mr' ? 'मुलगा' : 'Male'}
                          </button>
                        </div>
                      </div>

                      {/* Class & Division (strictly from session-logged classes, preserving current student class if historical) */}
                      <div className="sm:col-span-3" data-edit-class-dropdown>
                        <label htmlFor={`roster-edit-class-${student.id}`} className="block text-[11px] font-bold text-slate-600 mb-1">
                          {language === 'mr' ? 'वर्ग व तुकडी' : 'Class & Div'}
                        </label>
                        {(() => {
                          const editCurrentKey = `${editStandard.trim()}-${editDivision.trim().toUpperCase()}`;
                          const editOptions = Array.from(
                            new Map(
                              [
                                ...availableClasses,
                                { standard: editStandard.trim(), division: editDivision.trim().toUpperCase() },
                              ].map((c) => [`${c.standard}-${c.division}`, c])
                            ).values()
                          ).sort((a, b) =>
                            `${a.standard}-${a.division}`.localeCompare(`${b.standard}-${b.division}`)
                          );

                          return (
                            <div className="relative">
                              <button
                                id={`roster-edit-class-${student.id}`}
                                type="button"
                                aria-expanded={isEditClassDropdownOpen}
                                onClick={() => setIsEditClassDropdownOpen((prev) => !prev)}
                                className="w-full flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold text-[#233d76] cursor-pointer"
                              >
                                <span className="truncate">
                                  {language === 'mr' ? `इयत्ता ${editCurrentKey}` : `Class ${editCurrentKey}`}
                                </span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                                    isEditClassDropdownOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              {isEditClassDropdownOpen && (
                                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 max-h-48 overflow-y-auto">
                                  {editOptions.map((c) => {
                                    const key = `${c.standard}-${c.division}`;
                                    const isSelected = key === editCurrentKey;
                                    return (
                                      <button
                                        key={key}
                                        type="button"
                                        onClick={() => {
                                          setEditStandard(c.standard || '8');
                                          setEditDivision((c.division || 'A').toUpperCase());
                                          setIsEditClassDropdownOpen(false);
                                        }}
                                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                          isSelected
                                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                                        }`}
                                      >
                                        <span>
                                          {language === 'mr' ? `इयत्ता ${key}` : `Class ${key}`}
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
                          );
                        })()}
                      </div>
                    </div>

                    <div className="flex justify-end space-x-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingStudentId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {language === 'mr' ? 'रद्द करा' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-[#233d76] hover:bg-[#1b2f5c] text-white shadow-xs cursor-pointer flex items-center space-x-1"
                      >
                        <Check className="w-3.5 h-3.5 text-[#dfaf27]" />
                        <span>{language === 'mr' ? 'बदल जतन करा' : 'Save Changes'}</span>
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={student.id}
                  className="px-6 py-3 flex items-center justify-between hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center space-x-3">
                    <span className="font-mono text-xs font-bold bg-[#f0da9a]/50 text-[#233d76] px-2.5 py-1 rounded-lg border border-[#dfaf27]/40">
                      S-{student.bundleSequenceNo}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{student.fullName}</h4>
                      <span className="text-xs text-slate-500">
                        {student.gender === 'FEMALE' ? (language === 'mr' ? 'मुलगी' : 'Female') : (language === 'mr' ? 'मुलगा' : 'Male')} • {language === 'mr' ? 'इयत्ता' : 'Class'}{' '}
                        {student.standard}-{student.division}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100 hidden sm:inline-block">
                      {language === 'mr' ? 'नोंद झाली' : 'Saved'}
                    </span>

                    {!isTrustAdmin && (
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => handleStartEdit(student)}
                          className="p-1.5 text-slate-400 hover:text-[#233d76] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title={language === 'mr' ? 'विद्यार्थी माहिती संपादित करा' : 'Edit student details'}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(student)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title={language === 'mr' ? 'विद्यार्थी हटवा' : 'Delete student'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {schoolStudents.length > 0 && onNavigate && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
            <span className="text-xs text-slate-500">
              {language === 'mr' ? 'पुढील पायरी: पूर्व चाचण्या नोंदवा' : 'Next Step: Conduct Pre-Tests'}
            </span>
            <button
              onClick={() => onNavigate('ASSESSMENTS')}
              className="flex items-center space-x-1.5 bg-[#dfaf27] hover:bg-[#b88d18] text-[#233d76] font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <span>{language === 'mr' ? 'पूर्व / उत्तर चाचण्या →' : 'Pre / Post Tests →'}</span>
            </button>
          </div>
        )}
      </div>

      <ActionToast
        message={toastMsg}
        flashKey={toastKey}
        onDismiss={() => setToastMsg(null)}
      />
    </div>
  );
};
