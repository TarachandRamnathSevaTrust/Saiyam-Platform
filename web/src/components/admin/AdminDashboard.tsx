import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { OrganizationManagementModal } from './OrganizationManagementModal';
import { formatOrgName, formatGender, formatAssessmentStatus, matchesFinancialYear } from '../../lib/formatters';
import { normalizeOrgCode, isSafeMediaUrl } from '../../lib/security';
import { FloatingPhotoBackdrop } from '../common/FloatingPhotoBackdrop';
import {
  Users,
  Building2,
  BookOpen,
  TrendingUp,
  Filter,
  Calendar,
  Image as ImageIcon,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ShieldCheck,
  Clock,
  Layers,
  Info,
  Settings,
  Search,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ALL_25_SESSIONS, SessionLog } from '@saiyam/shared';

export const AdminDashboard: React.FC = () => {
  const {
    schools,
    students,
    users,
    assessmentPairs,
    language,
    sessionLogs,
    organizations,
    selectedOrgFilter,
    setSelectedOrgFilter,
    financialYear,
    curriculumSessions,
  } = useApp();

  const [selectedTrainerFilter, setSelectedTrainerFilter] = useState<string>('ALL');
  const [selectedSchoolFilter, setSelectedSchoolFilter] = useState<string>('ALL');
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);

  // Quick search query for student table (student name or S-bundle #)
  const [tableSearchQuery, setTableSearchQuery] = useState<string>('');
  const deferredSearchQuery = useDeferredValue(tableSearchQuery);

  // Show 2 students initially, expanding in batches of 5 on "Show More"
  const [visibleStudentsCount, setVisibleStudentsCount] = useState<number>(2);
  // Show 5 schools initially, expanding in batches of 5 on "Show More"
  const [visibleSchoolsCount, setVisibleSchoolsCount] = useState<number>(5);
  // Curriculum Phase filter state ('ALL', 1, 2, 3)
  const [curriculumPhaseFilter, setCurriculumPhaseFilter] = useState<'ALL' | 1 | 2 | 3>('ALL');
  const [selectedSessionClassFilter, setSelectedSessionClassFilter] = useState<string>('ALL');
  const [inspectedSessionLog, setInspectedSessionLog] = useState<SessionLog | null>(null);

  // Lazy-load session photos only when the admin opens a specific session log modal
  useEffect(() => {
    if (!inspectedSessionLog) return;
    const hasMissingUrls = (inspectedSessionLog.media || []).some((m) => !m.fileUrl);
    if (!hasMissingUrls && (inspectedSessionLog.media || []).length > 0) return;

    let cancelled = false;
    void apiService.getSessionMediaByLogId(inspectedSessionLog.id).then((loadedMedia) => {
      if (cancelled || loadedMedia.length === 0) return;
      setInspectedSessionLog((prev) =>
        prev && prev.id === inspectedSessionLog.id ? { ...prev, media: loadedMedia } : prev
      );
    });
    return () => {
      cancelled = true;
    };
  }, [inspectedSessionLog]);

  const cleanSelectedOrg = normalizeOrgCode(selectedOrgFilter);

  // Schools filtered by Financial Year and selected Implementing Organization
  const orgSchools = useMemo(
    () =>
      schools.filter((s) => {
        if (!matchesFinancialYear(s.financialYear, financialYear)) return false;
        if (selectedOrgFilter === 'ALL') return true;
        return normalizeOrgCode(s.organizationCode || 'TRST_DIRECT') === cleanSelectedOrg;
      }),
    [schools, financialYear, selectedOrgFilter, cleanSelectedOrg]
  );

  // Field Trainers belonging to the selected Implementing Organization & active Financial Year
  const orgTrainers = useMemo(
    () =>
      users.filter((u) => {
        if (u.role !== 'FIELD_TRAINER') return false;
        if (
          selectedOrgFilter !== 'ALL' &&
          normalizeOrgCode(u.organizationCode || 'TRST_DIRECT') !== cleanSelectedOrg
        ) {
          return false;
        }
        if (financialYear === 'ALL') return true;
        return orgSchools.some(
          (s) =>
            s.assignedTrainerId === u.id ||
            (u.authUserId && s.assignedTrainerId === u.authUserId) ||
            (s.assignedTrainerName || '').trim().toLowerCase() === u.fullName.trim().toLowerCase()
        );
      }),
    [users, selectedOrgFilter, cleanSelectedOrg, financialYear, orgSchools]
  );

  const orgSchoolIds = useMemo(() => new Set(orgSchools.map((s) => s.id)), [orgSchools]);

  // Top 4 KPI Scorecard values controlled by Implementing Organization + Financial Year
  const kpiSchoolsCount = orgSchools.length;
  const kpiTrainersCount = orgTrainers.length;
  const kpiClassesCount = useMemo(() => {
    const classSet = new Set<string>();
    students.forEach((st) => {
      if (matchesFinancialYear(st.financialYear, financialYear) && orgSchoolIds.has(st.schoolId)) {
        classSet.add(`${st.schoolId}::${st.standard.trim()}::${st.division.trim().toUpperCase()}`);
      }
    });
    return classSet.size;
  }, [students, financialYear, orgSchoolIds]);
  const kpiStudentsCount = useMemo(
    () =>
      students.filter(
        (st) => matchesFinancialYear(st.financialYear, financialYear) && orgSchoolIds.has(st.schoolId)
      ).length,
    [students, financialYear, orgSchoolIds]
  );

  // Further narrow schools by selected Field Trainer in the Scope Filter bar
  const selectedTrainerObj = useMemo(
    () => orgTrainers.find((t) => t.id === selectedTrainerFilter),
    [orgTrainers, selectedTrainerFilter]
  );

  const trainerScopedSchools = useMemo(() => {
    if (selectedTrainerFilter === 'ALL') return orgSchools;
    return orgSchools.filter((s) => {
      if (s.assignedTrainerId === selectedTrainerFilter) return true;
      if (selectedTrainerObj?.authUserId && s.assignedTrainerId === selectedTrainerObj.authUserId) {
        return true;
      }
      if (
        selectedTrainerObj?.fullName &&
        (s.assignedTrainerName || '').trim().toLowerCase() ===
          selectedTrainerObj.fullName.trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    });
  }, [orgSchools, selectedTrainerFilter, selectedTrainerObj]);

  const trainerScopedSchoolIds = useMemo(
    () => new Set(trainerScopedSchools.map((s) => s.id)),
    [trainerScopedSchools]
  );

  const studentById = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  // Filter student pairs by financial year, organization, FT, school, and deferred search query
  const filteredPairs = useMemo(() => {
    const q = deferredSearchQuery.toLowerCase().trim();
    return assessmentPairs.filter((p) => {
      if (!matchesFinancialYear(p.financialYear, financialYear)) return false;
      const student = studentById.get(p.studentId);
      if (!student) return false;
      if (selectedSchoolFilter !== 'ALL') {
        if (student.schoolId !== selectedSchoolFilter) return false;
      } else if (selectedTrainerFilter !== 'ALL') {
        if (!trainerScopedSchoolIds.has(student.schoolId)) return false;
      } else if (!orgSchoolIds.has(student.schoolId)) {
        return false;
      }
      if (q) {
        const matchName = p.studentName.toLowerCase().includes(q);
        const matchBundle =
          `s-${p.bundleSequenceNo}`.toLowerCase().includes(q) ||
          `${p.bundleSequenceNo}` === q;
        if (!matchName && !matchBundle) return false;
      }
      return true;
    });
  }, [
    assessmentPairs,
    financialYear,
    studentById,
    selectedSchoolFilter,
    selectedTrainerFilter,
    trainerScopedSchoolIds,
    orgSchoolIds,
    deferredSearchQuery,
  ]);

  // Group / paginate filteredPairs to display visibleStudentsCount distinct students (O(N) via Set)
  const { displayedPairs, totalUniqueStudents, visibleUniqueCount, isTruncated } = useMemo(() => {
    const seenIds = new Set<string>();
    const distinctIds: string[] = [];
    for (const p of filteredPairs) {
      if (!seenIds.has(p.studentId)) {
        seenIds.add(p.studentId);
        distinctIds.push(p.studentId);
      }
    }
    const totalCount = distinctIds.length;

    if (visibleStudentsCount >= totalCount) {
      return {
        displayedPairs: filteredPairs,
        totalUniqueStudents: totalCount,
        visibleUniqueCount: totalCount,
        isTruncated: false,
      };
    }

    const allowedIds = new Set(distinctIds.slice(0, visibleStudentsCount));
    const sliced = filteredPairs.filter((p) => allowedIds.has(p.studentId));

    return {
      displayedPairs: sliced,
      totalUniqueStudents: totalCount,
      visibleUniqueCount: allowedIds.size,
      isTruncated: true,
    };
  }, [filteredPairs, visibleStudentsCount]);

  // Master Curriculum sessions (fallback to ALL_25_SESSIONS)
  const masterSessions = useMemo(() => {
    return curriculumSessions && curriculumSessions.length > 0
      ? curriculumSessions
      : ALL_25_SESSIONS;
  }, [curriculumSessions]);

  // Filter master sessions by selected Phase
  const phaseFilteredSessions = useMemo(() => {
    if (curriculumPhaseFilter === 'ALL') return masterSessions;
    return masterSessions.filter((s) => s.phaseNumber === curriculumPhaseFilter);
  }, [masterSessions, curriculumPhaseFilter]);

  // All session logs matching the active FY / Org / FT / School scope
  const scopedSessionLogs = useMemo(() => {
    return sessionLogs.filter((l) => {
      if (!matchesFinancialYear(l.financialYear, financialYear)) return false;
      if (selectedSchoolFilter !== 'ALL') return l.schoolId === selectedSchoolFilter;
      if (selectedTrainerFilter !== 'ALL') return trainerScopedSchoolIds.has(l.schoolId);
      return orgSchoolIds.has(l.schoolId);
    });
  }, [
    sessionLogs,
    financialYear,
    selectedSchoolFilter,
    selectedTrainerFilter,
    trainerScopedSchoolIds,
    orgSchoolIds,
  ]);

  const availableSessionClasses = useMemo(() => {
    return Array.from(
      new Set(
        scopedSessionLogs.map(
          (l) => `${(l.standard || '8').trim()}-${(l.division || 'A').trim().toUpperCase()}`
        )
      )
    ).sort();
  }, [scopedSessionLogs]);

  const classScopedSessionLogs = useMemo(() => {
    if (selectedSessionClassFilter === 'ALL') return scopedSessionLogs;
    return scopedSessionLogs.filter(
      (l) =>
        `${(l.standard || '8').trim()}-${(l.division || 'A').trim().toUpperCase()}` ===
        selectedSessionClassFilter
    );
  }, [scopedSessionLogs, selectedSessionClassFilter]);

  // Set of session numbers conducted for the active filter scope (Org + FT + School + FY + Class)
  const conductedSessionNumbers = useMemo(() => {
    return new Set(classScopedSessionLogs.map((l) => l.sessionNumber));
  }, [classScopedSessionLogs]);

  const conductedCount = conductedSessionNumbers.size;

  const activeOrg = organizations.find(
    (o) => normalizeOrgCode(o.code) === cleanSelectedOrg
  );

  const activeScopeBadgeText =
    selectedSchoolFilter !== 'ALL'
      ? schools.find((s) => s.id === selectedSchoolFilter)?.name || ''
      : selectedTrainerFilter !== 'ALL'
      ? `FT: ${selectedTrainerObj?.fullName || ''}`
      : activeOrg
      ? formatOrgName(activeOrg, language)
      : language === 'mr'
      ? 'सर्व शाळा (एकत्रित)'
      : 'All Schools';

  const calcPaperMetrics = (pType: 'MKMH' | 'MMAT' | 'ERT') => {
    const pairs = assessmentPairs.filter((p) => {
      if (!matchesFinancialYear(p.financialYear, financialYear)) return false;
      if (p.paperType !== pType || !p.preTest || !p.postTest) return false;
      const student = students.find((s) => s.id === p.studentId);
      if (!student) return false;
      if (selectedSchoolFilter !== 'ALL') return student.schoolId === selectedSchoolFilter;
      if (selectedTrainerFilter !== 'ALL') return trainerScopedSchoolIds.has(student.schoolId);
      return orgSchoolIds.has(student.schoolId);
    });

    if (pairs.length === 0) {
      return { pre: 0, post: 0, delta: 0, count: 0, improvedCount: 0, improvedPct: 0 };
    }
    const preSum = pairs.reduce((acc, p) => acc + (p.preTest?.scorePercentage || 0), 0);
    const postSum = pairs.reduce((acc, p) => acc + (p.postTest?.scorePercentage || 0), 0);
    const improvedCount = pairs.filter(
      (p) => (p.postTest?.scorePercentage || 0) > (p.preTest?.scorePercentage || 0)
    ).length;
    const preAvg = Number((preSum / pairs.length).toFixed(1));
    const postAvg = Number((postSum / pairs.length).toFixed(1));
    return {
      pre: preAvg,
      post: postAvg,
      delta: Number((postAvg - preAvg).toFixed(1)),
      count: pairs.length,
      improvedCount,
      improvedPct: Math.round((improvedCount / pairs.length) * 100),
    };
  };

  const mkmhMetrics = calcPaperMetrics('MKMH');
  const mmatMetrics = calcPaperMetrics('MMAT');
  const ertMetrics = calcPaperMetrics('ERT');

  const overallImpactSummary = useMemo(() => {
    const paperList = [mkmhMetrics, mmatMetrics, ertMetrics];
    const totalPaired = paperList.reduce((sum, m) => sum + m.count, 0);
    const totalImproved = paperList.reduce((sum, m) => sum + m.improvedCount, 0);
    const weightedPre =
      totalPaired > 0
        ? Number(
            (paperList.reduce((sum, m) => sum + m.pre * m.count, 0) / totalPaired).toFixed(1)
          )
        : 0;
    const weightedPost =
      totalPaired > 0
        ? Number(
            (paperList.reduce((sum, m) => sum + m.post * m.count, 0) / totalPaired).toFixed(1)
          )
        : 0;
    const avgDelta = Number((weightedPost - weightedPre).toFixed(1));
    const improvedRate = totalPaired > 0 ? Math.round((totalImproved / totalPaired) * 100) : 0;

    const scopedSchoolsList =
      selectedSchoolFilter !== 'ALL'
        ? trainerScopedSchools.filter((s) => s.id === selectedSchoolFilter)
        : trainerScopedSchools;
    const scopedStudentsCount = students.filter(
      (st) =>
        matchesFinancialYear(st.financialYear, financialYear) &&
        scopedSchoolsList.some((s) => s.id === st.schoolId)
    ).length;

    return {
      totalPaired,
      totalImproved,
      improvedRate,
      weightedPre,
      weightedPost,
      avgDelta,
      scopedSchoolsCount: scopedSchoolsList.length,
      scopedStudentsCount,
    };
  }, [
    mkmhMetrics,
    mmatMetrics,
    ertMetrics,
    selectedSchoolFilter,
    trainerScopedSchools,
    students,
    financialYear,
  ]);

  const schoolImpactRows = useMemo(() => {
    const scopedList =
      selectedSchoolFilter !== 'ALL'
        ? trainerScopedSchools.filter((s) => s.id === selectedSchoolFilter)
        : trainerScopedSchools;

    return scopedList
      .map((sch) => {
        const schStudents = students.filter(
          (st) =>
            st.schoolId === sch.id &&
            matchesFinancialYear(st.financialYear, financialYear)
        );
        const schStudentIds = new Set(schStudents.map((st) => st.id));
        const schPairs = assessmentPairs.filter(
          (p) =>
            schStudentIds.has(p.studentId) &&
            matchesFinancialYear(p.financialYear, financialYear) &&
            p.preTest &&
            p.postTest
        );

        const getPaperDelta = (pt: 'MKMH' | 'MMAT' | 'ERT'): number | null => {
          const list = schPairs.filter((p) => p.paperType === pt);
          if (list.length === 0) return null;
          const avgPre =
            list.reduce((s, p) => s + (p.preTest?.scorePercentage || 0), 0) / list.length;
          const avgPost =
            list.reduce((s, p) => s + (p.postTest?.scorePercentage || 0), 0) / list.length;
          return Number((avgPost - avgPre).toFixed(1));
        };

        const mkmhDelta = getPaperDelta('MKMH');
        const mmatDelta = getPaperDelta('MMAT');
        const mmetDelta = getPaperDelta('ERT');
        const validDeltas = [mkmhDelta, mmatDelta, mmetDelta].filter(
          (d): d is number => d !== null
        );
        const overallDelta =
          validDeltas.length > 0
            ? Number(
                (validDeltas.reduce((a, b) => a + b, 0) / validDeltas.length).toFixed(1)
              )
            : null;

        const trainerObj = users.find(
          (u) => u.id === sch.assignedTrainerId || u.authUserId === sch.assignedTrainerId
        );
        const sessionsDone = sessionLogs.filter(
          (l) => l.schoolId === sch.id && matchesFinancialYear(l.financialYear, financialYear)
        ).length;

        const classesList = Array.from(
          new Set(
            schStudents.map(
              (st) => `${st.standard.trim()}-${st.division.trim().toUpperCase()}`
            )
          )
        )
          .sort()
          .join(', ');

        return {
          school: sch,
          trainerName: trainerObj?.fullName || sch.assignedTrainerName || 'Unassigned',
          classesList: classesList || '—',
          studentCount: schStudents.length,
          sessionsDone,
          mkmhDelta,
          mmatDelta,
          mmetDelta,
          overallDelta,
        };
      })
      .sort((a, b) => (b.overallDelta ?? -999) - (a.overallDelta ?? -999));
  }, [
    selectedSchoolFilter,
    trainerScopedSchools,
    students,
    assessmentPairs,
    financialYear,
    users,
    sessionLogs,
  ]);

  const renderDeltaBadge = (delta: number) => {
    if (delta > 0) {
      return (
        <div className="flex items-center text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full text-xs font-bold">
          <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
          +{delta}%
        </div>
      );
    }
    if (delta < 0) {
      return (
        <div className="flex items-center text-rose-700 bg-rose-100 px-2.5 py-0.5 rounded-full text-xs font-bold">
          <ArrowDownRight className="w-3.5 h-3.5 mr-0.5" />
          {delta}%
        </div>
      );
    }
    return (
      <div className="flex items-center text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full text-xs font-bold">
        <Minus className="w-3.5 h-3.5 mr-0.5" />
        0%
      </div>
    );
  };

  return (
    <div className="w-full max-w-[1650px] mx-auto space-y-6">
      {/* Top Hero Banner with Official TRST Brand Guidelines + 60fps Floating Session Photos */}
      <div className="relative overflow-hidden bg-[#233d76] rounded-2xl p-4 sm:p-7 text-white shadow-md border-b-4 border-[#dfaf27] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 sm:gap-6">
        <FloatingPhotoBackdrop logs={scopedSessionLogs} fallbackLogs={sessionLogs} />

        <div className="relative z-10 space-y-2 w-full lg:w-auto">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="text-[10px] sm:text-xs bg-[#dfaf27] text-[#233d76] uppercase tracking-wider font-extrabold px-2.5 py-1 rounded-md shadow-2xs">
              {language === 'mr' ? 'विश्वस्त डॅशबोर्ड' : 'Trust Executive Portal'}
            </span>
            <span className="text-[10px] sm:text-xs bg-[#1a2d57]/90 text-[#dfaf27] font-bold px-2.5 py-1 rounded-md border border-[#dfaf27]/40 backdrop-blur-xs">
              📅{' '}
              {financialYear === 'ALL'
                ? language === 'mr'
                  ? 'आर्थिक वर्ष: सर्व वर्षे'
                  : 'Financial Year: All Years'
                : language === 'mr'
                ? `आर्थिक वर्ष: FY ${financialYear}`
                : `Financial Year: FY ${financialYear}`}
            </span>
            <span className="text-[10px] sm:text-xs bg-[#1a2d57]/90 text-[#f0da9a] font-semibold px-2 py-1 rounded-md border border-[#3b5998] flex items-center space-x-1 backdrop-blur-xs">
              <ShieldCheck className="w-3 h-3 text-[#dfaf27]" />
              <span>DPDP Act Protected</span>
            </span>
          </div>

          <h1 className="text-lg sm:text-2xl lg:text-3xl font-bold trust-heading tracking-tight leading-snug drop-shadow-xs">
            {language === 'mr' ? 'संयम प्रकल्प - प्रगती व प्रभाव निरीक्षण' : 'SAIYAM Program - Executive Monitoring'}
          </h1>
          <p className="text-[#f0da9a] text-[11px] sm:text-sm font-medium drop-shadow-xs">
            Initiative By : Tarachand Ramnath Seva Trust (TRUST), Pune
          </p>
        </div>
      </div>

      {/* Organization Multi-Tenancy Switcher Bar (Fully Dynamic & TRST Managed) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-[#233d76]" />
            <span className="text-sm font-bold text-slate-700 uppercase tracking-wider">
              {language === 'mr' ? 'अंमलबजावणी संस्था:' : 'Implementing Organization:'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setSelectedOrgFilter('ALL');
                setSelectedTrainerFilter('ALL');
                setSelectedSchoolFilter('ALL');
              }}
              className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-all cursor-pointer ${
                selectedOrgFilter === 'ALL'
                  ? 'bg-[#233d76] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🌐 {language === 'mr' ? 'सर्व संस्था (एकत्रित)' : 'All Organizations (Consolidated)'}
            </button>

            {organizations.map((org) => (
              <button
                key={org.id}
                onClick={() => {
                  setSelectedOrgFilter(org.code);
                  setSelectedTrainerFilter('ALL');
                  setSelectedSchoolFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl text-[13px] font-bold transition-all cursor-pointer flex items-center space-x-1.5 ${
                  selectedOrgFilter === org.code
                    ? 'bg-[#233d76] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{formatOrgName(org, language)}</span>
              </button>
            ))}

            {/* TRST Organization Management Modal Trigger */}
            <button
              onClick={() => setIsOrgModalOpen(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-[13px] font-bold bg-[#f0da9a]/60 hover:bg-[#dfaf27] text-[#233d76] border border-[#dfaf27] transition-all cursor-pointer shadow-2xs ml-auto sm:ml-2"
              title={language === 'mr' ? 'संस्था जोडा किंवा व्यवस्थापन करा' : 'Manage Organizations'}
            >
              <Settings className="w-3.5 h-3.5 text-[#233d76]" />
              <span>{language === 'mr' ? 'संस्था व्यवस्थापन' : 'Manage Orgs'}</span>
            </button>
          </div>
        </div>

        {/* Informative Partner Badge when specific Org is selected */}
        {activeOrg && (
          <div className="bg-[#f0da9a]/30 border border-[#dfaf27]/40 rounded-xl px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-[#233d76] gap-2">
            <div className="flex items-center space-x-2">
              <span className="font-extrabold uppercase tracking-wider bg-[#dfaf27] px-2 py-0.5 rounded text-[10px]">
                {activeOrg.code}
              </span>
              <span className="font-semibold">{formatOrgName(activeOrg, language)}</span>
              {activeOrg.description && (
                <>
                  <span className="hidden sm:inline text-slate-400">•</span>
                  <span className="text-[11px] text-slate-600 hidden sm:inline">{activeOrg.description}</span>
                </>
              )}
            </div>
            {activeOrg.contactPerson && (
              <span className="text-[11px] text-[#233d76] font-bold">
                {language === 'mr' ? 'समन्वयक:' : 'POC:'} {activeOrg.contactPerson}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 4 Primary KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Field Trainers */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs hover:border-[#dfaf27] transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-600 uppercase tracking-wider truncate">
              {language === 'mr' ? 'क्षेत्र प्रशिक्षक' : 'Field Trainers'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#233d76]/10 text-[#233d76] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[#233d76]" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline space-x-2">
            <span className="text-3xl font-black text-[#233d76]">{kpiTrainersCount}</span>
            <span className="text-sm text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-sm">
              {language === 'mr' ? 'सक्रिय' : 'Active'}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1.5 truncate">
            {activeOrg
              ? `${activeOrg.code} • ${language === 'mr' ? 'नियुक्त प्रशिक्षक' : 'Assigned trainers'}`
              : language === 'mr'
              ? 'शाळांमध्ये कार्यरत'
              : 'On-ground field trainers'}
          </p>
        </div>

        {/* Schools Registered */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs hover:border-[#dfaf27] transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-600 uppercase tracking-wider truncate">
              {language === 'mr' ? 'नोंदणीकृत शाळा' : 'Schools Registered'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#dfaf27]/20 text-[#233d76] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-[#233d76]" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline space-x-2">
            <span className="text-3xl font-black text-[#233d76]">{kpiSchoolsCount}</span>
            <span className="text-sm text-slate-600 font-medium">{language === 'mr' ? 'शाळा' : 'schools'}</span>
          </div>
          <p className="text-sm text-slate-500 mt-1.5 truncate">
            {language === 'mr' ? 'प्रशिक्षकांनी नोंदवलेल्या' : 'Registered by field trainers'}
          </p>
        </div>

        {/* Classes Covered */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs hover:border-[#dfaf27] transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-600 uppercase tracking-wider truncate">
              {language === 'mr' ? 'एकूण वर्ग' : 'Classes Covered'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#233d76]/10 text-[#233d76] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-[#233d76]" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline space-x-2">
            <span className="text-3xl font-black text-[#233d76]">{kpiClassesCount}</span>
            <span className="text-sm text-slate-600 font-medium">{language === 'mr' ? 'वर्ग' : 'classes'}</span>
          </div>
          <p className="text-sm text-slate-500 mt-1.5 truncate">
            {language === 'mr' ? 'इयत्ता व तुकड्या' : 'Standards & divisions'}
          </p>
        </div>

        {/* Students Enrolled */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs hover:border-[#dfaf27] transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-600 uppercase tracking-wider truncate">
              {language === 'mr' ? 'नोंदवलेले विद्यार्थी' : 'Students Enrolled'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#dfaf27]/20 text-[#233d76] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-[#233d76]" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline space-x-2">
            <span className="text-3xl font-black text-[#233d76]">{kpiStudentsCount}</span>
            <span className="text-sm text-slate-600 font-medium">{language === 'mr' ? 'विद्यार्थी' : 'students'}</span>
          </div>
          <p className="text-sm text-slate-500 mt-1.5 truncate">
            {language === 'mr' ? 'गठ्ठा क्र. S-1 ते S-N' : 'Paper bundle mapped'}
          </p>
        </div>
      </div>

      {/* Unified FT & School Scope Control Bar (Controls Both Analytics & Curriculum) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-[#233d76] text-[#dfaf27] flex items-center justify-center font-bold shrink-0 shadow-2xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                {language === 'mr'
                  ? 'प्रशिक्षक (FT) व शाळा व्याप्ती निवड (विश्लेषण व सत्रे)'
                  : 'FT & School Scope Filter (Analytics & Sessions)'}
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {language === 'mr' ? 'दोन्ही विभागांसाठी समान' : 'Syncs Both Sections'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedSchoolFilter !== 'ALL'
                ? language === 'mr'
                  ? `सध्या निवडलेली शाळा: ${schools.find((s) => s.id === selectedSchoolFilter)?.name || ''} • चाचण्या व सत्रे अपडेट झाली आहेत.`
                  : `Active School: ${schools.find((s) => s.id === selectedSchoolFilter)?.name || ''} • Test analytics & 25 sessions updated.`
                : selectedTrainerFilter !== 'ALL'
                ? language === 'mr'
                  ? `सध्या निवडलेले FT: ${selectedTrainerObj?.fullName || ''} (${trainerScopedSchools.length} शाळा)`
                  : `Active FT: ${selectedTrainerObj?.fullName || ''} (${trainerScopedSchools.length} schools) • Analytics & sessions updated.`
                : language === 'mr'
                ? `सर्व ${orgSchools.length} शाळांमधील चाचणी निकाल व २५ सत्रांची प्रगती एकत्रित दाखवत आहे.`
                : `Showing aggregated test deltas & 25-session progress across ${orgSchools.length} schools.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          {/* FT Filter Dropdown */}
          <div className="flex items-center space-x-2 text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-300 w-full sm:w-auto shadow-2xs">
            <Users className="w-4 h-4 text-[#233d76] shrink-0" />
            <select
              id="admin-ft-scope-filter"
              name="ftScope"
              aria-label={language === 'mr' ? 'प्रशिक्षक (FT) निवडा' : 'Select Field Trainer'}
              value={selectedTrainerFilter}
              onChange={(e) => {
                setSelectedTrainerFilter(e.target.value);
                setSelectedSchoolFilter('ALL');
              }}
              className="bg-transparent font-bold text-[#233d76] focus:outline-hidden cursor-pointer text-xs w-full sm:w-auto"
            >
              <option value="ALL">
                {language === 'mr'
                  ? `👤 सर्व FT (${orgTrainers.length})`
                  : `👤 All FTs (${orgTrainers.length})`}
              </option>
              {orgTrainers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.fullName}
                </option>
              ))}
            </select>
          </div>

          {/* School Filter Dropdown */}
          <div className="flex items-center space-x-2 text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-300 w-full sm:w-auto shadow-2xs">
            <Filter className="w-4 h-4 text-[#233d76] shrink-0" />
            <select
              id="admin-school-scope-filter"
              name="schoolScope"
              aria-label="Select School Scope"
              value={selectedSchoolFilter}
              onChange={(e) => setSelectedSchoolFilter(e.target.value)}
              className="bg-transparent font-bold text-[#233d76] focus:outline-hidden cursor-pointer text-xs w-full sm:w-auto"
            >
              <option value="ALL">
                {language === 'mr' ? '🏫 सर्व शाळा (एकत्रित)' : '🏫 All Schools (Aggregated)'} ({trainerScopedSchools.length})
              </option>
              {trainerScopedSchools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.village})
                </option>
              ))}
            </select>
          </div>

          {(selectedSchoolFilter !== 'ALL' || selectedTrainerFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSelectedTrainerFilter('ALL');
                setSelectedSchoolFilter('ALL');
              }}
              className="p-2 text-slate-400 hover:text-rose-600 rounded-xl hover:bg-slate-100 transition-colors border border-slate-200 cursor-pointer"
              title={language === 'mr' ? 'सर्व FT व शाळा रीसेट करा' : 'Reset FT & School filters'}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Executive Content: 2-Column Balanced Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column (8 cols): Pre vs Post Impact Engine & Assessment Records */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-4">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#f0da9a]/60 text-[#233d76] border border-[#dfaf27]/50">
                    {language === 'mr' ? 'स्वयंचलित प्रभाव विश्लेषण' : 'Automated Improvement Engine'}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-1.5 trust-heading">
                  {language === 'mr' ? 'पूर्व व उत्तर चाचणी तुलना (Pre ⟷ Post Delta)' : 'Pre vs Post Assessment Analytics'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'mr'
                    ? 'हाताने एक्सेल न करता Baseline व Outcome स्कोअरची ३ पेपर्सनिहाय तुलना.'
                    : 'Real-time delta calculation across 3 standardized evaluation papers.'}
                </p>
              </div>

              {/* Active School Scope Indicator Badge */}
              <div className="flex items-center space-x-2 shrink-0">
                <span className="text-xs font-bold text-[#233d76] bg-[#f0da9a]/50 px-3 py-1.5 rounded-xl border border-[#dfaf27]/40 flex items-center space-x-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#233d76]" />
                  <span>{activeScopeBadgeText}</span>
                </span>
              </div>
            </div>

            {/* Trustee Executive Impact Brief */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50/80 rounded-2xl p-3.5 border border-slate-200 border-t-4 border-t-[#233d76]">
              <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {language === 'mr' ? 'एकूण कार्यक्रम प्रभाव' : 'Overall Program Gain'}
                </span>
                <div className="mt-1 flex items-center space-x-1">
                  {overallImpactSummary.avgDelta > 0 && (
                    <ArrowUpRight className="w-5 h-5 text-emerald-600 stroke-[2.5]" />
                  )}
                  <span
                    className={`text-xl sm:text-2xl font-black ${
                      overallImpactSummary.avgDelta > 0
                        ? 'text-emerald-600'
                        : overallImpactSummary.avgDelta < 0
                        ? 'text-rose-600'
                        : 'text-[#233d76]'
                    }`}
                  >
                    {overallImpactSummary.avgDelta > 0
                      ? `+${overallImpactSummary.avgDelta}%`
                      : `${overallImpactSummary.avgDelta}%`}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 block mt-0.5">
                  {overallImpactSummary.weightedPre}% → {overallImpactSummary.weightedPost}%
                </span>
              </div>

              <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {language === 'mr' ? 'प्रगती केलेले विद्यार्थी' : 'Youth Improved'}
                </span>
                <div className="mt-1 flex items-baseline space-x-1.5">
                  <span className="text-xl sm:text-2xl font-black text-emerald-600">
                    {overallImpactSummary.improvedRate}%
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 block mt-0.5">
                  {overallImpactSummary.totalImproved} / {overallImpactSummary.totalPaired}{' '}
                  {language === 'mr' ? 'चाचण्यांमध्ये वाढ' : 'evaluations'}
                </span>
              </div>

              <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {language === 'mr' ? 'सहभागी युवा वर्ग' : 'Active Youth Cohort'}
                </span>
                <div className="mt-1 flex items-baseline space-x-1.5">
                  <span className="text-xl sm:text-2xl font-black text-[#233d76]">
                    {overallImpactSummary.scopedStudentsCount}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 block mt-0.5">
                  {overallImpactSummary.scopedSchoolsCount}{' '}
                  {language === 'mr'
                    ? 'शाळा'
                    : overallImpactSummary.scopedSchoolsCount === 1
                    ? 'School'
                    : 'Schools'}
                </span>
              </div>

              <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {language === 'mr' ? 'सत्र अंमलबजावणी' : 'Field Sessions'}
                </span>
                <div className="mt-1 flex items-baseline space-x-1.5">
                  <span className="text-xl sm:text-2xl font-black text-[#233d76]">
                    {scopedSessionLogs.length}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 block mt-0.5">
                  {language === 'mr' ? 'नोंदवलेली वर्ग सत्रे' : 'Class sessions logged'}
                </span>
              </div>
            </div>

            {/* 3 Papers Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
              {/* Paper 1: MKMH */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 hover:border-[#233d76] transition-all flex flex-col justify-between h-full shadow-2xs">
                <div>
                  <div className="flex justify-between items-start gap-2 min-h-[56px]">
                    <div className="flex-1">
                      <span className="text-[11px] font-bold text-[#233d76] uppercase tracking-wider block">
                        {language === 'mr' ? 'चाचणी १' : 'Paper 1'}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 trust-heading leading-snug">
                        {language === 'mr' ? 'माझे ज्ञान, माझे आरोग्य (MKMH)' : 'My Knowledge, My Health (MKMH)'}
                      </h3>
                    </div>
                    <div className="shrink-0">
                      {renderDeltaBadge(mkmhMetrics.delta)}
                    </div>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                        <span>{language === 'mr' ? 'पूर्व (Baseline)' : 'Pre (Baseline)'}</span>
                        <span className="font-bold text-slate-700">{mkmhMetrics.pre}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, mkmhMetrics.pre)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-[#233d76] mb-1">
                        <span>{language === 'mr' ? 'उत्तर (Outcome)' : 'Post (Outcome)'}</span>
                        <span className="font-black text-[#233d76]">{mkmhMetrics.post}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#233d76] rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, mkmhMetrics.post)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-2.5 border-t border-slate-200/70 text-[11px] text-slate-600 flex items-center justify-between font-semibold">
                  <span>{mkmhMetrics.count} {language === 'mr' ? 'जोड्या' : 'paired'}</span>
                  <span className="text-emerald-700">
                    {mkmhMetrics.improvedPct}% {language === 'mr' ? 'प्रगती' : 'improved'}
                  </span>
                </div>
              </div>

              {/* Paper 2: MMAT */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 hover:border-[#233d76] transition-all flex flex-col justify-between h-full shadow-2xs">
                <div>
                  <div className="flex justify-between items-start gap-2 min-h-[56px]">
                    <div className="flex-1">
                      <span className="text-[11px] font-bold text-[#233d76] uppercase tracking-wider block">
                        {language === 'mr' ? 'चाचणी २' : 'Paper 2'}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 trust-heading leading-snug">
                        {language === 'mr' ? 'समज व गैरसमज (MMAT)' : 'Myths & Misconceptions (MMAT)'}
                      </h3>
                    </div>
                    <div className="shrink-0">
                      {renderDeltaBadge(mmatMetrics.delta)}
                    </div>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                        <span>{language === 'mr' ? 'पूर्व (Baseline)' : 'Pre (Baseline)'}</span>
                        <span className="font-bold text-slate-700">{mmatMetrics.pre}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, mmatMetrics.pre)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-[#233d76] mb-1">
                        <span>{language === 'mr' ? 'उत्तर (Outcome)' : 'Post (Outcome)'}</span>
                        <span className="font-black text-[#233d76]">{mmatMetrics.post}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#233d76] rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, mmatMetrics.post)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-2.5 border-t border-slate-200/70 text-[11px] text-slate-600 flex items-center justify-between font-semibold">
                  <span>{mmatMetrics.count} {language === 'mr' ? 'जोड्या' : 'paired'}</span>
                  <span className="text-emerald-700">
                    {mmatMetrics.improvedPct}% {language === 'mr' ? 'प्रगती' : 'improved'}
                  </span>
                </div>
              </div>

              {/* Paper 3: MMET / ERT */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 hover:border-[#233d76] transition-all flex flex-col justify-between h-full shadow-2xs">
                <div>
                  <div className="flex justify-between items-start gap-2 min-h-[56px]">
                    <div className="flex-1">
                      <span className="text-[11px] font-bold text-[#233d76] uppercase tracking-wider block">
                        {language === 'mr' ? 'चाचणी ३' : 'Paper 3'}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 trust-heading leading-snug">
                        {language === 'mr' ? 'स्व-भावना नियमन (MMET)' : 'Emotion Regulation (MMET / ERT)'}
                      </h3>
                    </div>
                    <div className="shrink-0">
                      {renderDeltaBadge(ertMetrics.delta)}
                    </div>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                        <span>{language === 'mr' ? 'पूर्व (Baseline)' : 'Pre (Baseline)'}</span>
                        <span className="font-bold text-slate-700">{ertMetrics.pre}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, ertMetrics.pre)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-[#233d76] mb-1">
                        <span>{language === 'mr' ? 'उत्तर (Outcome)' : 'Post (Outcome)'}</span>
                        <span className="font-black text-[#233d76]">{ertMetrics.post}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#233d76] rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, ertMetrics.post)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-2.5 border-t border-slate-200/70 text-[11px] text-slate-600 flex items-center justify-between font-semibold">
                  <span>{ertMetrics.count} {language === 'mr' ? 'जोड्या' : 'paired'}</span>
                  <span className="text-emerald-700">
                    {ertMetrics.improvedPct}% {language === 'mr' ? 'प्रगती' : 'improved'}
                  </span>
                </div>
              </div>
            </div>

            {/* School-Wise Impact Comparison Table (Trustee Accountability View) */}
            {schoolImpactRows.length > 0 && (
              <div className="mt-6 bg-slate-50/70 rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 trust-heading">
                      {language === 'mr'
                        ? 'शाळानिहाय प्रभाव तुलना (Trustee Summary)'
                        : 'School-Wise Impact Comparison (Trustee Summary)'}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {language === 'mr'
                        ? 'तपशील पाहण्यासाठी कोणत्याही शाळेवर क्लिक करा.'
                        : 'Click any school row to filter the entire dashboard to that school.'}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-[#233d76] bg-[#f0da9a]/50 px-2.5 py-1 rounded-lg border border-[#dfaf27]/40 self-start sm:self-auto">
                    {schoolImpactRows.length}{' '}
                    {language === 'mr'
                      ? 'शाळा'
                      : schoolImpactRows.length === 1
                      ? 'School'
                      : 'Schools'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#233d76] text-white text-[11px] uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">
                          {language === 'mr' ? 'शाळा' : 'School'}
                        </th>
                        <th className="py-2.5 px-2.5 font-bold">
                          {language === 'mr' ? 'प्रशिक्षक' : 'Trainer'}
                        </th>
                        <th className="py-2.5 px-2.5 font-bold">
                          {language === 'mr' ? 'वर्ग' : 'Classes'}
                        </th>
                        <th className="py-2.5 px-2.5 font-bold text-center">
                          {language === 'mr' ? 'विद्यार्थी' : 'Youth'}
                        </th>
                        <th className="py-2.5 px-2.5 font-bold text-center">
                          {language === 'mr' ? 'सत्रे' : 'Sessions'}
                        </th>
                        <th className="py-2.5 px-2.5 font-bold text-center">MKMH Δ</th>
                        <th className="py-2.5 px-2.5 font-bold text-center">MMAT Δ</th>
                        <th className="py-2.5 px-2.5 font-bold text-center">MMET Δ</th>
                        <th className="py-2.5 px-3 font-bold text-right">
                          {language === 'mr' ? 'एकूण वाढ' : 'Overall Gain'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {schoolImpactRows.slice(0, visibleSchoolsCount).map((row) => {
                        const fmtDelta = (d: number | null) =>
                          d === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={`font-bold ${
                                d > 0
                                  ? 'text-emerald-700'
                                  : d < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {d > 0 ? `+${d}%` : `${d}%`}
                            </span>
                          );

                        return (
                          <tr
                            key={row.school.id}
                            onClick={() => setSelectedSchoolFilter(row.school.id)}
                            className={`hover:bg-[#f0da9a]/20 transition-colors cursor-pointer ${
                              selectedSchoolFilter === row.school.id ? 'bg-[#f0da9a]/30' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 font-bold text-slate-900 max-w-[200px] truncate">
                              {row.school.name}
                            </td>
                            <td className="py-2.5 px-2.5 text-slate-600 font-medium">
                              {row.trainerName}
                            </td>
                            <td className="py-2.5 px-2.5 font-bold text-[#233d76] whitespace-nowrap">
                              {row.classesList}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-bold text-slate-700">
                              {row.studentCount}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-semibold text-slate-600">
                              {row.sessionsDone}
                            </td>
                            <td className="py-2.5 px-2.5 text-center">{fmtDelta(row.mkmhDelta)}</td>
                            <td className="py-2.5 px-2.5 text-center">{fmtDelta(row.mmatDelta)}</td>
                            <td className="py-2.5 px-2.5 text-center">{fmtDelta(row.mmetDelta)}</td>
                            <td className="py-2.5 px-3 text-right">
                              {row.overallDelta === null ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                    row.overallDelta > 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : row.overallDelta < 0
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {row.overallDelta > 0
                                    ? `+${row.overallDelta}%`
                                    : `${row.overallDelta}%`}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Show More (5-by-5 batch) / Show Less Schools Pagination Control */}
                {schoolImpactRows.length > 5 && (
                  <div className="p-3 bg-slate-50 border-t border-[#233d76]/20 flex flex-col sm:flex-row items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 font-semibold">
                      {(() => {
                        const visibleCount = Math.min(visibleSchoolsCount, schoolImpactRows.length);
                        const isSchoolsTruncated = visibleCount < schoolImpactRows.length;
                        return language === 'mr'
                          ? isSchoolsTruncated
                            ? `सध्या ${visibleCount} शाळा दाखवत आहे (एकूण ${schoolImpactRows.length} शाळांपैकी)`
                            : `सर्व ${schoolImpactRows.length} शाळा दाखवत आहे`
                          : isSchoolsTruncated
                          ? `Showing ${visibleCount} of ${schoolImpactRows.length} schools`
                          : `Showing all ${schoolImpactRows.length} schools`;
                      })()}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {visibleSchoolsCount > 5 && (
                        <button
                          type="button"
                          onClick={() => setVisibleSchoolsCount(5)}
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-[#233d76] border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer"
                        >
                          <span>{language === 'mr' ? 'कमी दाखवा (५)' : 'Show Less (5)'}</span>
                          <ChevronUp className="w-3.5 h-3.5 text-[#233d76]" />
                        </button>
                      )}
                      {visibleSchoolsCount < schoolImpactRows.length && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleSchoolsCount((prev) =>
                              Math.min(schoolImpactRows.length, prev + 5)
                            )
                          }
                          className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
                        >
                          <span>
                            {(() => {
                              const remaining = schoolImpactRows.length - visibleSchoolsCount;
                              const batch = Math.min(5, remaining);
                              return language === 'mr'
                                ? `आणखी ${batch} दाखवा (${remaining} शिल्लक)`
                                : `Show ${batch} More (${remaining} remaining)`;
                            })()}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-[#dfaf27]" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Student-by-Student Live Assessment Records Table */}
            <div className="mt-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 trust-heading">
                    {language === 'mr' ? 'विद्यार्थी निहाय पूर्व व उत्तर चाचणी नोंदी' : 'Student-by-Student Records'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {language === 'mr'
                      ? 'गठ्ठा क्रमाने जुळवलेले (S-1, S-2...) अधिकृत निकाल'
                      : 'Physical paper bundle sequence (S-1, S-2...) verified'}
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-600 font-mono font-bold bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                    {isTruncated
                      ? `${displayedPairs.length} / ${filteredPairs.length} ${language === 'mr' ? 'नोंदी' : 'records'} (${visibleUniqueCount} ${language === 'mr' ? 'विद्यार्थी' : 'students'})`
                      : `${filteredPairs.length} ${language === 'mr' ? 'नोंदी' : 'records'} (${totalUniqueStudents} ${language === 'mr' ? 'विद्यार्थी' : 'students'})`}
                  </span>
                </div>
              </div>

              {/* Quick Search for Student Records Table */}
              <div className="mb-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    id="admin-student-search"
                    name="studentSearch"
                    aria-label={
                      language === 'mr'
                        ? 'विद्यार्थी नाव किंवा गट क्र. शोधा'
                        : 'Search student name or bundle'
                    }
                    type="text"
                    placeholder={
                      language === 'mr'
                        ? 'विद्यार्थी नाव किंवा गट क्र. शोधा (उदा. S-1, S-2...)'
                        : 'Search student name or bundle (e.g. S-1, S-2...)'
                    }
                    value={tableSearchQuery}
                    onChange={(e) => setTableSearchQuery(e.target.value)}
                    className="w-full text-xs pl-8.5 pr-8 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#233d76] transition-colors"
                  />
                  {tableSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setTableSearchQuery('')}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Outer Card with Rounded Border: Stays fixed, does not scroll horizontally */}
              <div className="border border-[#233d76] rounded-xl shadow-xs overflow-hidden bg-white">
                {/* Scroll container for the table rows ONLY */}
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs border-collapse">
                    <thead className="bg-[#233d76] text-white">
                      <tr>
                        <th className="px-3.5 py-3 text-left font-bold border-b border-white">
                          {language === 'mr' ? 'गठ्ठा क्र.' : 'Bundle #'}
                        </th>
                        <th className="px-3.5 py-3 text-left font-bold border-b border-white">
                          {language === 'mr' ? 'विद्यार्थ्याचे नाव' : 'Student Name'}
                        </th>
                        <th className="px-3.5 py-3 text-left font-bold border-b border-white">
                          {language === 'mr' ? 'शाळा' : 'School'}
                        </th>
                        <th className="px-3.5 py-3 text-left font-bold border-b border-white">
                          {language === 'mr' ? 'लिंग' : 'Gender'}
                        </th>
                        <th className="px-3.5 py-3 text-left font-bold border-b border-white">
                          {language === 'mr' ? 'इयत्ता' : 'Class'}
                        </th>
                        <th className="px-3.5 py-3 text-center font-bold border-b border-white">
                          {language === 'mr' ? 'चाचणी' : 'Test Paper'}
                        </th>
                        <th className="px-3.5 py-3 text-center font-bold border-b border-white">Pre %</th>
                        <th className="px-3.5 py-3 text-center font-bold border-b border-white">Post %</th>
                        <th className="px-3.5 py-3 text-center font-bold border-b border-white">
                          {language === 'mr' ? 'फरक' : 'Delta'}
                        </th>
                        <th className="px-3.5 py-3 text-center font-bold border-b border-white">
                          {language === 'mr' ? 'स्थिती' : 'Status'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="text-[#233d76]">
                      {filteredPairs.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-8 text-center bg-white">
                            <div className="max-w-md mx-auto space-y-2">
                              <div className="w-10 h-10 rounded-full bg-[#f0da9a]/40 text-[#233d76] flex items-center justify-center mx-auto">
                                <Info className="w-5 h-5 text-[#233d76]" />
                              </div>
                              <h5 className="font-bold text-slate-800 text-sm">
                                {language === 'mr'
                                  ? 'कोणत्याही नोंदी आढळल्या नाहीत'
                                  : 'No matching assessment records found'}
                              </h5>
                              <p className="text-xs text-slate-500">
                                {language === 'mr'
                                  ? 'निवडलेल्या फिल्टरनुसार कोणतीही चाचणी नोंद सापडली नाही. कृपया फिल्टर तपासा किंवा साफ करा.'
                                  : 'No assessment records match the selected filters. Please adjust or reset the filters.'}
                              </p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        displayedPairs.map((p, idx) => {
                          const student = students.find((s) => s.id === p.studentId);
                          const school = student ? schools.find((sc) => sc.id === student.schoolId) : undefined;
                          const schoolName = p.schoolName || (school ? school.name : '—');
                          const isCompleted = Boolean(p.preTest && p.postTest);
                          const isPreOnly = Boolean(p.preTest && !p.postTest);
                          const isPostOnly = Boolean(!p.preTest && p.postTest);
                          const computedStatus = isCompleted
                            ? 'ALL_COMPLETED'
                            : isPreOnly
                            ? 'PRE_COMPLETED'
                            : isPostOnly
                            ? 'POST_ONLY'
                            : 'PENDING_PRE';

                          return (
                            <tr
                              key={`${p.studentId}-${p.paperType}-${idx}`}
                              className={idx % 2 === 0 ? 'bg-[#f0da9a]/25' : 'bg-white'}
                            >
                              <td className="px-3.5 py-2.5 font-mono font-bold">S-{p.bundleSequenceNo}</td>
                              <td className="px-3.5 py-2.5 font-bold">{p.studentName}</td>
                              <td className="px-3.5 py-2.5 text-slate-700 font-medium">
                                <span className="truncate max-w-[130px] block" title={school ? `${school.name} (${school.village})` : schoolName}>
                                  {schoolName}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5">{formatGender(p.gender, language)}</td>
                              <td className="px-3.5 py-2.5">{p.standard}-{p.division}</td>
                              <td className="px-3.5 py-2.5 text-center font-bold">{p.paperType}</td>
                              <td className="px-3.5 py-2.5 text-center font-bold">{p.preTest ? `${p.preTest.scorePercentage}%` : '—'}</td>
                              <td className="px-3.5 py-2.5 text-center font-bold">{p.postTest ? `${p.postTest.scorePercentage}%` : '—'}</td>
                              <td className="px-3.5 py-2.5 text-center font-black">
                                {p.improvementDelta !== undefined ? (
                                  <span
                                    className={
                                      p.improvementDelta > 0
                                        ? 'text-emerald-700'
                                        : p.improvementDelta < 0
                                        ? 'text-rose-600'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {p.improvementDelta > 0 ? `+${p.improvementDelta}%` : `${p.improvementDelta}%`}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 text-center font-semibold">
                                <span
                                  className={`px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                                    isCompleted
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : isPreOnly
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : isPostOnly
                                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                                  }`}
                                >
                                  {formatAssessmentStatus(computedStatus, language)}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Show More (5-by-5 batch) / Show Less Students Pagination Control */}
                {totalUniqueStudents > 2 && (
                  <div className="p-3 bg-slate-50 border-t border-[#233d76]/20 flex flex-col sm:flex-row items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 font-semibold">
                      {language === 'mr'
                        ? isTruncated
                          ? `सध्या ${visibleUniqueCount} विद्यार्थ्यांच्या नोंदी दाखवत आहे (एकूण ${totalUniqueStudents} विद्यार्थ्यांपैकी)`
                          : `सर्व ${totalUniqueStudents} विद्यार्थ्यांच्या नोंदी दाखवत आहे (${filteredPairs.length} एकूण नोंदी)`
                        : isTruncated
                        ? `Showing records for ${visibleUniqueCount} of ${totalUniqueStudents} students`
                        : `Showing all ${totalUniqueStudents} students (${filteredPairs.length} total records)`}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {visibleStudentsCount > 2 && (
                        <button
                          type="button"
                          onClick={() => setVisibleStudentsCount(2)}
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-[#233d76] border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer"
                        >
                          <span>{language === 'mr' ? 'कमी दाखवा (२)' : 'Show Less (2)'}</span>
                          <ChevronUp className="w-3.5 h-3.5 text-[#233d76]" />
                        </button>
                      )}
                      {isTruncated && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleStudentsCount((prev) => Math.min(totalUniqueStudents, prev + 5))
                          }
                          className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#233d76] hover:bg-[#1b2f5c] text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
                        >
                          <span>
                            {(() => {
                              const remaining = totalUniqueStudents - visibleUniqueCount;
                              const batch = Math.min(5, remaining);
                              return language === 'mr'
                                ? `आणखी ${batch} दाखवा (${remaining} शिल्लक)`
                                : `Show ${batch} More (${remaining} remaining)`;
                            })()}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-[#dfaf27]" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (4 cols): Curriculum Progression Roadmap */}
        <div className="lg:col-span-4 flex flex-col">
          {/* 25-Session Curriculum Framework */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex-1 flex flex-col">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#233d76]/10 text-[#233d76] flex items-center justify-center font-bold">
                  <Layers className="w-4 h-4 text-[#233d76]" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm trust-heading">
                    {language === 'mr' ? '२५ सत्रांचा आराखडा संच' : 'Curriculum Architecture'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {language === 'mr' ? '३ टप्प्यांमधील मूल्यशिक्षण व आरोग्य' : '3-Phase Life Skills & Values Roadmap'}
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <span className="text-xs font-bold text-[#233d76] bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 hidden sm:inline-flex items-center space-x-1">
                  <Building2 className="w-3 h-3 text-[#233d76]" />
                  <span className="truncate max-w-[140px]">{activeScopeBadgeText}</span>
                </span>
                <span className="font-mono text-xs font-bold bg-[#f0da9a]/60 text-[#233d76] px-2 py-0.5 rounded-md border border-[#dfaf27]/40">
                  {conductedCount} / 25
                </span>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-bold text-[#233d76]">
                  {language === 'mr' ? 'अभ्यासक्रम पूर्तता' : 'Intervention Progress'}
                </span>
                <span className="font-mono font-bold text-slate-700">
                  {Math.round((conductedCount / 25) * 100)}%
                </span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-[#233d76] h-full transition-all duration-500"
                  style={{ width: `${Math.min(100, (conductedCount / 25) * 100)}%` }}
                />
              </div>
            </div>

            {/* Class Filter Dropdown inside Curriculum Architecture */}
            {availableSessionClasses.length > 0 && (
              <div className="mt-3 flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-600">
                  {language === 'mr' ? 'वर्गानुसार सत्रे पहा:' : 'Filter by Class:'}
                </span>
                <select
                  aria-label={language === 'mr' ? 'वर्ग निवडा' : 'Filter sessions by class'}
                  value={
                    selectedSessionClassFilter === 'ALL' ||
                    availableSessionClasses.includes(selectedSessionClassFilter)
                      ? selectedSessionClassFilter
                      : 'ALL'
                  }
                  onChange={(e) => setSelectedSessionClassFilter(e.target.value)}
                  className="text-xs font-bold text-[#233d76] bg-white border border-slate-300 rounded-lg px-2.5 py-1 focus:outline-hidden focus:ring-2 focus:ring-[#233d76] cursor-pointer"
                >
                  <option value="ALL">
                    {language === 'mr'
                      ? `सर्व वर्ग (${scopedSessionLogs.length} नोंदी)`
                      : `All Classes (${scopedSessionLogs.length} logs)`}
                  </option>
                  {availableSessionClasses.map((ck) => (
                    <option key={ck} value={ck}>
                      {language === 'mr' ? `इयत्ता ${ck}` : `Class ${ck}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Phase Filter Tabs */}
            <div className="grid grid-cols-4 gap-1 mt-3 bg-slate-100 p-1 rounded-xl text-[11px] font-bold text-center">
              <button
                type="button"
                onClick={() => setCurriculumPhaseFilter('ALL')}
                className={`py-1.5 rounded-lg cursor-pointer transition-colors ${
                  curriculumPhaseFilter === 'ALL'
                    ? 'bg-white text-[#233d76] shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'mr' ? 'सर्व (२५)' : 'All (25)'}
              </button>
              <button
                type="button"
                onClick={() => setCurriculumPhaseFilter(1)}
                className={`py-1.5 rounded-lg cursor-pointer transition-colors ${
                  curriculumPhaseFilter === 1
                    ? 'bg-white text-[#233d76] shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'mr' ? 'टप्पा १ (१-६)' : 'Phase 1'}
              </button>
              <button
                type="button"
                onClick={() => setCurriculumPhaseFilter(2)}
                className={`py-1.5 rounded-lg cursor-pointer transition-colors ${
                  curriculumPhaseFilter === 2
                    ? 'bg-white text-[#233d76] shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'mr' ? 'टप्पा २ (७-१८)' : 'Phase 2'}
              </button>
              <button
                type="button"
                onClick={() => setCurriculumPhaseFilter(3)}
                className={`py-1.5 rounded-lg cursor-pointer transition-colors ${
                  curriculumPhaseFilter === 3
                    ? 'bg-white text-[#233d76] shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'mr' ? 'टप्पा ३ (१९-२५)' : 'Phase 3'}
              </button>
            </div>

            {/* Phase Description Banner */}
            <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#f0da9a]/25 border border-[#dfaf27]/40 text-[11px] text-[#233d76]">
              {curriculumPhaseFilter === 1 && (
                <p>
                  <strong>{language === 'mr' ? 'टप्पा १ (सत्रे १-६): ' : 'Phase 1 (Sessions 1-6): '}</strong>
                  {language === 'mr'
                    ? 'पायाभूत मूल्ये, पंचकोश संकल्पना, शारीरिक व मानसिक आरोग्य.'
                    : 'Foundation values, Panchakosh concepts, physical & mental health awareness.'}
                </p>
              )}
              {curriculumPhaseFilter === 2 && (
                <p>
                  <strong>{language === 'mr' ? 'टप्पा २ (सत्रे ७-१८): ' : 'Phase 2 (Sessions 7-18): '}</strong>
                  {language === 'mr'
                    ? 'गैरसमज निर्मूलन, लिंग संवेदनशीलता, भावनिक संतुलन व वर्तन विकास.'
                    : 'Myths eradication, gender sensitivity, emotion regulation & habit coaching.'}
                </p>
              )}
              {curriculumPhaseFilter === 3 && (
                <p>
                  <strong>{language === 'mr' ? 'टप्पा ३ (सत्रे १९-२५): ' : 'Phase 3 (Sessions 19-25): '}</strong>
                  {language === 'mr'
                    ? 'निर्णयक्षमता, स्व-नियंत्रण (संयम), सामूहिक चिंतन व अंतिम मूल्यमापन.'
                    : 'Decision making, self-control (SAIYAM), group reflection & outcome evaluation.'}
                </p>
              )}
              {curriculumPhaseFilter === 'ALL' && (
                <p>
                  <strong>{language === 'mr' ? '२५ सत्रांची अधिकृत रचना: ' : '25-Session Standard Framework: '}</strong>
                  {language === 'mr'
                    ? 'प्रत्येक सत्राचे नाव, विभाग आणि मुख्य उद्दिष्टे खालील यादीत तपासा.'
                    : 'Click any phase above or scroll to explore modules, objectives, and live status.'}
                </p>
              )}
            </div>

            {/* Scrollable Session List */}
            <div className="mt-3.5 space-y-2 max-h-[460px] lg:max-h-none lg:flex-1 lg:basis-0 lg:min-h-[360px] overflow-y-auto pr-1">
              {phaseFilteredSessions.map((s) => {
                const matchingLogs = classScopedSessionLogs.filter(
                  (l) => l.sessionNumber === s.sessionNumber
                );
                const isConducted = matchingLogs.length > 0;
                const title = language === 'mr' ? (s.titleMr || s.sessionNameMr) : (s.titleEn || s.sessionNameEn);
                const subTitle = language === 'mr' ? (s.titleEn || s.sessionNameEn) : (s.titleMr || s.sessionNameMr);
                const desc = language === 'mr' ? s.descriptionMr : s.descriptionEn;
                const modName = language === 'mr' ? s.moduleNameMr : s.moduleNameEn;

                return (
                  <div
                    key={s.sessionNumber}
                    onClick={() => {
                      if (matchingLogs.length > 0) setInspectedSessionLog(matchingLogs[0]);
                    }}
                    className={`p-3 rounded-xl border transition-all text-xs ${
                      isConducted
                        ? 'bg-emerald-50/50 border-emerald-200 hover:border-[#233d76] cursor-pointer'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div className="flex items-center space-x-2">
                        <span
                          className={`w-6 h-6 rounded-md font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                            isConducted
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#233d76] text-white'
                          }`}
                        >
                          #{s.sessionNumber}
                        </span>
                        <div>
                          <h4 className="font-bold text-slate-900 leading-tight">
                            {title}
                          </h4>
                          {subTitle && (
                            <span className="text-[10px] text-slate-400">
                              {subTitle}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          isConducted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {isConducted
                          ? language === 'mr' ? '✓ पूर्ण' : '✓ Conducted'
                          : language === 'mr' ? 'नियोजित' : 'Scheduled'}
                      </span>
                    </div>

                    {modName && (
                      <span className="inline-block text-[10px] font-semibold text-[#233d76] bg-[#f0da9a]/40 px-2 py-0.5 rounded mb-1">
                        {modName}
                      </span>
                    )}

                    {desc && (
                      <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                        {desc}
                      </p>
                    )}

                    {/* Class-wise conducted chips (click to inspect details & photos) */}
                    {matchingLogs.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-emerald-200/70 flex flex-wrap gap-1.5">
                        {matchingLogs.map((log) => {
                          const std = (log.standard || '8').trim();
                          const div = (log.division || 'A').trim().toUpperCase();
                          const schName = schools.find((sc) => sc.id === log.schoolId)?.name || '';
                          const photoCount = (log.media || []).filter((m) =>
                            isSafeMediaUrl(m.fileUrl)
                          ).length;
                          return (
                            <button
                              key={log.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedSessionLog(log);
                              }}
                              className="inline-flex items-center space-x-1.5 text-[10px] font-bold bg-white hover:bg-[#233d76] text-[#233d76] hover:text-white border border-emerald-300 hover:border-[#233d76] px-2 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs"
                              title={language === 'mr' ? 'सत्र तपशील व फोटो पहा' : 'View session details & photos'}
                            >
                              <span>
                                {language === 'mr' ? `इयत्ता ${std}-${div}` : `Class ${std}-${div}`}
                              </span>
                              {selectedSchoolFilter === 'ALL' && schName && (
                                <span className="opacity-75 truncate max-w-[90px]">• {schName}</span>
                              )}
                              <span className="inline-flex items-center space-x-0.5 text-emerald-700">
                                <ImageIcon className="w-3 h-3" />
                                <span>{photoCount}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Organization Management Modal for TRST */}
      {isOrgModalOpen && (
        <OrganizationManagementModal
          isOpen={isOrgModalOpen}
          onClose={() => setIsOrgModalOpen(false)}
        />
      )}

      {/* Session Details & Evidence Photos Modal */}
      {inspectedSessionLog && (() => {
        const log = inspectedSessionLog;
        const schoolObj = schools.find((s) => s.id === log.schoolId);
        const trainerObj = users.find(
          (u) =>
            u.id === log.conductedBy ||
            u.authUserId === log.conductedBy ||
            u.id === schoolObj?.assignedTrainerId
        );
        const sMeta = masterSessions.find((s) => s.sessionNumber === log.sessionNumber);
        const siblingLogs = classScopedSessionLogs.filter(
          (l) => l.sessionNumber === log.sessionNumber
        );
        const validPhotos = (log.media || []).filter(
          (m) => isSafeMediaUrl(m.fileUrl) && !m.fileUrl.includes('example.com')
        );
        const std = (log.standard || '8').trim();
        const div = (log.division || 'A').trim().toUpperCase();

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="bg-[#233d76] px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-black bg-[#dfaf27] text-[#233d76] px-2 py-0.5 rounded-md">
                      {language === 'mr' ? `सत्र ${log.sessionNumber}` : `Session ${log.sessionNumber}`}
                    </span>
                    <span className="text-[11px] font-bold bg-white/15 text-white px-2 py-0.5 rounded-md">
                      {language === 'mr' ? `इयत्ता ${std}-${div}` : `Class ${std}-${div}`}
                    </span>
                    {schoolObj && (
                      <span className="text-[11px] text-[#f0da9a] font-semibold">
                        • {schoolObj.name}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-base mt-1.5 leading-snug">
                    {sMeta
                      ? language === 'mr'
                        ? sMeta.titleMr || sMeta.sessionNameMr
                        : sMeta.titleEn || sMeta.sessionNameEn
                      : `Session ${log.sessionNumber}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedSessionLog(null)}
                  className="text-slate-200 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Class Switcher Pills if multiple classes logged this session */}
              {siblingLogs.length > 1 && (
                <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">
                    {language === 'mr' ? 'वर्ग बदला:' : 'Switch Class:'}
                  </span>
                  {siblingLogs.map((sl) => {
                    const slStd = (sl.standard || '8').trim();
                    const slDiv = (sl.division || 'A').trim().toUpperCase();
                    const slSchool = schools.find((s) => s.id === sl.schoolId)?.name;
                    const active = sl.id === log.id;
                    return (
                      <button
                        key={sl.id}
                        type="button"
                        onClick={() => setInspectedSessionLog(sl)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#233d76] text-white border-[#233d76]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#233d76]'
                        }`}
                      >
                        {slStd}-{slDiv}
                        {selectedSchoolFilter === 'ALL' && slSchool ? ` (${slSchool})` : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Modal Body */}
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      {language === 'mr' ? 'दिनांक' : 'Date'}
                    </span>
                    <span className="font-bold text-slate-900 mt-0.5 inline-flex items-center space-x-1">
                      <Calendar className="w-3.5 h-3.5 text-[#233d76]" />
                      <span>{log.conductedDate}</span>
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      {language === 'mr' ? 'कालावधी' : 'Duration'}
                    </span>
                    <span className="font-bold text-slate-900 mt-0.5 inline-flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-[#233d76]" />
                      <span>{log.durationMinutes} min</span>
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      {language === 'mr' ? 'एकूण उपस्थिती' : 'Attendance'}
                    </span>
                    <span className="font-black text-[#233d76] mt-0.5 block">
                      {log.totalAttendance}{' '}
                      <span className="font-medium text-slate-500 text-[11px]">
                        ({log.girlsPresent}G / {log.boysPresent}B)
                      </span>
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      {language === 'mr' ? 'प्रशिक्षक' : 'Field Trainer'}
                    </span>
                    <span className="font-bold text-slate-900 mt-0.5 block truncate">
                      {trainerObj?.fullName || schoolObj?.assignedTrainerName || '—'}
                    </span>
                  </div>
                </div>

                {(log.toolsUsed || log.specialNotes) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        {language === 'mr' ? 'वापरलेले साहित्य / साधने' : 'Tools Used'}
                      </span>
                      <p className="text-slate-800 font-medium">{log.toolsUsed || '—'}</p>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        {language === 'mr' ? 'विशेष नोंदी / निरीक्षणे' : 'Special Notes'}
                      </span>
                      <p className="text-slate-800 font-medium">{log.specialNotes || '—'}</p>
                    </div>
                  </div>
                )}

                {/* Photos Section */}
                <div>
                  <h4 className="text-xs font-extrabold text-[#233d76] uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                    <ImageIcon className="w-4 h-4 text-[#dfaf27]" />
                    <span>
                      {language === 'mr'
                        ? `सत्र छायाचित्रे (${validPhotos.length})`
                        : `Session Evidence Photos (${validPhotos.length})`}
                    </span>
                  </h4>

                  {validPhotos.length === 0 ? (
                    <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500">
                      {language === 'mr'
                        ? 'या सत्रासाठी फोटो अपलोड केलेले नाहीत.'
                        : 'No photos attached for this session.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {validPhotos.map((media, idx) => (
                        <div
                          key={media.id || idx}
                          className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                        >
                          <img
                            src={media.fileUrl}
                            alt={media.fileName || `Session ${log.sessionNumber} Photo ${idx + 1}`}
                            className="w-full h-52 object-cover"
                          />
                          <div className="px-3 py-1.5 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                            <span>
                              {language === 'mr' ? `सत्र फोटो ${idx + 1}` : `Session Photo ${idx + 1}`}
                            </span>
                            {media.uploadedAt && (
                              <span className="text-slate-400">{media.uploadedAt.split('T')[0]}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
