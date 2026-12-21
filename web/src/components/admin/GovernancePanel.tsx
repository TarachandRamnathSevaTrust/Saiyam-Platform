import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { apiService } from '../../lib/api';
import { formatOrgName, generateOrgCode, getCurrentFinancialYear } from '../../lib/formatters';
import { ActionToast } from '../common/ActionToast';
import {
  getCoordinatorCandidates,
  getTrainerCandidates,
  findUserAssignmentConflict,
} from '../../lib/userGuards';
import {
  Building2,
  Users,
  Plus,
  Trash2,
  UserPlus,
  School as SchoolIcon,
  CheckCircle2,
  AlertTriangle,
  Edit2,
  X,
  KeyRound,
  Database,
  UserCheck,
  RefreshCw,
  Eye,
  EyeOff,
  ChevronDown,
  Calendar,
} from 'lucide-react';
import { Organization, UserProfile, School } from '@saiyam/shared';

export const GovernancePanel: React.FC = () => {
  const {
    organizations,
    addOrganization,
    updateOrganization,
    deleteOrganization,
    users,
    refreshProfiles,
    addUser,
    deleteUser,
    updateUser,
    schools,
    students,
    assessmentPairs,
    sessionLogs,
    assignTrainerToSchool,
    deleteSchool,
    availableFinancialYears,
    language,
  } = useApp();

  // Organizations is FIRST as per natural hierarchy (Org -> Trainer -> School)
  const [activeSubTab, setActiveSubTab] = useState<'ORGS' | 'TRAINERS' | 'ALLOCATIONS'>('ORGS');
  const [showLineageFlow, setShowLineageFlow] = useState<boolean>(false);

  // --- Add Organization Form State ---
  const [isAddingOrg, setIsAddingOrg] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [isOrgCodeEdited, setIsOrgCodeEdited] = useState(false);
  const [orgType, setOrgType] = useState<Organization['orgType']>('PARTNER_NGO');
  const [orgContactPerson, setOrgContactPerson] = useState('');
  const [orgContactPhone, setOrgContactPhone] = useState('');
  const [orgContactEmail, setOrgContactEmail] = useState('');
  const [orgDescription, setOrgDescription] = useState('');

  // NGO Coordinator / Lead Account State
  const [hasCoordinator, setHasCoordinator] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [isRefreshingProfiles, setIsRefreshingProfiles] = useState(false);
  const [coordinatorName, setCoordinatorName] = useState('');
  const [coordinatorEmail, setCoordinatorEmail] = useState('');
  const [coordinatorPhone, setCoordinatorPhone] = useState('');
  const [coordinatorAuthUserId, setCoordinatorAuthUserId] = useState('');

  // --- Add/Edit Trainer Form State ---
  const [isAddingTrainer, setIsAddingTrainer] = useState(false);
  const [editingTrainerId, setEditingTrainerId] = useState<string | null>(null);
  const [selectedTrainerProfileId, setSelectedTrainerProfileId] = useState<string>('');
  const [trainerName, setTrainerName] = useState('');
  const [trainerPhone, setTrainerPhone] = useState('');
  const [trainerEmail, setTrainerEmail] = useState('');
  const [trainerPassword, setTrainerPassword] = useState('');
  const [showTrainerPassword, setShowTrainerPassword] = useState(false);
  const [selectedOrgCode, setSelectedOrgCode] = useState('');
  const [selectedTrainerFY, setSelectedTrainerFY] = useState(() => getCurrentFinancialYear());
  const [isSavingTrainer, setIsSavingTrainer] = useState(false);
  const [editingSchoolId, setEditingSchoolId] = useState<string | null>(null);
  const [pendingDeleteTrainer, setPendingDeleteTrainer] = useState<UserProfile | null>(null);
  const [pendingDeleteSchool, setPendingDeleteSchool] = useState<School | null>(null);
  const [pendingDeleteOrg, setPendingDeleteOrg] = useState<Organization | null>(null);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);
  const [deleteTargetError, setDeleteTargetError] = useState<string | null>(null);

  // Feedback notifications
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'info' } | null>(null);
  const [toastKey, setToastKey] = useState(0);
  const notifyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerNotify = (message: string, type: 'success' | 'info' = 'success') => {
    setNotification({ message, type });
    setToastKey((k) => k + 1);
    if (notifyTimerRef.current) clearTimeout(notifyTimerRef.current);
    notifyTimerRef.current = setTimeout(() => setNotification(null), 3500);
  };

  const getSchoolsForTrainer = (trainer: UserProfile): School[] => {
    const trainerIds = new Set([trainer.id, trainer.authUserId].filter(Boolean));
    return schools.filter(
      (s) =>
        (s.assignedTrainerId && trainerIds.has(s.assignedTrainerId)) ||
        (!s.assignedTrainerId &&
          s.assignedTrainerName?.trim().toLowerCase() === trainer.fullName.trim().toLowerCase())
    );
  };

  const getImpactCountsForSchools = (targetSchools: School[]) => {
    const targetSchoolIds = new Set(targetSchools.map((s) => s.id));
    const targetStudents = students.filter((st) => targetSchoolIds.has(st.schoolId));
    const targetStudentIds = new Set(targetStudents.map((st) => st.id));
    const testCount = assessmentPairs.reduce((acc, p) => {
      if (!targetStudentIds.has(p.studentId) && !(p.schoolId && targetSchoolIds.has(p.schoolId))) {
        return acc;
      }
      return acc + (p.preTest ? 1 : 0) + (p.postTest ? 1 : 0);
    }, 0);
    const logCount = sessionLogs.filter((l) => targetSchoolIds.has(l.schoolId)).length;
    return {
      schoolCount: targetSchools.length,
      studentCount: targetStudents.length,
      testCount,
      logCount,
    };
  };

  const handleConfirmDeleteTrainer = async () => {
    if (!pendingDeleteTrainer || isDeletingTarget) return;
    setIsDeletingTarget(true);
    setDeleteTargetError(null);
    const res = await deleteUser(pendingDeleteTrainer.id);
    setIsDeletingTarget(false);
    if (!res.ok) {
      setDeleteTargetError(
        res.error ||
          (language === 'mr'
            ? 'प्रशिक्षक आणि डेटा हटवताना त्रुटी आली.'
            : 'Failed to delete trainer and associated data.')
      );
      return;
    }
    const deletedName = pendingDeleteTrainer.fullName;
    setPendingDeleteTrainer(null);
    triggerNotify(
      language === 'mr'
        ? `${deletedName} आणि त्यांचा सर्व डेटा कायमस्वरूपी हटवला!`
        : `Deleted ${deletedName} and all field data!`
    );
  };

  const handleConfirmDeleteSchool = async () => {
    if (!pendingDeleteSchool || isDeletingTarget) return;
    setIsDeletingTarget(true);
    setDeleteTargetError(null);
    const res = await deleteSchool(pendingDeleteSchool.id);
    setIsDeletingTarget(false);
    if (!res.ok) {
      setDeleteTargetError(
        res.error ||
          (language === 'mr'
            ? 'शाळा आणि डेटा हटवताना त्रुटी आली.'
            : 'Failed to delete school and associated data.')
      );
      return;
    }
    const deletedName = pendingDeleteSchool.name;
    setPendingDeleteSchool(null);
    triggerNotify(
      language === 'mr'
        ? `${deletedName} आणि त्यातील सर्व विद्यार्थी/चाचण्या हटवल्या!`
        : `Deleted ${deletedName} and all student/session data!`
    );
  };

  const handleConfirmDeleteOrg = async () => {
    if (!pendingDeleteOrg || isDeletingTarget) return;
    setIsDeletingTarget(true);
    setDeleteTargetError(null);
    const res = await deleteOrganization(pendingDeleteOrg.id);
    setIsDeletingTarget(false);
    if (!res.ok) {
      setDeleteTargetError(
        res.error ||
          (language === 'mr'
            ? 'संस्था आणि संबंधित डेटा हटवताना त्रुटी आली.'
            : 'Failed to delete organization and associated data.')
      );
      return;
    }
    const deletedName = pendingDeleteOrg.nameMr;
    setPendingDeleteOrg(null);
    triggerNotify(
      language === 'mr'
        ? `${deletedName} आणि संबंधित सर्व प्रशिक्षक, शाळा व डेटा कायमस्वरूपी हटवला!`
        : `Deleted ${deletedName} and all linked trainers, schools & data!`
    );
  };

  // --- Organization Handlers ---
  const handleOpenEditOrg = (org: Organization) => {
    setEditingOrgId(org.id);
    setOrgName(org.nameMr || org.nameEn);
    setOrgCode(org.code);
    setIsOrgCodeEdited(true);
    setOrgType(org.orgType);
    setOrgContactPerson(org.contactPerson || '');
    setOrgContactPhone(org.contactPhone || '');
    setOrgContactEmail(org.contactEmail || '');
    setOrgDescription(org.description || '');

    // Check if a coordinator is assigned to this org
    const existingCoord = users.find(
      (u) =>
        (u.role === 'ORG_COORDINATOR' && u.organizationCode === org.code) ||
        u.id === org.coordinatorUserId ||
        (org.coordinatorEmail && u.email.toLowerCase() === org.coordinatorEmail.toLowerCase())
    );
    if (existingCoord || org.coordinatorEmail) {
      setHasCoordinator(true);
      setSelectedProfileId(existingCoord?.id || '__NEW_MANUAL__');
      setCoordinatorName(existingCoord?.fullName || org.coordinatorUserName || org.contactPerson || '');
      setCoordinatorEmail(existingCoord?.email || org.coordinatorEmail || org.contactEmail || '');
      setCoordinatorPhone(existingCoord?.phone || org.contactPhone || '');
      setCoordinatorAuthUserId(existingCoord?.authUserId || '');
    } else {
      setHasCoordinator(false);
      setSelectedProfileId('');
      setCoordinatorName('');
      setCoordinatorEmail('');
      setCoordinatorPhone('');
      setCoordinatorAuthUserId('');
    }
    setIsAddingOrg(true);
  };

  const handleResetOrgForm = () => {
    setEditingOrgId(null);
    setOrgName('');
    setOrgCode('');
    setIsOrgCodeEdited(false);
    setOrgContactPerson('');
    setOrgContactPhone('');
    setOrgContactEmail('');
    setOrgDescription('');
    setHasCoordinator(false);
    setSelectedProfileId('');
    setCoordinatorName('');
    setCoordinatorEmail('');
    setCoordinatorPhone('');
    setCoordinatorAuthUserId('');
    setIsAddingOrg(false);
  };

  const handleRefreshProfiles = async () => {
    setIsRefreshingProfiles(true);
    try {
      await refreshProfiles();
      triggerNotify(language === 'mr' ? 'बॅकएंड प्रोफाइल रीफ्रेश झाले!' : 'Backend profiles refreshed!');
    } finally {
      setTimeout(() => setIsRefreshingProfiles(false), 500);
    }
  };

  const handleSelectProfile = (pId: string) => {
    setSelectedProfileId(pId);
    if (!pId) {
      setCoordinatorName('');
      setCoordinatorEmail('');
      setCoordinatorPhone('');
      setCoordinatorAuthUserId('');
      return;
    }
    if (pId === '__NEW_MANUAL__') {
      setCoordinatorName(orgContactPerson || '');
      setCoordinatorEmail(orgContactEmail || '');
      setCoordinatorPhone(orgContactPhone || '');
      return;
    }
    const found = users.find((u) => u.id === pId);
    if (found) {
      setCoordinatorName(found.fullName);
      setCoordinatorEmail(found.email);
      setCoordinatorPhone(found.phone || '');
      setCoordinatorAuthUserId(found.authUserId || found.id);
    }
  };

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) {
      alert(language === 'mr' ? 'कृपया संस्थेचे नाव भरा.' : 'Please enter organization name.');
      return;
    }

    const rawCode =
      orgCode.trim() ||
      generateOrgCode(
        orgName,
        organizations.filter((o) => o.id !== editingOrgId).map((o) => o.code)
      );
    const cleanCode = rawCode.toUpperCase().replace(/\s+/g, '_');
    let coordUserId: string | undefined = undefined;

    // Handle Coordinator Account Creation/Update
    if (hasCoordinator && coordinatorEmail.trim()) {
      const cName = coordinatorName.trim() || orgContactPerson.trim() || `${cleanCode} Lead`;
      const cEmail = coordinatorEmail.trim().toLowerCase();
      const cPhone = coordinatorPhone.trim() || orgContactPhone.trim();

      const matchedExistingUser =
        (selectedProfileId && selectedProfileId !== '__NEW_MANUAL__'
          ? users.find((u) => u.id === selectedProfileId)
          : undefined) ||
        users.find((u) => u.email.toLowerCase() === cEmail) ||
        users.find((u) => u.role === 'ORG_COORDINATOR' && u.organizationCode === cleanCode);

      if (matchedExistingUser) {
        const conflict = findUserAssignmentConflict(
          matchedExistingUser,
          'ORG_COORDINATOR',
          cleanCode,
          language
        );
        if (conflict) {
          alert(conflict);
          return;
        }

        const resolvedAuthId =
          coordinatorAuthUserId.trim() || matchedExistingUser.authUserId || matchedExistingUser.id;
        updateUser(matchedExistingUser.id, {
          fullName: cName,
          email: cEmail,
          phone: cPhone,
          role: 'ORG_COORDINATOR',
          authUserId: resolvedAuthId,
          organizationId: editingOrgId || matchedExistingUser.organizationId,
          organizationCode: cleanCode,
        });
        coordUserId = matchedExistingUser.id;
      } else {
        const resolvedAuthId =
          coordinatorAuthUserId.trim() ||
          `auth-coord-${cleanCode.toLowerCase()}-${Date.now().toString(36)}`;
        const newCoord = addUser({
          fullName: cName,
          email: cEmail,
          phone: cPhone,
          role: 'ORG_COORDINATOR',
          organizationCode: cleanCode,
          authUserId: resolvedAuthId,
          isActive: true,
        });
        coordUserId = newCoord.id;
      }
    }

    const orgPayload = {
      code: cleanCode,
      nameMr: orgName.trim(),
      nameEn: orgName.trim(),
      orgType,
      contactPerson: orgContactPerson.trim(),
      contactPhone: orgContactPhone.trim(),
      contactEmail: orgContactEmail.trim(),
      description: orgDescription.trim(),
      coordinatorUserId: coordUserId,
      coordinatorUserName: hasCoordinator ? (coordinatorName.trim() || orgContactPerson.trim()) : undefined,
      coordinatorEmail: hasCoordinator ? coordinatorEmail.trim() : undefined,
    };

    if (editingOrgId) {
      updateOrganization(editingOrgId, orgPayload);
      triggerNotify(language === 'mr' ? 'संस्थेची माहिती व समन्वयक खाते अद्ययावत केले!' : 'Organization & Coordinator updated successfully!');
    } else {
      addOrganization(orgPayload);
      triggerNotify(language === 'mr' ? 'नवीन संस्था व समन्वयक खाते यशस्वीरित्या जोडले!' : 'Organization & Coordinator created successfully!');
    }

    handleResetOrgForm();
  };

  // --- Field Trainer Handlers ---
  const handleOpenEditTrainer = (user: UserProfile) => {
    setEditingTrainerId(user.id);
    setSelectedTrainerProfileId('');
    setTrainerName(user.fullName);
    setTrainerPhone(user.phone || '');
    setTrainerEmail(user.email);
    setSelectedOrgCode(user.organizationCode || '');
    setSelectedTrainerFY(user.financialYear || getCurrentFinancialYear());
    setTrainerPassword(''); // Optional password reset on edit
    setShowTrainerPassword(false);
    setIsAddingTrainer(true);
  };

  const handleSelectTrainerProfile = (profileId: string) => {
    setSelectedTrainerProfileId(profileId);
    if (!profileId || profileId === '__NEW__') {
      setTrainerName('');
      setTrainerEmail('');
      setTrainerPhone('');
      setSelectedOrgCode('');
      setSelectedTrainerFY(getCurrentFinancialYear());
      return;
    }
    const found = users.find((u) => u.id === profileId);
    if (found) {
      setTrainerName(found.fullName);
      setTrainerEmail(found.email);
      setTrainerPhone(found.phone || '');
      setSelectedOrgCode(found.organizationCode || '');
      setSelectedTrainerFY(found.financialYear || getCurrentFinancialYear());
    }
  };

  const handleAssignUnassignedUserAsTrainer = (u: UserProfile) => {
    setSelectedTrainerProfileId(u.id);
    setEditingTrainerId(null);
    setTrainerName(u.fullName || u.email.split('@')[0]);
    setTrainerEmail(u.email);
    setTrainerPhone(u.phone || '');
    setSelectedOrgCode(u.organizationCode || '');
    setSelectedTrainerFY(u.financialYear || getCurrentFinancialYear());
    setTrainerPassword('');
    setShowTrainerPassword(false);
    setIsAddingTrainer(true);
  };

  const handleResetTrainerForm = () => {
    setEditingTrainerId(null);
    setSelectedTrainerProfileId('');
    setTrainerName('');
    setTrainerPhone('');
    setTrainerEmail('');
    setSelectedOrgCode('');
    setSelectedTrainerFY(getCurrentFinancialYear());
    setTrainerPassword('');
    setShowTrainerPassword(false);
    setIsSavingTrainer(false);
    setIsAddingTrainer(false);
  };

  const handleSaveTrainer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trainerName.trim() || !trainerEmail.trim()) {
      alert(language === 'mr' ? 'कृपया प्रशिक्षकाचे पूर्ण नाव आणि लॉगिन ईमेल भरा.' : 'Please enter trainer full name and email.');
      return;
    }

    const targetUserId = editingTrainerId || (selectedTrainerProfileId && selectedTrainerProfileId !== '__NEW__' ? selectedTrainerProfileId : null);
    const cleanEmail = trainerEmail.trim().toLowerCase();
    const conflictTarget = targetUserId
      ? users.find((u) => u.id === targetUserId)
      : users.find((u) => u.email.toLowerCase() === cleanEmail);

    // Block assigning an existing Coordinator, Admin, or trainer already tied to another org
    if (conflictTarget && conflictTarget.id !== editingTrainerId) {
      const conflict = findUserAssignmentConflict(
        conflictTarget,
        'FIELD_TRAINER',
        selectedOrgCode || undefined,
        language
      );
      if (conflict) {
        alert(conflict);
        return;
      }
    }

    if (!targetUserId && (!trainerPassword.trim() || trainerPassword.trim().length < 6)) {
      alert(
        language === 'mr'
          ? 'कृपया Supabase Auth साठी किमान ६ अक्षरी पासवर्ड भरा.'
          : 'Please enter a Supabase Auth password with at least 6 characters.'
      );
      return;
    }

    const assignedOrg = organizations.find((o) => o.code === selectedOrgCode);
    const chosenPassword = trainerPassword.trim();
    setIsSavingTrainer(true);

    try {
      if (targetUserId) {
        // Update user profile to FIELD_TRAINER and assign selected organization
        updateUser(targetUserId, {
          fullName: trainerName.trim(),
          phone: trainerPhone.trim(),
          email: trainerEmail.trim(),
          role: 'FIELD_TRAINER',
          organizationId: assignedOrg?.id,
          organizationCode: selectedOrgCode || undefined,
          financialYear: selectedTrainerFY,
        });

        // Update live Supabase profiles if connected
        if (apiService.isConnected()) {
          await apiService.updateProfile(targetUserId, {
            fullName: trainerName.trim(),
            phone: trainerPhone.trim(),
            role: 'FIELD_TRAINER',
            organizationId: assignedOrg?.id,
            organizationCode: selectedOrgCode || undefined,
            financialYear: selectedTrainerFY,
          });
        }

        triggerNotify(
          language === 'mr'
            ? 'प्रशिक्षकाची माहिती व भूमिका यशस्वीरीत्या अद्ययावत केली!'
            : 'Field trainer profile & role updated successfully!'
        );
      } else {
        // Register new Field Trainer in Supabase Auth & public.profiles
        let registeredUser: UserProfile | null = null;

        if (apiService.isConnected()) {
          const result = await apiService.createTrainerUser({
            fullName: trainerName.trim(),
            email: trainerEmail.trim(),
            password: chosenPassword,
            phone: trainerPhone.trim(),
            organizationId: assignedOrg?.id,
            organizationCode: selectedOrgCode || undefined,
            financialYear: selectedTrainerFY,
          });

          if (result.error && !result.user) {
            alert(result.error);
            setIsSavingTrainer(false);
            return;
          }

          if (result.user) {
            registeredUser = result.user;
            addUser(result.user);
          }
        }

        if (!registeredUser) {
          // Local / offline fallback with automatic standard UUID
          const autoUuid = crypto.randomUUID();
          addUser({
            fullName: trainerName.trim(),
            email: trainerEmail.trim(),
            phone: trainerPhone.trim(),
            role: 'FIELD_TRAINER',
            organizationId: assignedOrg?.id,
            organizationCode: selectedOrgCode || undefined,
            financialYear: selectedTrainerFY,
            authUserId: autoUuid,
            isActive: true,
          });
        }

        triggerNotify(
          language === 'mr'
            ? `प्रशिक्षक Supabase Auth मध्ये नोंदवला गेला! पासवर्ड सेव्ह झाला.`
            : `Field Trainer created in Supabase Auth successfully!`
        );
      }

      handleResetTrainerForm();
    } catch (err: any) {
      console.error('Error saving trainer:', err);
      alert(language === 'mr' ? 'प्रशिक्षक जतन करताना त्रुटी आली.' : 'Failed to save trainer profile.');
    } finally {
      setIsSavingTrainer(false);
    }
  };

  const fieldTrainers = users.filter((u) => u.role === 'FIELD_TRAINER');
  const coordinatorCandidates = getCoordinatorCandidates(users, orgCode, Boolean(editingOrgId));
  const trainerCandidates = getTrainerCandidates(users, selectedOrgCode);

  return (
    <div className="w-full max-w-[1650px] mx-auto space-y-6">
      {/* Top Banner with Button Fixed in the Top Corner (Mobile & Desktop) */}
      <div className="bg-[#233d76] rounded-2xl p-4 sm:p-6 text-white shadow-md border-b-4 border-[#dfaf27] flex flex-col space-y-3">
        {/* Top Header Row: Badge on Left, View Data Flow Button on Top Right Corner */}
        <div className="flex items-center justify-between w-full gap-2">
          <span className="text-[10px] sm:text-xs bg-[#dfaf27] text-[#233d76] uppercase tracking-wider font-extrabold px-2.5 sm:px-3 py-1 rounded-md shadow-2xs shrink-0">
            {language === 'mr' ? 'प्रशासन केंद्र' : 'Trust Administration'}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {notification && (
              <div className="bg-emerald-500 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center space-x-1 shadow-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{notification.message}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowLineageFlow(!showLineageFlow)}
              className="flex items-center space-x-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-[#1a2d57] hover:bg-[#284682] text-[#f0da9a] border border-[#dfaf27]/50 shadow-2xs cursor-pointer transition-all"
              title={language === 'mr' ? 'डेटा प्रवाह व आर्किटेक्चर पहा' : 'Toggle Data Lineage Architecture Flow'}
            >
              <Database className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#dfaf27]" />
              <span>
                {language === 'mr'
                  ? showLineageFlow
                    ? 'डेटा प्रवाह लपवा'
                    : 'डेटा प्रवाह पहा'
                  : showLineageFlow
                  ? 'Hide Data Flow'
                  : 'View Data Flow'}
              </span>
              <ChevronDown className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform ${showLineageFlow ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Title & Subtitle */}
        <div>
          <h1 className="text-lg sm:text-2xl font-bold trust-heading tracking-tight leading-snug">
            {language === 'mr' ? 'संस्था व क्षेत्र प्रशिक्षक थेट व्यवस्थापन' : 'Organizations & Trainers Governance'}
          </h1>
          <p className="text-[11px] sm:text-xs text-[#f0da9a] mt-0.5 leading-relaxed">
            {language === 'mr'
              ? '१. संस्था ➔ २. क्षेत्र प्रशिक्षक ➔ ३. शाळा ➔ ४. विद्यार्थी थेट मॅपिंग.'
              : 'Strict Data Lineage: 1. Organization ➔ 2. Field Trainers ➔ 3. School Allocations ➔ 4. Students.'}
          </p>
        </div>
      </div>

      {/* Visual Pipeline Flow Card (Explaining the 4-Step Architecture - Collapsible On-Demand) */}
      {showLineageFlow && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm transition-all animate-fadeIn">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
            <div className="flex items-center space-x-2">
              <Database className="w-4 h-4 text-[#233d76]" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                {language === 'mr' ? 'प्रणाली डेटा प्रवाह व मॅपिंग' : 'System Data Lineage Flow'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowLineageFlow(false)}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              title={language === 'mr' ? 'बंद करा' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Step 1 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start space-x-3">
              <div className="w-7 h-7 rounded-lg bg-[#233d76] text-white flex items-center justify-center font-bold text-xs shrink-0">
                1
              </div>
              <div>
                <div className="font-bold text-xs text-slate-900">
                  {language === 'mr' ? 'संस्था जोडा' : 'Add Organization'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {language === 'mr' ? 'TRUST Direct किंवा भागीदार NGO तयार करा.' : 'Create in-house or partner NGO entity.'}
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start space-x-3">
              <div className="w-7 h-7 rounded-lg bg-[#dfaf27] text-[#233d76] flex items-center justify-center font-bold text-xs shrink-0">
                2
              </div>
              <div>
                <div className="font-bold text-xs text-slate-900">
                  {language === 'mr' ? 'प्रशिक्षक व Auth प्रोफाइल' : 'Trainer & Auth Profile'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {language === 'mr' ? 'Supabase Auth युझर जोडून प्रोफाइल नियुक्त करा.' : 'Map Supabase Auth user to trainer profile.'}
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start space-x-3">
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                3
              </div>
              <div>
                <div className="font-bold text-xs text-slate-900">
                  {language === 'mr' ? 'प्रशिक्षक शाळा नोंदवतात' : 'Trainers Add Schools'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {language === 'mr' ? 'शाळा थेट प्रशिक्षक व संस्थेच्या अंतर्गत मॅप होते.' : 'Schools lock automatically under their trainer.'}
                </p>
              </div>
            </div>

            {/* Step 4 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start space-x-3">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                4
              </div>
              <div>
                <div className="font-bold text-xs text-slate-900">
                  {language === 'mr' ? 'विद्यार्थी व सत्रे' : 'Students & Sessions'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {language === 'mr' ? 'चाचण्या व २५ सत्र नोंदी आपोआप ट्रॅक होतात.' : 'Tests and 25 sessions roll up cleanly.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sub-Tabs: 3-Column Responsive Segmented Bar (Zero Horizontal Scroll, 100% Readable) */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-slate-200/80 rounded-2xl sm:hidden">
        <button
          type="button"
          onClick={() => setActiveSubTab('ORGS')}
          className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl font-bold text-center transition-all cursor-pointer ${
            activeSubTab === 'ORGS'
              ? 'bg-[#233d76] text-white shadow-xs'
              : 'text-slate-700 bg-white/70 hover:bg-white'
          }`}
        >
          <div className="flex items-center space-x-1">
            <Building2 className={`w-3.5 h-3.5 ${activeSubTab === 'ORGS' ? 'text-[#dfaf27]' : 'text-[#233d76]'}`} />
            <span className="text-[11px] leading-tight font-extrabold">
              {language === 'mr' ? '१. संस्था' : '1. Orgs'}
            </span>
          </div>
          <span className={`text-[10px] font-mono font-black mt-1 px-2 py-0.5 rounded-full ${
            activeSubTab === 'ORGS' ? 'bg-[#dfaf27] text-[#233d76]' : 'bg-slate-200 text-slate-800'
          }`}>
            {organizations.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('TRAINERS')}
          className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl font-bold text-center transition-all cursor-pointer ${
            activeSubTab === 'TRAINERS'
              ? 'bg-[#233d76] text-white shadow-xs'
              : 'text-slate-700 bg-white/70 hover:bg-white'
          }`}
        >
          <div className="flex items-center space-x-1">
            <Users className={`w-3.5 h-3.5 ${activeSubTab === 'TRAINERS' ? 'text-[#dfaf27]' : 'text-[#233d76]'}`} />
            <span className="text-[11px] leading-tight font-extrabold">
              {language === 'mr' ? '२. प्रशिक्षक' : '2. Trainers'}
            </span>
          </div>
          <span className={`text-[10px] font-mono font-black mt-1 px-2 py-0.5 rounded-full ${
            activeSubTab === 'TRAINERS' ? 'bg-[#dfaf27] text-[#233d76]' : 'bg-slate-200 text-slate-800'
          }`}>
            {fieldTrainers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ALLOCATIONS')}
          className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl font-bold text-center transition-all cursor-pointer ${
            activeSubTab === 'ALLOCATIONS'
              ? 'bg-[#233d76] text-white shadow-xs'
              : 'text-slate-700 bg-white/70 hover:bg-white'
          }`}
        >
          <div className="flex items-center space-x-1">
            <SchoolIcon className={`w-3.5 h-3.5 ${activeSubTab === 'ALLOCATIONS' ? 'text-[#dfaf27]' : 'text-[#233d76]'}`} />
            <span className="text-[11px] leading-tight font-extrabold">
              {language === 'mr' ? '३. शाळा वाटप' : '3. Schools'}
            </span>
          </div>
          <span className={`text-[10px] font-mono font-black mt-1 px-2 py-0.5 rounded-full ${
            activeSubTab === 'ALLOCATIONS' ? 'bg-[#dfaf27] text-[#233d76]' : 'bg-slate-200 text-slate-800'
          }`}>
            {schools.length}
          </span>
        </button>
      </div>

      {/* Desktop Sub Tabs: 1. Implementing Organizations, 2. Field Trainers, 3. School Allocations */}
      <div className="hidden sm:flex border-b border-slate-200 space-x-2 sm:space-x-4 overflow-x-auto pb-1">
        <button
          onClick={() => setActiveSubTab('ORGS')}
          className={`flex items-center space-x-2 pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSubTab === 'ORGS'
              ? 'border-[#233d76] text-[#233d76]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 text-[#dfaf27]" />
          <span>{language === 'mr' ? '१. संस्था व भागीदार' : '1. Implementing Organizations'}</span>
          <span className="bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded-full font-mono">
            {organizations.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('TRAINERS')}
          className={`flex items-center space-x-2 pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSubTab === 'TRAINERS'
              ? 'border-[#233d76] text-[#233d76]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-[#dfaf27]" />
          <span>{language === 'mr' ? '२. क्षेत्र प्रशिक्षक व्यवस्थापन' : '2. Field Trainers'}</span>
          <span className="bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded-full font-mono">
            {fieldTrainers.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('ALLOCATIONS')}
          className={`flex items-center space-x-2 pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSubTab === 'ALLOCATIONS'
              ? 'border-[#233d76] text-[#233d76]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <SchoolIcon className="w-4 h-4 text-[#dfaf27]" />
          <span>{language === 'mr' ? '३. शाळा व प्रशिक्षक मॅपिंग' : '3. Schools & Trainer Mapping'}</span>
          <span className="bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded-full font-mono">
            {schools.length}
          </span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: ORGANIZATIONS MANAGEMENT (FIRST IN HIERARCHY)           */}
      {/* ============================================================== */}
      {activeSubTab === 'ORGS' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-slate-900 trust-heading">
                {language === 'mr' ? 'नोंदणीकृत संस्था व भागीदार' : 'Implementing Organizations Directory'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'mr'
                  ? 'सर्व भागीदार स्वयंसेवी संस्था, संस्था कोड व प्रतिनिधींची नोंद येथे थेट करा.'
                  : 'Manage partner NGOs, unique codes, and coordination points dynamically.'}
              </p>
            </div>

            <button
              onClick={() => {
                if (isAddingOrg) {
                  handleResetOrgForm();
                } else {
                  setIsAddingOrg(true);
                }
              }}
              className="flex items-center space-x-1.5 bg-[#dfaf27] hover:bg-[#b88d18] text-[#233d76] font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>
                {isAddingOrg
                  ? language === 'mr' ? 'फॉर्म बंद करा' : 'Close Form'
                  : language === 'mr' ? 'नवीन संस्था जोडा' : 'Add Organization'}
              </span>
            </button>
          </div>

          {/* Add / Edit Org Form */}
          {isAddingOrg && (
            <form onSubmit={handleSaveOrg} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <Building2 className="w-4 h-4 text-[#233d76]" />
                  <h4 className="font-bold text-xs text-[#233d76] uppercase tracking-wider">
                    {editingOrgId
                      ? language === 'mr' ? 'संस्थेची माहिती बदला' : 'Edit Organization'
                      : language === 'mr' ? 'नवीन संस्थेची माहिती भरा' : 'Add New Organization Details'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleResetOrgForm}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                <div>
                  <label htmlFor="gov-org-name" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'संस्थेचे नाव *' : 'Organization Name *'}
                  </label>
                  <input
                    id="gov-org-name"
                    name="orgName"
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOrgName(val);
                      if (!isOrgCodeEdited && !editingOrgId) {
                        setOrgCode(
                          val.trim()
                            ? generateOrgCode(val, organizations.map((o) => o.code))
                            : ''
                        );
                      }
                    }}
                    placeholder={language === 'mr' ? 'उदा. ज्ञान प्रबोधिनी, सह्याद्री...' : 'e.g. Jnana Prabodhini, VOPA...'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                    autoFocus
                  />
                </div>

                <div>
                  <label htmlFor="gov-org-code" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'संस्था कोड (आपोआप तयार)' : 'Organization Code (Auto-generated)'}
                  </label>
                  <input
                    id="gov-org-code"
                    name="orgCode"
                    type="text"
                    value={orgCode}
                    onChange={(e) => {
                      setIsOrgCodeEdited(e.target.value.trim().length > 0);
                      setOrgCode(e.target.value.toUpperCase());
                    }}
                    placeholder={language === 'mr' ? 'नावावरून आपोआप तयार होईल...' : 'Auto-fills from name (editable)...'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono uppercase focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>

                <div>
                  <label htmlFor="gov-org-type" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'संस्थेचा प्रकार' : 'Organization Type'}
                  </label>
                  <select
                    id="gov-org-type"
                    name="orgType"
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  >
                    <option value="IN_HOUSE">{language === 'mr' ? '🏛️ थेट TRUST (अंतर्गत)' : '🏛️ In-House (TRUST Direct)'}</option>
                    <option value="PARTNER_NGO">{language === 'mr' ? '🤝 भागीदार स्वयंसेवी संस्था' : '🤝 Partner NGO'}</option>
                    <option value="ACADEMIC_INSTITUTE">{language === 'mr' ? '📘 शैक्षणिक / संशोधन संस्था' : '📘 Academic / Research Institute'}</option>
                    <option value="GOVERNMENT">{language === 'mr' ? '🏛️ शासकीय संस्था' : '🏛️ Government Body'}</option>
                    <option value="OTHER">{language === 'mr' ? '🌐 इतर संस्था' : '🌐 Other Partner'}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="gov-trainer-fy" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'नेमलेले आर्थिक वर्ष (FY) *' : 'Assigned Financial Year (FY) *'}
                  </label>
                  <select
                    id="gov-trainer-fy"
                    name="selectedTrainerFY"
                    value={selectedTrainerFY}
                    onChange={(e) => setSelectedTrainerFY(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-[#233d76] bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  >
                    {availableFinancialYears.map((fy) => (
                      <option key={fy} value={fy}>
                        FY {fy}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">
                    {language === 'mr'
                      ? 'प्रशिक्षक फक्त याच आर्थिक वर्षात माहिती भरू शकेल.'
                      : 'Trainer will be locked to this FY and cannot enter data in other years.'}
                  </p>
                </div>

                <div>
                  <label htmlFor="gov-org-contact-person" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'संपर्क प्रतिनिधी' : 'Contact Person / Lead'}
                  </label>
                  <input
                    id="gov-org-contact-person"
                    name="orgContactPerson"
                    type="text"
                    value={orgContactPerson}
                    onChange={(e) => setOrgContactPerson(e.target.value)}
                    placeholder={language === 'mr' ? 'उदा. समन्वयक नाव...' : 'e.g. Coordinator Name...'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>

                <div>
                  <label htmlFor="gov-org-contact-phone" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'मोबाईल नंबर' : 'Phone Number'}
                  </label>
                  <input
                    id="gov-org-contact-phone"
                    name="orgContactPhone"
                    type="tel"
                    value={orgContactPhone}
                    onChange={(e) => setOrgContactPhone(e.target.value)}
                    placeholder="+91 98000 00000"
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="gov-org-contact-email" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'ईमेल आयडी' : 'Email Address'}
                  </label>
                  <input
                    id="gov-org-contact-email"
                    name="orgContactEmail"
                    type="email"
                    value={orgContactEmail}
                    onChange={(e) => setOrgContactEmail(e.target.value)}
                    placeholder="contact@organization.org"
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="gov-org-description" className="font-bold text-slate-700 block mb-1 text-xs">
                  {language === 'mr' ? 'वर्णन व कार्यक्षेत्र' : 'Description & Scope'}
                </label>
                <textarea
                  id="gov-org-description"
                  name="orgDescription"
                  rows={2}
                  value={orgDescription}
                  onChange={(e) => setOrgDescription(e.target.value)}
                  placeholder={language === 'mr' ? 'उदा. कार्यक्षेत्र, उद्दिष्टे...' : 'e.g. Geographic scope, mission...'}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                />
              </div>

              {/* Assign Organization Coordinator / Lead User */}
              <div className="bg-[#233d76]/5 border border-[#233d76]/20 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <UserCheck className="w-4 h-4 text-[#233d76]" />
                    <span className="font-bold text-xs text-[#233d76] uppercase tracking-wider">
                      {language === 'mr' ? 'संस्था समन्वयक खाते नियुक्त करा' : 'Assign Coordinator Login User'}
                    </span>
                  </div>
                  <label htmlFor="gov-has-coordinator" className="flex items-center space-x-2 cursor-pointer">
                    <input
                      id="gov-has-coordinator"
                      name="hasCoordinator"
                      type="checkbox"
                      checked={hasCoordinator}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setHasCoordinator(val);
                        if (val && !coordinatorName) {
                          setCoordinatorName(orgContactPerson || '');
                          setCoordinatorEmail(orgContactEmail || '');
                          setCoordinatorPhone(orgContactPhone || '');
                        }
                      }}
                      className="w-4 h-4 accent-[#233d76] rounded cursor-pointer"
                    />
                    <span className="text-xs font-bold text-slate-700">
                      {language === 'mr' ? 'समन्वयक खाते जोडा' : 'Enable Coordinator Login'}
                    </span>
                  </label>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {language === 'mr'
                    ? 'या संस्थेसाठी स्वतंत्र समन्वयक खाते तयार करा. हा युझर लॉगिन करून त्याच्या अंतर्गत असलेले सर्व क्षेत्र प्रशिक्षक, शाळा व प्रगती ट्रॅक करू शकेल.'
                    : 'Assign a lead user to oversee this NGO. When they log in, they track all FTs, allocated schools, and sessions under this organization.'}
                </p>

                {hasCoordinator && (
                  <div className="space-y-3 pt-2 border-t border-[#233d76]/10">
                    {/* Select from existing Supabase backend users */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="gov-coord-profile-select" className="font-bold text-slate-700 block text-xs">
                          {language === 'mr'
                            ? 'बॅकएंड प्रोफाइलमधून वापरकर्ता निवडा (Supabase Profiles)'
                            : 'Select User from Backend Profiles (Supabase Auth)'}
                        </label>
                        <button
                          type="button"
                          onClick={handleRefreshProfiles}
                          className="text-[11px] text-[#233d76] hover:text-[#b88d18] flex items-center space-x-1 font-bold cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isRefreshingProfiles ? 'animate-spin text-[#dfaf27]' : ''}`} />
                          <span>{language === 'mr' ? 'बॅकएंड रीफ्रेश करा' : 'Refresh Profiles'}</span>
                        </button>
                      </div>

                      <select
                        id="gov-coord-profile-select"
                        name="selectedProfileId"
                        value={selectedProfileId}
                        onChange={(e) => handleSelectProfile(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                      >
                        <option value="">
                          {language === 'mr'
                            ? `-- नोंदणीकृत (उपलब्ध) वापरकर्ता निवडा (${coordinatorCandidates.length} उपलब्ध) --`
                            : `-- Choose an eligible backend profile (${coordinatorCandidates.length} available) --`}
                        </option>
                        {coordinatorCandidates.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.fullName} ({u.email}) — [{u.role ? u.role : (language === 'mr' ? '⏳ भूमिका बाकी' : '⏳ Unassigned')}] {u.organizationCode ? `(Org: ${u.organizationCode})` : ''}
                          </option>
                        ))}
                        <option value="__NEW_MANUAL__">
                          {language === 'mr'
                            ? '+ नवीन वापरकर्ता माहिती मॅन्युअली प्रविष्ट करा (Manual Entry)'
                            : '+ Enter details manually'}
                        </option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label htmlFor="gov-coord-name" className="font-bold text-slate-700 block mb-1">
                        {language === 'mr' ? 'समन्वयकाचे नाव *' : 'Coordinator Name *'}
                      </label>
                      <input
                        id="gov-coord-name"
                        name="coordinatorName"
                        type="text"
                        required={hasCoordinator}
                        value={coordinatorName}
                        onChange={(e) => setCoordinatorName(e.target.value)}
                        placeholder="e.g. Lead Person Name"
                        className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                      />
                    </div>

                    <div>
                      <label htmlFor="gov-coord-email" className="font-bold text-slate-700 block mb-1">
                        {language === 'mr' ? 'लॉगिन ईमेल *' : 'Login Email *'}
                      </label>
                      <input
                        id="gov-coord-email"
                        name="coordinatorEmail"
                        type="email"
                        required={hasCoordinator}
                        value={coordinatorEmail}
                        onChange={(e) => setCoordinatorEmail(e.target.value)}
                        placeholder="coordinator@org.org.in"
                        className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                      />
                    </div>

                    <div>
                      <label htmlFor="gov-coord-phone" className="font-bold text-slate-700 block mb-1">
                        {language === 'mr' ? 'फोन नंबर' : 'Phone'}
                      </label>
                      <input
                        id="gov-coord-phone"
                        name="coordinatorPhone"
                        type="tel"
                        value={coordinatorPhone}
                        onChange={(e) => setCoordinatorPhone(e.target.value)}
                        placeholder="+91 98000 00000"
                        className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                      />
                    </div>

                    <div>
                      <label htmlFor="gov-coord-auth-id" className="font-bold text-slate-700 block mb-1">
                        {language === 'mr' ? 'Supabase Auth ID (UUID)' : 'Supabase Auth UUID'}
                      </label>
                      <div className="flex space-x-1.5">
                        <input
                          id="gov-coord-auth-id"
                          name="coordinatorAuthUserId"
                          type="text"
                          value={coordinatorAuthUserId}
                          onChange={(e) => setCoordinatorAuthUserId(e.target.value)}
                          placeholder="auth-uuid..."
                          className="w-full p-2.5 rounded-xl border border-slate-200 bg-white font-mono text-[11px] focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                        />
                        <button
                          type="button"
                          onClick={() => setCoordinatorAuthUserId(`auth-coord-${(orgCode || 'org').toLowerCase()}-${Date.now().toString(36)}`)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
                          title="Generate Auto ID"
                        >
                          Auto
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleResetOrgForm}
                  className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {language === 'mr' ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 text-xs font-bold rounded-xl bg-[#233d76] hover:bg-[#1a2d57] text-white shadow-xs cursor-pointer"
                >
                  {editingOrgId
                    ? language === 'mr' ? 'बदल जतन करा' : 'Update Organization'
                    : language === 'mr' ? 'संस्था जतन करा' : 'Save Organization'}
                </button>
              </div>
            </form>
          )}

          {/* Organizations Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {organizations.length === 0 ? (
              <div className="col-span-full p-10 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                {language === 'mr'
                  ? 'अद्याप कोणतीही संस्था जोडलेली नाही. वर "+ नवीन संस्था जोडा" बटणावर क्लिक करा.'
                  : 'No organizations registered yet. Click "+ Add Organization" above.'}
              </div>
            ) : (
              organizations.map((org) => {
                const linkedSchools = schools.filter((s) => (s.organizationCode || '') === org.code);
                const linkedSchoolIds = new Set(linkedSchools.map((s) => s.id));
                const linkedStudents = students.filter((st) => linkedSchoolIds.has(st.schoolId));
                const linkedTrainers = users.filter((u) => (u.organizationCode || '') === org.code && u.role === 'FIELD_TRAINER');

                return (
                  <div
                    key={org.id}
                    className="p-5 rounded-2xl border border-slate-200 bg-white hover:border-[#dfaf27] transition-all flex flex-col justify-between shadow-2xs space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-mono font-black text-xs bg-[#233d76] text-white px-2 py-0.5 rounded">
                          {org.code}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 px-2 py-0.5 rounded">
                          {org.orgType}
                        </span>
                      </div>

                      <h4 className="font-bold text-sm text-slate-900">{formatOrgName(org, language)}</h4>
                      {language === 'mr' && org.nameEn && org.nameEn !== org.nameMr && (
                        <div className="text-[11px] text-slate-400">{org.nameEn}</div>
                      )}
                      {language === 'en' && org.nameMr && org.nameMr !== org.nameEn && (
                        <div className="text-[11px] text-slate-400">{org.nameMr}</div>
                      )}

                      {org.description && (
                        <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                          {org.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                      {org.contactPerson && (
                        <div className="text-slate-600 font-semibold flex items-center space-x-1.5">
                          <span className="text-[#dfaf27]">👤</span>
                          <span>{org.contactPerson}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1 py-1 px-2 bg-slate-50 rounded-lg text-center text-[11px] font-bold text-[#233d76]">
                        <div>
                          <div className="text-sm font-black">{linkedTrainers.length}</div>
                          <div className="text-[10px] text-slate-500">{language === 'mr' ? 'प्रशिक्षक' : 'Trainers'}</div>
                        </div>
                        <div>
                          <div className="text-sm font-black">{linkedSchools.length}</div>
                          <div className="text-[10px] text-slate-500">{language === 'mr' ? 'शाळा' : 'Schools'}</div>
                        </div>
                        <div>
                          <div className="text-sm font-black">{linkedStudents.length}</div>
                          <div className="text-[10px] text-slate-500">{language === 'mr' ? 'विद्यार्थी' : 'Students'}</div>
                        </div>
                      </div>

                      {/* Coordinator Account Info */}
                      {(() => {
                        const orgCoord = users.find(
                          (u) => u.role === 'ORG_COORDINATOR' && u.organizationCode === org.code
                        );
                        if (!orgCoord && !org.coordinatorUserName) return null;
                        return (
                          <div className="p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-100">
                            <span className="text-[11px] font-bold text-indigo-900 block truncate">
                              🏢 {language === 'mr' ? 'समन्वयक:' : 'Lead:'} {orgCoord?.fullName || org.coordinatorUserName}
                            </span>
                            <span className="text-[10px] text-indigo-600 block truncate mt-0.5">
                              {orgCoord?.email || org.coordinatorEmail}
                            </span>
                          </div>
                        );
                      })()}

                      <div className="pt-2 flex justify-end space-x-2">
                        <button
                          onClick={() => handleOpenEditOrg(org)}
                          className="text-xs text-[#233d76] hover:underline flex items-center space-x-1 cursor-pointer font-bold"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{language === 'mr' ? 'बदला' : 'Edit'}</span>
                        </button>
                        {org.code !== 'TRST_DIRECT' && (
                          <button
                            onClick={() => {
                              setDeleteTargetError(null);
                              setPendingDeleteOrg(org);
                            }}
                            className="text-xs text-rose-600 hover:underline flex items-center space-x-1 cursor-pointer font-bold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{language === 'mr' ? 'हटवा' : 'Delete'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: FIELD TRAINERS MANAGEMENT (SECOND IN HIERARCHY)         */}
      {/* ============================================================== */}
      {activeSubTab === 'TRAINERS' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-slate-900 trust-heading">
                {language === 'mr' ? 'क्षेत्र प्रशिक्षकांची यादी व प्रोफाइल मॅपिंग' : 'Field Trainers & Auth Profiles'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'mr'
                  ? 'येथे प्रशिक्षक जोडा, संस्था नियुक्त करा आणि Supabase Auth युझर मॅप करा.'
                  : 'Add field trainers, map to partner organizations, and link to Supabase Auth login accounts.'}
              </p>
            </div>

            <button
              onClick={() => {
                if (isAddingTrainer) {
                  handleResetTrainerForm();
                } else {
                  setIsAddingTrainer(true);
                }
              }}
              className="flex items-center space-x-1.5 bg-[#dfaf27] hover:bg-[#b88d18] text-[#233d76] font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4 stroke-[3]" />
              <span>
                {isAddingTrainer
                  ? language === 'mr' ? 'फॉर्म बंद करा' : 'Close Form'
                  : language === 'mr' ? 'नवीन प्रशिक्षक जोडा' : 'Add Field Trainer'}
              </span>
            </button>
          </div>

          {/* Add / Edit Trainer Form */}
          {isAddingTrainer && (
            <form onSubmit={handleSaveTrainer} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <UserPlus className="w-4 h-4 text-[#233d76]" />
                  <h4 className="font-bold text-xs text-[#233d76] uppercase tracking-wider">
                    {editingTrainerId
                      ? language === 'mr' ? 'प्रशिक्षकाची माहिती व Auth मॅपिंग बदला' : 'Edit Field Trainer Profile'
                      : language === 'mr' ? 'नवीन क्षेत्र प्रशिक्षकाची नोंदणी व Auth लिंक' : 'Register Field Trainer & Map Auth Profile'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleResetTrainerForm}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!editingTrainerId && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <label htmlFor="gov-trainer-profile-select" className="font-bold text-slate-700 block mb-1 text-[11px]">
                    {language === 'mr'
                      ? 'नोंदणीकृत प्रोफाइलमधून निवडा (उदा. भूमिका वाटप बाकी असलेला वापरकर्ता) किंवा नवीन तयार करा:'
                      : 'Select Existing Registered Profile (e.g. Pending Role User) or Create New User:'}
                  </label>
                  <select
                    id="gov-trainer-profile-select"
                    name="selectedTrainerProfileId"
                    value={selectedTrainerProfileId}
                    onChange={(e) => handleSelectTrainerProfile(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  >
                    <option value="__NEW__">
                      {language === 'mr'
                        ? `+ नवीन वापरकर्ता व पासवर्ड तयार करा (${trainerCandidates.length} उपलब्ध प्रोफाइल्स)`
                        : `+ Create New Auth User Account with Password (${trainerCandidates.length} unassigned available)`}
                    </option>
                    {trainerCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.email}) — [{language === 'mr' ? '⏳ भूमिका बाकी' : '⏳ Unassigned'}] {u.organizationCode ? `(Org: ${u.organizationCode})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                <div>
                  <label htmlFor="gov-trainer-name" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'प्रशिक्षकाचे पूर्ण नाव *' : 'Full Name *'}
                  </label>
                  <input
                    id="gov-trainer-name"
                    name="trainerName"
                    type="text"
                    required
                    value={trainerName}
                    onChange={(e) => setTrainerName(e.target.value)}
                    placeholder={language === 'mr' ? 'उदा. सचिन शिंदे...' : 'e.g. Field Trainer Name...'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                    autoFocus
                  />
                </div>

                <div>
                  <label htmlFor="gov-trainer-email" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'लॉगिन ईमेल आयडी *' : 'Login Email Address *'}
                  </label>
                  <input
                    id="gov-trainer-email"
                    name="trainerEmail"
                    type="email"
                    required
                    value={trainerEmail}
                    onChange={(e) => setTrainerEmail(e.target.value)}
                    placeholder="trainer@domain.org"
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>

                <div>
                  <label htmlFor="gov-trainer-phone" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'मोबाईल नंबर' : 'Phone Number'}
                  </label>
                  <input
                    id="gov-trainer-phone"
                    name="trainerPhone"
                    type="tel"
                    value={trainerPhone}
                    onChange={(e) => setTrainerPhone(e.target.value)}
                    placeholder="+91 98000 00000"
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  />
                </div>

                <div>
                  <label htmlFor="gov-trainer-org" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'संस्था नियुक्त करा' : 'Assign Organization'}
                  </label>
                  <select
                    id="gov-trainer-org"
                    name="selectedOrgCode"
                    value={selectedOrgCode}
                    onChange={(e) => setSelectedOrgCode(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-[#233d76] bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  >
                    <option value="">-- {language === 'mr' ? 'थेट TRUST अंतर्गत' : 'Direct TRUST (In-House)'} --</option>
                    {organizations.map((org) => (
                      <option key={org.id} value={org.code}>
                        {formatOrgName(org, language)} ({org.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="gov-trainer-fy" className="font-bold text-slate-700 block mb-1">
                    {language === 'mr' ? 'नेमलेले आर्थिक वर्ष (FY) *' : 'Assigned Financial Year (FY) *'}
                  </label>
                  <select
                    id="gov-trainer-fy"
                    name="selectedTrainerFY"
                    value={selectedTrainerFY}
                    onChange={(e) => setSelectedTrainerFY(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-[#233d76] bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                  >
                    {availableFinancialYears.map((fy) => (
                      <option key={fy} value={fy}>
                        FY {fy}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">
                    {language === 'mr'
                      ? 'प्रशिक्षक फक्त याच आर्थिक वर्षात माहिती भरू शकेल.'
                      : 'Trainer will be locked to this FY and cannot enter data in other years.'}
                  </p>
                </div>

                <div>
                  {editingTrainerId || (selectedTrainerProfileId && selectedTrainerProfileId !== '__NEW__') ? (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex flex-col space-y-1">
                      <div className="font-bold flex items-center space-x-1.5 text-blue-800">
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>{language === 'mr' ? 'नोंदणीकृत Auth खाते' : 'Registered Auth Profile'}</span>
                      </div>
                      <p className="text-[11px] text-blue-700">
                        {language === 'mr'
                          ? 'वापरकर्ता आधीच अस्तित्वात आहे. जतन केल्यावर या वापरकर्त्याला FIELD_TRAINER भूमिका आणि निवडलेली संस्था लागू होईल.'
                          : 'User already exists in Supabase. Saving will assign FIELD_TRAINER role and the chosen organization.'}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="gov-trainer-password" className="font-bold text-slate-700 block">
                          {language === 'mr' ? 'Supabase Auth पासवर्ड *' : 'Supabase Auth Password *'}
                        </label>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {language === 'mr' ? 'किमान ६ अक्षरे' : 'Min 6 chars'}
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          id="gov-trainer-password"
                          name="trainerPassword"
                          type={showTrainerPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={trainerPassword}
                          onChange={(e) => setTrainerPassword(e.target.value)}
                          placeholder={
                            language === 'mr'
                              ? 'प्रशिक्षकासाठी पासवर्ड टाका...'
                              : 'Enter Supabase Auth password...'
                          }
                          className="w-full p-2.5 pr-10 rounded-xl border border-slate-200 font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-[#233d76]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTrainerPassword(!showTrainerPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                          title={showTrainerPassword ? 'Hide password' : 'Show password'}
                        >
                          {showTrainerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {language === 'mr'
                          ? 'हा पासवर्ड थेट Supabase Auth (auth.users) मध्ये सुरक्षित साठवला जाईल. प्रशिक्षक याच पासवर्डने लॉगिन करतील.'
                          : 'This password is saved directly into Supabase Auth (auth.users). Trainer will use it to log in.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Explanatory Callout */}
              <div className="bg-[#f0da9a]/30 border border-[#dfaf27]/40 rounded-xl p-3 flex items-start space-x-2.5 text-xs text-[#233d76]">
                <KeyRound className="w-4 h-4 text-[#233d76] shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>{language === 'mr' ? 'लॉगिन अधिकार व सुरक्षितता:' : 'Access Rights & Security:'}</strong>{' '}
                  {language === 'mr'
                    ? 'जेव्हा हा प्रशिक्षक या ईमेल आणि पासवर्डने लॉगिन करेल, तेव्हा त्याला फक्त त्याच्या संस्थेच्या अंतर्गत येणाऱ्या शाळा व विद्यार्थ्यांचे संचलन दिसेल.'
                    : 'When this field trainer signs in with this login and password, they will automatically access their assigned schools and students.'}
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleResetTrainerForm}
                  disabled={isSavingTrainer}
                  className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  {language === 'mr' ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingTrainer}
                  className="px-6 py-2 text-xs font-bold rounded-xl bg-[#233d76] hover:bg-[#1a2d57] text-white shadow-xs cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
                >
                  {isSavingTrainer && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isSavingTrainer
                      ? (language === 'mr' ? 'जतन करत आहे...' : 'Saving...')
                      : editingTrainerId
                      ? (language === 'mr' ? 'बदल जतन करा' : 'Update Trainer')
                      : (language === 'mr' ? 'प्रशिक्षक व प्रोफाइल जतन करा' : 'Save Trainer & Profile')}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Pending Unassigned Users Banner */}
          {users.some((u) => !u.role) && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="text-lg">⏳</span>
                  <h4 className="font-bold text-xs text-amber-900 uppercase tracking-wider">
                    {language === 'mr'
                      ? `भूमिका वाटप बाकी असलेले वापरकर्ते (${users.filter((u) => !u.role).length})`
                      : `Registered Users Pending Role Assignment (${users.filter((u) => !u.role).length})`}
                  </h4>
                </div>
                <span className="text-[10px] bg-amber-200 text-amber-900 font-bold px-2.5 py-0.5 rounded-full border border-amber-300">
                  {language === 'mr' ? 'भूमिका देणे बाकी' : 'Unassigned'}
                </span>
              </div>
              <p className="text-xs text-amber-800 leading-relaxed">
                {language === 'mr'
                  ? 'खालील वापरकर्त्यांनी Supabase Auth मध्ये नोंदणी केली आहे परंतु अद्याप कोणतीही भूमिका (प्रशिक्षक / समन्वयक) नेमलेली नाही. खालील बटणावर क्लिक करून त्यांना थेट क्षेत्र प्रशिक्षक म्हणून नियुक्त करा.'
                  : 'The following users are registered in Supabase Auth without a role. Click the button to quickly assign them as a Field Trainer and link them to an organization.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {users
                  .filter((u) => !u.role)
                  .map((u) => (
                    <div
                      key={u.id}
                      className="bg-white p-3.5 rounded-xl border border-amber-200 flex flex-col justify-between space-y-2.5 shadow-2xs"
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900">
                          {u.fullName || u.email.split('@')[0]}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">
                          {u.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAssignUnassignedUserAsTrainer(u)}
                        className="w-full bg-[#233d76] hover:bg-[#1a2d57] text-white font-bold text-[11px] py-1.5 px-3 rounded-lg flex items-center justify-center space-x-1 cursor-pointer transition-colors shadow-2xs"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>
                          {language === 'mr'
                            ? '+ क्षेत्र प्रशिक्षक नियुक्त करा'
                            : '+ Assign as Field Trainer'}
                        </span>
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Mobile Scroll Hint */}
          <div className="text-[11px] text-slate-400 sm:hidden flex items-center space-x-1.5 px-1">
            <span className="text-slate-500 font-bold">⇄</span>
            <span>{language === 'mr' ? 'तक्ता पाहण्यासाठी आडवा स्क्रोल करा' : 'Scroll sideways to view all columns'}</span>
          </div>

          {/* Field Trainers Table */}
          <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto touch-pan-x">
            <table className="min-w-[700px] w-full text-xs">
              <thead className="bg-[#233d76] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'प्रशिक्षकाचे नाव' : 'Trainer Name'}</th>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'संस्था' : 'Organization'}</th>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'Supabase Auth प्रोफाइल' : 'Auth Profile'}</th>
                  <th className="px-4 py-3 text-center font-bold">{language === 'mr' ? 'मॅप झालेली व्याप्ती' : 'Mapped Scope'}</th>
                  <th className="px-4 py-3 text-center font-bold">{language === 'mr' ? 'कृती' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fieldTrainers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      {language === 'mr'
                        ? 'अद्याप कोणताही क्षेत्र प्रशिक्षक जोडलेला नाही. वर "+ नवीन प्रशिक्षक जोडा" बटणावर क्लिक करा.'
                        : 'No field trainers added yet. Click "+ Add Field Trainer" above.'}
                    </td>
                  </tr>
                ) : (
                  fieldTrainers.map((tr) => {
                    const trainerOrg = organizations.find((o) => o.code === tr.organizationCode);
                    const assignedSchools = getSchoolsForTrainer(tr);
                    const assignedSchoolIds = new Set(assignedSchools.map((s) => s.id));
                    const assignedStudents = students.filter((st) => assignedSchoolIds.has(st.schoolId));

                    return (
                      <tr key={tr.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-8 h-8 rounded-full bg-[#233d76]/10 text-[#233d76] flex items-center justify-center font-bold text-xs shrink-0">
                              {tr.fullName.charAt(0)}
                            </div>
                            <div>
                              <div className="text-sm font-bold text-slate-900">{tr.fullName}</div>
                              {tr.phone && <div className="text-[11px] text-slate-400">{tr.phone}</div>}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {trainerOrg ? (
                              <span className="bg-[#233d76]/10 text-[#233d76] font-bold px-2.5 py-1 rounded-md text-[11px] inline-block">
                                {formatOrgName(trainerOrg, language)}
                              </span>
                            ) : (
                              <span className="bg-amber-50 text-amber-800 font-semibold px-2 py-0.5 rounded text-[10px]">
                                {language === 'mr' ? 'थेट TRUST' : 'Direct TRUST'}
                              </span>
                            )}
                            <span className="inline-flex items-center space-x-1 bg-slate-100 text-[#233d76] border border-slate-200 font-bold px-2 py-0.5 rounded-md text-[10px]">
                              <Calendar className="w-3 h-3 text-[#dfaf27]" />
                              <span>FY {tr.financialYear || getCurrentFinancialYear()}</span>
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          <div className="font-mono text-[11px] text-[#233d76] font-bold">{tr.email}</div>
                          <div className="flex items-center space-x-1 text-[10px] text-emerald-700 mt-0.5">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>{language === 'mr' ? 'Auth प्रोफाइल जोडली' : 'Auth Profile Linked'}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex flex-col items-center">
                            <span className="font-bold text-[#233d76] text-xs">
                              {assignedSchools.length} {language === 'mr' ? 'शाळा' : 'schools'}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {assignedStudents.length} {language === 'mr' ? 'विद्यार्थी' : 'students'}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            {/* Edit */}
                            <button
                              onClick={() => handleOpenEditTrainer(tr)}
                              className="text-slate-500 hover:text-[#233d76] p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                              title={language === 'mr' ? 'बदला' : 'Edit trainer'}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            {/* Delete */}
                            <button
                              onClick={() => {
                                setDeleteTargetError(null);
                                setPendingDeleteSchool(null);
                                setPendingDeleteTrainer(tr);
                              }}
                              className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title={
                                language === 'mr'
                                  ? 'प्रशिक्षक आणि सर्व डेटा हटवा'
                                  : 'Delete trainer & all data'
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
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

      {/* ============================================================== */}
      {/* TAB 3: SCHOOL ALLOCATIONS (DIRECT ASSIGNMENT)                  */}
      {/* ============================================================== */}
      {activeSubTab === 'ALLOCATIONS' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-slate-900 trust-heading">
                {language === 'mr' ? 'नोंदणीकृत शाळा व क्षेत्र प्रशिक्षक मॅपिंग' : 'Registered Schools & Field Trainer Mapping'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'mr'
                  ? 'क्षेत्र प्रशिक्षकांनी नोंदवलेल्या शाळा थेट त्यांच्या खात्याशी मॅप केलेल्या आहेत.'
                  : 'Schools registered by field trainers are automatically and directly mapped to their respective trainer account.'}
              </p>
            </div>
          </div>

          {/* Mobile Scroll Hint */}
          <div className="text-[11px] text-slate-400 sm:hidden flex items-center space-x-1.5 px-1">
            <span className="text-slate-500 font-bold">⇄</span>
            <span>{language === 'mr' ? 'तक्ता पाहण्यासाठी आडवा स्क्रोल करा' : 'Scroll sideways to view all columns'}</span>
          </div>

          <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto touch-pan-x">
            <table className="min-w-[620px] w-full text-xs">
              <thead className="bg-[#233d76] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'शाळा / संस्था' : 'School'}</th>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'गाव / शहर' : 'Location'}</th>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'अंमलबजावणी संस्था' : 'Organization'}</th>
                  <th className="px-4 py-3 text-left font-bold">{language === 'mr' ? 'क्षेत्र प्रशिक्षक (मॅप केलेले)' : 'Mapped Field Trainer'}</th>
                  <th className="px-4 py-3 text-center font-bold">{language === 'mr' ? 'कृती' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schools.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      {language === 'mr'
                        ? 'अद्याप कोणत्याही शाळेची नोंद झालेली नाही. प्रशिक्षक जेव्हा शाळेत जाऊन नोंदणी करतील तेव्हा ती येथे दिसेल.'
                        : 'No schools registered yet. Registered field schools will appear here for allocation.'}
                    </td>
                  </tr>
                ) : (
                  schools.map((school) => {
                    const mappedTrainer =
                      fieldTrainers.find(
                        (t) =>
                          t.id === school.assignedTrainerId ||
                          (t.authUserId && t.authUserId === school.assignedTrainerId)
                      ) ||
                      fieldTrainers.find((t) => t.fullName === school.assignedTrainerName);

                    const isEditing = editingSchoolId === school.id;

                    return (
                      <tr key={school.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          <div className="flex items-center space-x-2">
                            <SchoolIcon className="w-4 h-4 text-[#dfaf27] shrink-0" />
                            <span className="truncate max-w-[180px]">{school.name}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {school.village}, {school.district}
                        </td>

                        <td className="px-4 py-3">
                          <span className="font-mono text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                            {school.organizationCode || 'TRST_DIRECT'}
                          </span>
                        </td>

                        <td className="px-4 py-3">
                          {mappedTrainer && !isEditing ? (
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center space-x-2.5">
                                <div className="w-7 h-7 rounded-full bg-[#233d76] text-[#dfaf27] flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                                  {mappedTrainer.fullName.charAt(0)}
                                </div>
                                <div>
                                  <div className="flex items-center space-x-1.5">
                                    <span className="font-bold text-slate-900 text-xs">{mappedTrainer.fullName}</span>
                                    <span className="bg-emerald-50 text-emerald-700 text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-200 shrink-0 inline-flex items-center space-x-1">
                                      <UserCheck className="w-2.5 h-2.5 text-emerald-600" />
                                      <span>{language === 'mr' ? 'थेट मॅप' : 'Directly Mapped'}</span>
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono">
                                    {mappedTrainer.email || mappedTrainer.phone || (mappedTrainer.organizationCode || 'TRST_DIRECT')}
                                  </div>
                                </div>
                              </div>

                              {fieldTrainers.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setEditingSchoolId(school.id)}
                                  className="text-[11px] font-semibold text-[#233d76] hover:text-[#dfaf27] hover:underline px-1.5 py-0.5 rounded transition-colors"
                                >
                                  {language === 'mr' ? 'बदला' : 'Change'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center space-x-1.5">
                              <select
                                id={`gov-school-trainer-${school.id}`}
                                name="assignedTrainerId"
                                aria-label={language === 'mr' ? 'प्रशिक्षक निवडा' : 'Select Field Trainer'}
                                value={school.assignedTrainerId || mappedTrainer?.id || ''}
                                onChange={(e) => {
                                  if (e.target.value) {
                                    assignTrainerToSchool(school.id, e.target.value);
                                    setEditingSchoolId(null);
                                    triggerNotify(language === 'mr' ? 'शाळा वाटप यशस्वीरीत्या बदलले!' : 'School mapping updated!');
                                  }
                                }}
                                className="p-1.5 rounded-lg border border-[#233d76] text-xs font-bold text-[#233d76] bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-[#233d76] cursor-pointer"
                              >
                                <option value="">-- {language === 'mr' ? 'प्रशिक्षक निवडा' : 'Select Field Trainer'} --</option>
                                {fieldTrainers.map((tr) => (
                                  <option key={tr.id} value={tr.id}>
                                    {tr.fullName} {tr.organizationCode ? `(${tr.organizationCode})` : ''}
                                  </option>
                                ))}
                              </select>
                              {isEditing && (
                                <button
                                  type="button"
                                  onClick={() => setEditingSchoolId(null)}
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTargetError(null);
                              setPendingDeleteTrainer(null);
                              setPendingDeleteSchool(school);
                            }}
                            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                            title={
                              language === 'mr'
                                ? 'शाळा आणि सर्व डेटा हटवा'
                                : 'Delete school & all its data'
                            }
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Cascade Delete Warning Confirmation Modal (Org, FT, or Orphaned School) */}
      {(pendingDeleteTrainer || pendingDeleteSchool || pendingDeleteOrg) && (() => {
        const orgTrainers = pendingDeleteOrg
          ? users.filter(
              (u) =>
                u.role !== 'TRUST_ADMIN' &&
                (u.organizationId === pendingDeleteOrg.id ||
                  (pendingDeleteOrg.code &&
                    u.organizationCode?.toUpperCase() === pendingDeleteOrg.code.toUpperCase()))
            )
          : [];
        const orgTrainerIds = new Set<string>();
        orgTrainers.forEach((t) => {
          orgTrainerIds.add(t.id);
          if (t.authUserId) orgTrainerIds.add(t.authUserId);
        });

        const targetSchools = pendingDeleteOrg
          ? schools.filter(
              (s) =>
                s.organizationId === pendingDeleteOrg.id ||
                (pendingDeleteOrg.code &&
                  s.organizationCode?.toUpperCase() === pendingDeleteOrg.code.toUpperCase()) ||
                (s.assignedTrainerId && orgTrainerIds.has(s.assignedTrainerId))
            )
          : pendingDeleteTrainer
          ? getSchoolsForTrainer(pendingDeleteTrainer)
          : pendingDeleteSchool
          ? [pendingDeleteSchool]
          : [];
        const counts = getImpactCountsForSchools(targetSchools);
        const isOrgDelete = Boolean(pendingDeleteOrg);
        const isTrainerDelete = Boolean(pendingDeleteTrainer);
        const targetLabel = pendingDeleteOrg
          ? pendingDeleteOrg.nameMr
          : pendingDeleteTrainer
          ? pendingDeleteTrainer.fullName
          : pendingDeleteSchool?.name || '';

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 overflow-hidden animate-fadeIn">
              <div className="bg-rose-600 px-5 py-4 text-white flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-200 shrink-0" />
                  <h3 className="font-bold text-base">
                    {language === 'mr'
                      ? 'कायमस्वरूपी डेटा हटवण्याची चेतावणी'
                      : 'Permanent Cascade Delete Warning'}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isDeletingTarget}
                  onClick={() => {
                    setPendingDeleteTrainer(null);
                    setPendingDeleteSchool(null);
                    setPendingDeleteOrg(null);
                    setDeleteTargetError(null);
                  }}
                  className="text-rose-100 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <p className="text-sm text-slate-700 leading-relaxed">
                  {isOrgDelete ? (
                    language === 'mr' ? (
                      <>
                        संस्था <strong className="text-slate-900">{targetLabel}</strong> हटवल्यास तिच्याशी संबंधित{' '}
                        <strong className="text-rose-700">
                          सर्व Field Trainers, शाळा, विद्यार्थी, पूर्व/उत्तर चाचण्या, सत्र नोंदी, फोटो व कागदपत्रे
                        </strong>{' '}
                        डेटाबेसमधून कायमची हटवली जातील. ही कृती पूर्ववत करता येणार नाही.
                      </>
                    ) : (
                      <>
                        Deleting organization <strong className="text-slate-900">{targetLabel}</strong> will{' '}
                        <strong className="text-rose-700">
                          permanently delete all related Field Trainers, Schools, Students, Pre/Post assessments, session logs, photos, documents, and bundle audits
                        </strong>{' '}
                        linked to it. This cannot be undone.
                      </>
                    )
                  ) : isTrainerDelete ? (
                    language === 'mr' ? (
                      <>
                        प्रशिक्षक <strong className="text-slate-900">{targetLabel}</strong> यांना हटवल्यास त्यांनी भरलेला{' '}
                        <strong className="text-rose-700">सर्व डेटा (शाळा, विद्यार्थी, पूर्व/उत्तर चाचण्या, सत्र नोंदी व फोटो)</strong>{' '}
                        डेटाबेसमधून कायमचा हटवला जाईल. ही कृती पूर्ववत करता येणार नाही.
                      </>
                    ) : (
                      <>
                        Deleting Field Trainer <strong className="text-slate-900">{targetLabel}</strong> will{' '}
                        <strong className="text-rose-700">permanently delete all data filled by this FT</strong>{' '}
                        (schools, students, Pre/Post assessments, session logs, photos, and bundle audits). This cannot be undone.
                      </>
                    )
                  ) : language === 'mr' ? (
                    <>
                      शाळा <strong className="text-slate-900">{targetLabel}</strong> हटवल्यास त्यातील{' '}
                      <strong className="text-rose-700">सर्व विद्यार्थी, चाचण्या आणि सत्र नोंदी</strong>{' '}
                      डेटाबेसमधून कायमच्या हटवल्या जातील.
                    </>
                  ) : (
                    <>
                      Deleting school <strong className="text-slate-900">{targetLabel}</strong> will{' '}
                      <strong className="text-rose-700">permanently delete all enrolled students, Pre/Post tests, session logs, and audits</strong>{' '}
                      under this school.
                    </>
                  )}
                </p>

                <div
                  className={`grid ${
                    isOrgDelete ? 'grid-cols-4' : 'grid-cols-3'
                  } gap-2.5 bg-rose-50/70 border border-rose-200 rounded-xl p-3 text-center`}
                >
                  {isOrgDelete && (
                    <div>
                      <div className="text-lg font-black text-rose-700">{orgTrainers.length}</div>
                      <div className="text-[11px] font-bold text-slate-600">
                        {language === 'mr' ? 'प्रशिक्षक' : 'Trainers'}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-lg font-black text-rose-700">{counts.schoolCount}</div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'शाळा' : 'Schools'}
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-black text-rose-700">{counts.studentCount}</div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'विद्यार्थी' : 'Students'}
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-black text-rose-700">
                      {counts.testCount + counts.logCount}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600">
                      {language === 'mr' ? 'चाचण्या व सत्रे' : 'Tests & Logs'}
                    </div>
                  </div>
                </div>

                {targetSchools.length > 0 && (isTrainerDelete || isOrgDelete) && (
                  <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-28 overflow-y-auto">
                    <span className="font-bold text-slate-800 block mb-1">
                      {language === 'mr' ? 'हटवल्या जाणाऱ्या शाळा:' : 'Affected Schools:'}
                    </span>
                    <ul className="list-disc list-inside space-y-0.5">
                      {targetSchools.map((s) => (
                        <li key={s.id} className="truncate">
                          {s.name} ({s.financialYear || '2026-27'})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {deleteTargetError && (
                  <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 text-xs font-bold">
                    {deleteTargetError}
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isDeletingTarget}
                    onClick={() => {
                      setPendingDeleteTrainer(null);
                      setPendingDeleteSchool(null);
                      setPendingDeleteOrg(null);
                      setDeleteTargetError(null);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    {language === 'mr' ? 'रद्द करा' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingTarget}
                    onClick={
                      isOrgDelete
                        ? handleConfirmDeleteOrg
                        : isTrainerDelete
                        ? handleConfirmDeleteTrainer
                        : handleConfirmDeleteSchool
                    }
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {isDeletingTarget
                        ? language === 'mr'
                          ? 'हटवत आहे...'
                          : 'Deleting...'
                        : isOrgDelete
                        ? language === 'mr'
                          ? 'संस्था व सर्व डेटा हटवा'
                          : 'Delete Org & All Data'
                        : isTrainerDelete
                        ? language === 'mr'
                          ? 'प्रशिक्षक व सर्व डेटा हटवा'
                          : 'Delete FT & All Data'
                        : language === 'mr'
                        ? 'शाळा व सर्व डेटा हटवा'
                        : 'Delete School & All Data'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ActionToast
        message={notification?.message || null}
        flashKey={toastKey}
        onDismiss={() => setNotification(null)}
      />
    </div>
  );
};
