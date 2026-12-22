import React, { useState, useMemo, useRef } from 'react';
import type { PaperType } from '@saiyam/shared';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { getCurrentFinancialYear } from '../../lib/formatters';
import { normalizeOrgCode } from '../../lib/security';
import { findUserAssignmentConflict } from '../../lib/userGuards';
import {
  BulkImportSummary,
  BulkParseResult,
  downloadBulkUploadTemplate,
  executeBulkImport,
  parseBulkUploadWorkbook,
} from '../../lib/bulkImport';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  Building2,
  Calendar,
  UserCheck,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';

interface BulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessNotify?: (message: string) => void;
}

export const BulkUploadModal: React.FC<BulkUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccessNotify,
}) => {
  const {
    organizations,
    users,
    schools,
    students,
    questions,
    availableFinancialYears,
    financialYear,
    setFinancialYear,
    setSelectedOrgFilter,
    language,
    refreshData,
  } = useApp();

  const mkmhInputRef = useRef<HTMLInputElement | null>(null);
  const mmatInputRef = useRef<HTMLInputElement | null>(null);
  const ertInputRef = useRef<HTMLInputElement | null>(null);

  const defaultOrgCode = useMemo(
    () => organizations[0]?.code || 'TRST_DIRECT',
    [organizations]
  );

  const [selectedOrgCode, setSelectedOrgCode] = useState<string>(defaultOrgCode);
  const [selectedFY, setSelectedFY] = useState<string>(() =>
    financialYear && financialYear !== 'ALL' ? financialYear : getCurrentFinancialYear()
  );

  // Trainer assignment mode: 'EXISTING' or 'NEW'
  const [trainerMode, setTrainerMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [selectedTrainerId, setSelectedTrainerId] = useState<string>('');
  const [newTrainerName, setNewTrainerName] = useState('');
  const [newTrainerEmail, setNewTrainerEmail] = useState('');
  const [newTrainerPhone, setNewTrainerPhone] = useState('');
  const [newTrainerPassword, setNewTrainerPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Per-paper file & parse state
  const [paperUploads, setPaperUploads] = useState<
    Record<PaperType, { fileNames: string[]; parsed: BulkParseResult | null }>
  >({
    MKMH: { fileNames: [], parsed: null },
    MMAT: { fileNames: [], parsed: null },
    ERT: { fileNames: [], parsed: null },
  });

  // Execution state
  const [isImporting, setIsImporting] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<BulkImportSummary | null>(null);

  const selectedOrg = useMemo(
    () =>
      organizations.find(
        (o) => normalizeOrgCode(o.code) === normalizeOrgCode(selectedOrgCode)
      ) || organizations[0],
    [organizations, selectedOrgCode]
  );

  const trainerOptions = useMemo(() => {
    const cleanOrg = normalizeOrgCode(selectedOrg?.code || selectedOrgCode);
    return users.filter((u) => {
      if (u.role !== 'FIELD_TRAINER' && u.role !== 'HEAD_TRAINER') return false;
      if (selectedOrg?.id && u.organizationId === selectedOrg.id) return true;
      if (u.organizationCode && normalizeOrgCode(u.organizationCode) === cleanOrg) return true;
      return !u.organizationCode && !u.organizationId;
    });
  }, [users, selectedOrg, selectedOrgCode]);

  const activeTrainer = useMemo(
    () => trainerOptions.find((t) => t.id === selectedTrainerId) || trainerOptions[0] || null,
    [trainerOptions, selectedTrainerId]
  );

  const parseResult = useMemo<BulkParseResult | null>(() => {
    const active = (['MKMH', 'MMAT', 'ERT'] as PaperType[])
      .map((p) => paperUploads[p].parsed)
      .filter((p): p is BulkParseResult => p !== null);
    if (active.length === 0) return null;
    return {
      schools: active.flatMap((a) => a.schools),
      sessions: active.flatMap((a) => a.sessions),
      students: active.flatMap((a) => a.students),
      errors: active.flatMap((a) => a.errors),
      warnings: active.flatMap((a) => a.warnings),
    };
  }, [paperUploads]);

  const previewSchoolGroups = useMemo(() => {
    if (!parseResult) return [];
    const groups = new Map<
      string,
      {
        schoolName: string;
        standard: string;
        division: string;
        studentNames: Set<string>;
        mkmhPre: number;
        mkmhPost: number;
        mmatPre: number;
        mmatPost: number;
        ertPre: number;
        ertPost: number;
      }
    >();

    parseResult.students.forEach((st) => {
      const key = `${st.schoolName.trim().toLowerCase()}::${st.standard}::${st.division}`;
      const existing = groups.get(key) || {
        schoolName: st.schoolName,
        standard: st.standard,
        division: st.division,
        studentNames: new Set<string>(),
        mkmhPre: 0,
        mkmhPost: 0,
        mmatPre: 0,
        mmatPost: 0,
        ertPre: 0,
        ertPost: 0,
      };
      existing.studentNames.add(`${st.bundleSequenceNo}::${st.fullName.toLowerCase()}`);
      st.assessments.forEach((a) => {
        if (a.paperType === 'MKMH') {
          if (a.pre) existing.mkmhPre += 1;
          if (a.post) existing.mkmhPost += 1;
        } else if (a.paperType === 'MMAT') {
          if (a.pre) existing.mmatPre += 1;
          if (a.post) existing.mmatPost += 1;
        } else if (a.paperType === 'ERT') {
          if (a.pre) existing.ertPre += 1;
          if (a.post) existing.ertPost += 1;
        }
      });
      groups.set(key, existing);
    });

    return Array.from(groups.values());
  }, [parseResult]);

  if (!isOpen) return null;

  const handleResetAndClose = () => {
    if (isImporting) return;
    setSubmitError(null);
    setImportSummary(null);
    setPaperUploads({
      MKMH: { fileNames: [], parsed: null },
      MMAT: { fileNames: [], parsed: null },
      ERT: { fileNames: [], parsed: null },
    });
    onClose();
  };

  const handleDownloadTemplate = () => {
    const trainerLabel =
      trainerMode === 'NEW' ? newTrainerName.trim() : activeTrainer?.fullName || '';
    const paperCounts = {
      MKMH: questions.filter((q) => q.paperType === 'MKMH').length || 35,
      MMAT: questions.filter((q) => q.paperType === 'MMAT').length || 35,
      ERT: questions.filter((q) => q.paperType === 'ERT').length || 25,
    };
    downloadBulkUploadTemplate(
      selectedOrg?.code || selectedOrgCode,
      selectedFY,
      trainerLabel,
      false,
      paperCounts
    );
  };

  const handlePaperFilesSelected = async (
    paperType: PaperType,
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    setSubmitError(null);
    setImportSummary(null);
    const files = Array.from(fileList);
    try {
      const newlyParsed: {
        fileNames: string[];
        schools: BulkParseResult['schools'];
        sessions: BulkParseResult['sessions'];
        students: BulkParseResult['students'];
        errors: string[];
        warnings: string[];
      } = {
        fileNames: [],
        schools: [],
        sessions: [],
        students: [],
        errors: [],
        warnings: [],
      };
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const parsed = parseBulkUploadWorkbook(buffer, paperType);
        newlyParsed.fileNames.push(file.name);
        newlyParsed.schools.push(...parsed.schools);
        newlyParsed.sessions.push(...parsed.sessions);
        newlyParsed.students.push(...parsed.students);
        newlyParsed.errors.push(...parsed.errors.map((e) => `[${paperType} • ${file.name}] ${e}`));
        newlyParsed.warnings.push(...parsed.warnings.map((w) => `[${paperType} • ${file.name}] ${w}`));
      }
      setPaperUploads((prev) => {
        const existing = prev[paperType];
        const prevParsed = existing.parsed;
        return {
          ...prev,
          [paperType]: {
            fileNames: [...existing.fileNames, ...newlyParsed.fileNames],
            parsed: {
              schools: [...(prevParsed?.schools || []), ...newlyParsed.schools],
              sessions: [...(prevParsed?.sessions || []), ...newlyParsed.sessions],
              students: [...(prevParsed?.students || []), ...newlyParsed.students],
              errors: [...(prevParsed?.errors || []), ...newlyParsed.errors],
              warnings: [...(prevParsed?.warnings || []), ...newlyParsed.warnings],
            },
          },
        };
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to read spreadsheet file.';
      setSubmitError(msg);
    }
  };

  const handleRunImport = async () => {
    if (isImporting || !parseResult) return;
    setSubmitError(null);

    if (parseResult.errors.length > 0) {
      setSubmitError(
        language === 'mr'
          ? 'कृपया आधी शीटमधील त्रुटी दुरुस्त करा.'
          : 'Please fix the validation errors in the uploaded sheet before importing.'
      );
      return;
    }

    if (
      parseResult.schools.length === 0 &&
      parseResult.sessions.length === 0 &&
      parseResult.students.length === 0
    ) {
      setSubmitError(
        language === 'mr'
          ? 'शीटमध्ये अपलोड करण्यासाठी कोणताही डेटा आढळला नाही.'
          : 'No rows found to import in the uploaded sheet.'
      );
      return;
    }

    if (!apiService.isConnected()) {
      setSubmitError('Supabase backend is not connected.');
      return;
    }

    setIsImporting(true);
    setProgressText(
      language === 'mr' ? 'प्रशिक्षक खाते तपासत आहे...' : 'Verifying Field Trainer account...'
    );

    try {
      let resolvedTrainerId = '';
      let resolvedTrainerName = '';

      if (trainerMode === 'EXISTING') {
        if (!activeTrainer) {
          setSubmitError(
            language === 'mr'
              ? 'कृपया अस्तित्वातील प्रशिक्षक निवडा किंवा नवीन प्रशिक्षक तयार करा.'
              : 'Please select an existing Field Trainer or switch to Create New FT.'
          );
          setIsImporting(false);
          return;
        }
        resolvedTrainerId = activeTrainer.authUserId || activeTrainer.id;
        resolvedTrainerName = activeTrainer.fullName;
      } else {
        const cleanName = newTrainerName.trim();
        const cleanEmail = newTrainerEmail.trim().toLowerCase();
        const cleanPass = newTrainerPassword.trim();
        if (!cleanName || !cleanEmail || cleanPass.length < 6) {
          setSubmitError(
            language === 'mr'
              ? 'नवीन प्रशिक्षकाचे नाव, ईमेल आणि किमान ६ अक्षरी पासवर्ड भरा.'
              : 'Enter new FT full name, login email, and a password (min 6 characters).'
          );
          setIsImporting(false);
          return;
        }

        const existingUser = users.find((u) => u.email.toLowerCase() === cleanEmail);
        if (existingUser) {
          const conflict = findUserAssignmentConflict(
            existingUser,
            'FIELD_TRAINER',
            selectedOrg?.code || selectedOrgCode,
            language
          );
          if (conflict) {
            setSubmitError(conflict);
            setIsImporting(false);
            return;
          }
          resolvedTrainerId = existingUser.authUserId || existingUser.id;
          resolvedTrainerName = existingUser.fullName;
        } else {
          setProgressText(
            language === 'mr'
              ? 'नवीन Field Trainer खाते तयार करत आहे...'
              : 'Creating new Field Trainer auth account...'
          );
          const created = await apiService.createTrainerUser({
            fullName: cleanName,
            email: cleanEmail,
            password: cleanPass,
            phone: newTrainerPhone.trim() || undefined,
            organizationId: selectedOrg?.id,
            organizationCode: selectedOrg?.code || selectedOrgCode,
            financialYear: selectedFY,
          });
          if (created.error || !created.user) {
            setSubmitError(created.error || 'Failed to create Field Trainer account.');
            setIsImporting(false);
            return;
          }
          resolvedTrainerId = created.user.authUserId || created.user.id;
          resolvedTrainerName = created.user.fullName;
        }
      }

      const summary = await executeBulkImport({
        organizationId: selectedOrg?.id,
        organizationCode: selectedOrg?.code || selectedOrgCode,
        financialYear: selectedFY,
        defaultTrainerId: resolvedTrainerId,
        defaultTrainerName: resolvedTrainerName,
        allTrainers: trainerOptions,
        questions,
        existingSchools: schools,
        existingStudents: students,
        parsed: parseResult,
        onProgress: (msg) => setProgressText(msg),
      });

      setProgressText(
        language === 'mr' ? 'डॅशबोर्ड डेटा रिफ्रेश करत आहे...' : 'Syncing live dashboard...'
      );
      await refreshData();
      setFinancialYear(selectedFY);
      setSelectedOrgFilter(selectedOrg?.code || selectedOrgCode);
      setImportSummary(summary);
      onSuccessNotify?.(
        language === 'mr'
          ? `बल्क अपलोड पूर्ण: ${summary.schoolsCreated} शाळा, ${summary.studentsCreated} विद्यार्थी, ${summary.assessmentsSaved} चाचण्या!`
          : `Bulk import complete: ${summary.schoolsCreated} schools, ${summary.studentsCreated} students, ${summary.assessmentsSaved} tests!`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Bulk import failed.';
      setSubmitError(msg);
    } finally {
      setIsImporting(false);
      setProgressText('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh] animate-fadeIn">
        {/* Header */}
        <div className="bg-[#233d76] px-6 py-4 text-white flex items-center justify-between border-b-2 border-[#dfaf27]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-[#dfaf27] text-[#233d76] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base sm:text-lg leading-tight">
                {language === 'mr'
                  ? 'बल्क डेटा अपलोड (शाळा, सत्रे व पूर्व/उत्तर चाचण्या)'
                  : 'Bulk Data Upload (Schools, Sessions & Pre/Post Tests)'}
              </h2>
              <p className="text-[11px] text-[#f0da9a]">
                {language === 'mr'
                  ? 'संस्था, आर्थिक वर्ष व प्रशिक्षक निवडून Excel / CSV शीट अपलोड करा.'
                  : 'Select Organization, Financial Year, and Field Trainer, then upload your Excel/CSV sheet.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={handleResetAndClose}
            className="text-slate-200 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {/* Step 1: Org, Financial Year & Field Trainer */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#233d76]">
                {language === 'mr'
                  ? 'पायरी १: संस्था, वर्ष व प्रशिक्षक निवडा'
                  : 'Step 1: Select Organization, Financial Year & Field Trainer'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#233d76]" />
                  <span>{language === 'mr' ? 'अंमलबजावणी संस्था *' : 'Organization *'}</span>
                </label>
                <select
                  value={selectedOrg?.code || selectedOrgCode}
                  onChange={(e) => {
                    setSelectedOrgCode(e.target.value);
                    setSelectedTrainerId('');
                  }}
                  disabled={isImporting}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[#233d76] outline-none"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.code}>
                      {org.nameMr} ({org.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#233d76]" />
                  <span>{language === 'mr' ? 'आर्थिक वर्ष (FY) *' : 'Financial Year *'}</span>
                </label>
                <select
                  value={selectedFY}
                  onChange={(e) => setSelectedFY(e.target.value)}
                  disabled={isImporting}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[#233d76] outline-none"
                >
                  {availableFinancialYears.map((fy) => (
                    <option key={fy} value={fy}>
                      FY {fy}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Trainer Mode Switch */}
            <div className="pt-1">
              <div className="flex flex-wrap gap-2 mb-3">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setTrainerMode('EXISTING')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border transition-colors cursor-pointer ${
                    trainerMode === 'EXISTING'
                      ? 'bg-[#233d76] text-white border-[#233d76]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>
                    {language === 'mr' ? 'विद्यमान प्रशिक्षक निवडा' : 'Assign Existing FT'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setTrainerMode('NEW')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border transition-colors cursor-pointer ${
                    trainerMode === 'NEW'
                      ? 'bg-[#233d76] text-white border-[#233d76]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{language === 'mr' ? 'नवीन प्रशिक्षक तयार करा' : 'Create New FT'}</span>
                </button>
              </div>

              {trainerMode === 'EXISTING' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {language === 'mr' ? 'क्षेत्र प्रशिक्षक (Field Trainer) *' : 'Field Trainer *'}
                  </label>
                  <select
                    value={activeTrainer?.id || ''}
                    onChange={(e) => setSelectedTrainerId(e.target.value)}
                    disabled={isImporting}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[#233d76] outline-none"
                  >
                    {trainerOptions.length === 0 ? (
                      <option value="">
                        {language === 'mr'
                          ? 'या संस्थेसाठी प्रशिक्षक उपलब्ध नाहीत — "Create New FT" निवडा'
                          : 'No trainers in this org — switch to "Create New FT"'}
                      </option>
                    ) : (
                      trainerOptions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName} ({t.email})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'पूर्ण नाव *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      value={newTrainerName}
                      onChange={(e) => setNewTrainerName(e.target.value)}
                      placeholder="e.g. Sneha Kulkarni"
                      disabled={isImporting}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium outline-none focus:ring-2 focus:ring-[#233d76]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'लॉगिन ईमेल *' : 'Login Email *'}
                    </label>
                    <input
                      type="email"
                      value={newTrainerEmail}
                      onChange={(e) => setNewTrainerEmail(e.target.value)}
                      placeholder="trainer@org.in"
                      disabled={isImporting}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium outline-none focus:ring-2 focus:ring-[#233d76]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'मोबाईल नंबर' : 'Phone Number'}
                    </label>
                    <input
                      type="tel"
                      value={newTrainerPhone}
                      onChange={(e) => setNewTrainerPhone(e.target.value)}
                      placeholder="+91 98000 00000"
                      disabled={isImporting}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium outline-none focus:ring-2 focus:ring-[#233d76]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {language === 'mr' ? 'पासवर्ड (किमान ६ अक्षरे) *' : 'Password (Min 6 chars) *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={newTrainerPassword}
                        onChange={(e) => setNewTrainerPassword(e.target.value)}
                        placeholder="••••••"
                        disabled={isImporting}
                        className="w-full px-3 py-2 pr-8 rounded-lg border border-slate-300 text-xs font-medium outline-none focus:ring-2 focus:ring-[#233d76]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step 2: 3 Paper Upload Slots (Pre & Post Sheets) */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#233d76]">
                {language === 'mr'
                  ? 'पायरी २: प्रत्येक पेपरच्या Pre व Post शीट्स अपलोड करा'
                  : 'Step 2: Upload Pre & Post Sheets for Each Paper'}
              </span>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={isImporting}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-[#233d76] text-[11px] font-bold shadow-2xs cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#dfaf27]" />
                <span>
                  {language === 'mr' ? 'टेम्पलेट डाउनलोड (.xlsx)' : 'Sample Template (.xlsx)'}
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {language === 'mr'
                ? 'प्रत्येक पेपरमध्ये तुम्ही एकाच वेळी सर्व शाळा व वर्गांच्या Pre आणि Post फाईल्स (उदा. ६ Pre + ६ Post) एकत्र निवडू शकता.'
                : 'Inside each paper slot, select all Pre and Post .xlsx sheets for this trainer’s schools & classes at once (e.g. 6 Pre + 6 Post files).'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    paper: 'MKMH' as PaperType,
                    title: '1. MKMH',
                    subtitle: language === 'mr' ? 'किशोरावस्था चाचणी (Pre/Post)' : 'Adolescence (Pre & Post)',
                    ref: mkmhInputRef,
                  },
                  {
                    paper: 'MMAT' as PaperType,
                    title: '2. MMAT',
                    subtitle: language === 'mr' ? 'माझी मते चाचणी (Pre/Post)' : 'Attitude (Pre & Post)',
                    ref: mmatInputRef,
                  },
                  {
                    paper: 'ERT' as PaperType,
                    title: '3. MMET',
                    subtitle: language === 'mr' ? 'स्व-भावना नियमन (Pre/Post)' : 'Emotion Reg. (Pre & Post)',
                    ref: ertInputRef,
                  },
                ]
              ).map((slot) => {
                const state = paperUploads[slot.paper];
                const fileCount = state.fileNames.length;
                const rowCount = state.parsed?.students.length || 0;
                return (
                  <div key={slot.paper}>
                    <input
                      ref={slot.ref}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void handlePaperFilesSelected(slot.paper, e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => slot.ref.current?.click()}
                      className={`w-full h-full border-2 border-dashed rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                        fileCount > 0
                          ? 'border-emerald-400 bg-emerald-50/50'
                          : 'border-[#233d76]/30 hover:border-[#233d76] bg-white'
                      }`}
                    >
                      <Upload
                        className={`w-5 h-5 ${
                          fileCount > 0 ? 'text-emerald-600' : 'text-[#233d76]'
                        }`}
                      />
                      <div className="text-xs font-extrabold text-slate-900">{slot.title}</div>
                      <div className="text-[11px] text-slate-500">{slot.subtitle}</div>
                      {fileCount > 0 ? (
                        <div className="flex flex-col items-center gap-1 mt-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                              {fileCount} {fileCount === 1 ? 'file' : 'files'} • {rowCount} rows
                            </span>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPaperUploads((prev) => ({
                                  ...prev,
                                  [slot.paper]: { fileNames: [], parsed: null },
                                }));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  setPaperUploads((prev) => ({
                                    ...prev,
                                    [slot.paper]: { fileNames: [], parsed: null },
                                  }));
                                }
                              }}
                              className="p-0.5 rounded-full bg-rose-100 text-rose-700 hover:bg-rose-200 cursor-pointer"
                              title="Clear selected files"
                            >
                              <X className="w-3 h-3" />
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-[#233d76]">
                            {language === 'mr' ? '+ आणखी फाईल्स जोडा' : '+ Add more files'}
                          </span>
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-[#233d76] mt-1">
                          {language === 'mr' ? '+ फाईल्स निवडा' : '+ Select .xlsx files'}
                        </div>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Step 3: Rich Preview Before Submit */}
            {parseResult && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#233d76]">
                    {language === 'mr'
                      ? 'पायरी ३: सबमिट करण्यापूर्वी पूर्वावलोकन (Preview)'
                      : 'Step 3: Preview Before Submit'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {previewSchoolGroups.length} {previewSchoolGroups.length === 1 ? 'class' : 'classes'} •{' '}
                    {parseResult.students.length} rows
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 bg-white border border-slate-200 rounded-xl p-3 text-center">
                  <div>
                    <div className="text-lg font-black text-[#233d76]">
                      {new Set(parseResult.students.map((s) => s.schoolName.trim().toLowerCase())).size ||
                        parseResult.schools.length}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'शाळा' : 'Schools'}
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-black text-[#233d76]">
                      {previewSchoolGroups.length}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'इयत्ता व तुकड्या' : 'Classes / Divs'}
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-black text-[#233d76]">
                      {parseResult.students.length}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'एकूण नोंदी' : 'Test Rows'}
                    </div>
                  </div>
                </div>

                {/* Schools & Classes Breakdown Table */}
                {previewSchoolGroups.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-100 text-[11px] font-extrabold text-slate-700 uppercase tracking-wider">
                      {language === 'mr'
                        ? 'शाळा आणि वर्गनिहाय गोषवारा'
                        : 'Schools & Class Breakdown'}
                    </div>
                    <div className="overflow-x-auto max-h-44 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-bold">School</th>
                            <th className="px-2 py-1.5 font-bold">Std-Div</th>
                            <th className="px-2 py-1.5 font-bold text-center">Students</th>
                            <th className="px-2 py-1.5 font-bold text-center">MKMH (Pre/Post)</th>
                            <th className="px-2 py-1.5 font-bold text-center">MMAT (Pre/Post)</th>
                            <th className="px-2 py-1.5 font-bold text-center">MMET (Pre/Post)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewSchoolGroups.map((g, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5 font-semibold text-slate-800 max-w-[180px] truncate">
                                {g.schoolName}
                              </td>
                              <td className="px-2 py-1.5 font-bold text-[#233d76]">
                                {g.standard}-{g.division}
                              </td>
                              <td className="px-2 py-1.5 text-center font-bold">
                                {g.studentNames.size}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-600">
                                {g.mkmhPre} / {g.mkmhPost}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-600">
                                {g.mmatPre} / {g.mmatPost}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-600">
                                {g.ertPre} / {g.ertPost}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Sample Student Rows */}
                {parseResult.students.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-100 text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex justify-between">
                      <span>
                        {language === 'mr'
                          ? 'नमुना विद्यार्थी नोंदी (पहिले ८)'
                          : 'Sample Student Rows (First 8)'}
                      </span>
                      <span className="text-slate-500 font-semibold normal-case">
                        Showing {Math.min(8, parseResult.students.length)} of {parseResult.students.length}
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-44 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-2.5 py-1.5 font-bold">#</th>
                            <th className="px-2.5 py-1.5 font-bold">Student</th>
                            <th className="px-2 py-1.5 font-bold">School</th>
                            <th className="px-2 py-1.5 font-bold">Class</th>
                            <th className="px-2 py-1.5 font-bold">Gender</th>
                            <th className="px-2.5 py-1.5 font-bold">Tests</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parseResult.students.slice(0, 8).map((st, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="px-2.5 py-1.5 text-slate-500">{st.bundleSequenceNo}</td>
                              <td className="px-2.5 py-1.5 font-semibold text-slate-800 max-w-[160px] truncate">
                                {st.fullName}
                              </td>
                              <td className="px-2 py-1.5 text-slate-600 max-w-[140px] truncate">
                                {st.schoolName}
                              </td>
                              <td className="px-2 py-1.5 font-bold text-[#233d76]">
                                {st.standard}-{st.division}
                              </td>
                              <td className="px-2 py-1.5 text-slate-600">{st.gender}</td>
                              <td className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700">
                                {st.assessments
                                  .map(
                                    (a) =>
                                      `${a.paperType}(${a.pre ? 'Pre' : ''}${a.pre && a.post ? '+' : ''}${a.post ? 'Post' : ''})`
                                  )
                                  .join(', ') || 'Roster only'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {parseResult.errors.length > 0 && (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-1 max-h-36 overflow-y-auto">
                    <div className="text-xs font-extrabold text-rose-800 flex items-center space-x-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {language === 'mr'
                          ? `${parseResult.errors.length} त्रुटी आढळल्या:`
                          : `${parseResult.errors.length} Validation Error(s):`}
                      </span>
                    </div>
                    <ul className="list-disc list-inside text-xs text-rose-700 space-y-0.5">
                      {parseResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {parseResult.warnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1 max-h-28 overflow-y-auto">
                    <div className="text-xs font-bold text-amber-800">
                      {language === 'mr' ? 'सूचना:' : 'Warnings:'}
                    </div>
                    <ul className="list-disc list-inside text-xs text-amber-700 space-y-0.5">
                      {parseResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {submitError && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 text-xs font-bold">
              {submitError}
            </div>
          )}

          {importSummary && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center space-x-2 text-emerald-800 font-extrabold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  {language === 'mr'
                    ? `यशस्वीरीत्या अपलोड पूर्ण (${importSummary.trainerName})`
                    : `Import Complete for ${importSummary.trainerName}`}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-emerald-900 pt-1">
                <div className="bg-white/80 rounded-lg p-2 border border-emerald-100">
                  <div className="font-black text-base">
                    {importSummary.schoolsCreated} / {importSummary.schoolsMatched}
                  </div>
                  <div className="text-[11px] text-slate-600">Schools New / Matched</div>
                </div>
                <div className="bg-white/80 rounded-lg p-2 border border-emerald-100">
                  <div className="font-black text-base">{importSummary.sessionsSaved}</div>
                  <div className="text-[11px] text-slate-600">Sessions Saved</div>
                </div>
                <div className="bg-white/80 rounded-lg p-2 border border-emerald-100">
                  <div className="font-black text-base">
                    {importSummary.studentsCreated} / {importSummary.studentsMatched}
                  </div>
                  <div className="text-[11px] text-slate-600">Students New / Matched</div>
                </div>
                <div className="bg-white/80 rounded-lg p-2 border border-emerald-100">
                  <div className="font-black text-base">{importSummary.assessmentsSaved}</div>
                  <div className="text-[11px] text-slate-600">Pre/Post Tests Saved</div>
                </div>
              </div>
              {importSummary.failedRows.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-xs text-rose-700 max-h-28 overflow-y-auto">
                  {importSummary.failedRows.map((msg, idx) => (
                    <div key={idx}>{msg}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600 flex items-center space-x-2">
            {isImporting && (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#233d76]" />
                <span>{progressText || 'Importing...'}</span>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isImporting}
              onClick={handleResetAndClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 cursor-pointer disabled:opacity-50"
            >
              {importSummary
                ? language === 'mr'
                  ? 'डॅशबोर्डवर पहा'
                  : 'Done — View in Dashboard'
                : language === 'mr'
                ? 'रद्द करा'
                : 'Cancel'}
            </button>
            {!importSummary && (
              <button
                type="button"
                disabled={
                  isImporting || !parseResult || parseResult.errors.length > 0
                }
                onClick={() => void handleRunImport()}
                className="px-5 py-2.5 rounded-xl bg-[#233d76] hover:bg-[#1a2f5c] text-white font-extrabold text-xs shadow-sm flex items-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 text-[#dfaf27]" />
                <span>
                  {isImporting
                    ? language === 'mr'
                      ? 'अपलोड होत आहे...'
                      : 'Importing...'
                    : language === 'mr'
                    ? 'सबमिट करा व डॅशबोर्डवर दाखवा'
                    : 'Submit & Show in Dashboard'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
