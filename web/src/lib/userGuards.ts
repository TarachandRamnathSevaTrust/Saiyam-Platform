import { UserProfile } from '@saiyam/shared';

/**
 * Return users eligible to be assigned as an Organization Coordinator.
 * Prevents hijacking Trust Admins, Field Trainers, or Coordinators of other orgs.
 */
export const getCoordinatorCandidates = (
  users: UserProfile[],
  targetOrgCode?: string,
  isEditingOrg: boolean = false
): UserProfile[] => {
  const cleanCode = targetOrgCode?.trim().toUpperCase();
  return users.filter((u) => {
    if (!u.role) {
      return !u.organizationCode || (Boolean(cleanCode) && u.organizationCode === cleanCode);
    }
    if (isEditingOrg && cleanCode && u.role === 'ORG_COORDINATOR' && u.organizationCode === cleanCode) {
      return true;
    }
    return false;
  });
};

/**
 * Return users eligible to be assigned as a new Field Trainer.
 * Only unassigned backend profiles (no role yet) with no conflicting organization are shown.
 */
export const getTrainerCandidates = (
  users: UserProfile[],
  targetOrgCode?: string
): UserProfile[] => {
  const cleanCode = targetOrgCode?.trim().toUpperCase();
  return users.filter((u) => {
    if (u.role) return false;
    return !u.organizationCode || !cleanCode || u.organizationCode === cleanCode;
  });
};

/**
 * Validate whether an existing user can be assigned to the target role & organization.
 * Returns a localized error message if a conflict exists, or null if assignment is safe.
 */
export const findUserAssignmentConflict = (
  user: UserProfile | undefined,
  intendedRole: 'ORG_COORDINATOR' | 'FIELD_TRAINER',
  targetOrgCode: string | undefined,
  language: 'mr' | 'en'
): string | null => {
  if (!user) return null;

  const cleanTargetOrg = targetOrgCode?.trim().toUpperCase();
  const userOrg = user.organizationCode?.trim().toUpperCase();

  if (user.role === 'TRUST_ADMIN') {
    return language === 'mr'
      ? `वापरकर्ता ${user.email} हा आधीच TRUST_ADMIN आहे. त्याची भूमिका बदलता येत नाही.`
      : `User ${user.email} is already a TRUST_ADMIN and cannot be reassigned.`;
  }

  if (intendedRole === 'ORG_COORDINATOR') {
    if (user.role === 'FIELD_TRAINER' || user.role === 'HEAD_TRAINER') {
      return language === 'mr'
        ? `वापरकर्ता ${user.email} हा आधीच क्षेत्र प्रशिक्षक (${userOrg || 'TRST'}) म्हणून नेमलेला आहे. त्याला दुसऱ्या संस्थेचा समन्वयक करता येत नाही.`
        : `User ${user.email} is already assigned as a Field Trainer (${userOrg || 'TRST'}) and cannot be reassigned as Organization Coordinator.`;
    }
    if (user.role === 'ORG_COORDINATOR' && userOrg && userOrg !== cleanTargetOrg) {
      return language === 'mr'
        ? `वापरकर्ता ${user.email} हा आधीच "${userOrg}" संस्थेचा समन्वयक आहे. त्याला दुसऱ्या संस्थेला जोडता येत नाही.`
        : `User ${user.email} is already the Coordinator for "${userOrg}" and cannot be reassigned to another organization.`;
    }
  }

  if (intendedRole === 'FIELD_TRAINER') {
    if (user.role === 'ORG_COORDINATOR') {
      return language === 'mr'
        ? `वापरकर्ता ${user.email} हा आधीच "${userOrg || ''}" संस्थेचा समन्वयक (ORG_COORDINATOR) आहे. त्याला क्षेत्र प्रशिक्षक म्हणून पुन्हा नेमता येत नाही.`
        : `User ${user.email} is already an Organization Coordinator (${userOrg || 'Org'}) and cannot be reassigned as a Field Trainer.`;
    }
    if (user.role === 'FIELD_TRAINER' && userOrg && (!cleanTargetOrg || userOrg !== cleanTargetOrg)) {
      return language === 'mr'
        ? `वापरकर्ता ${user.email} हा आधीच "${userOrg}" संस्थेचा क्षेत्र प्रशिक्षक आहे.`
        : `User ${user.email} is already assigned as a Field Trainer in "${userOrg}".`;
    }
  }

  return null;
};
