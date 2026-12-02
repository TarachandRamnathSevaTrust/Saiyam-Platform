/**
 * Saiyam Platform - Language & Entity Presentation Formatters
 * Ensures complete bilingual fidelity across English & Marathi UI modes.
 */

/**
 * Format Organization names based on active language.
 * Ensures TRST Direct and partner NGOs always render in the appropriate script.
 */
export const formatOrgName = (
  org: { code?: string; nameMr?: string; nameEn?: string } | null | undefined,
  language: 'mr' | 'en'
): string => {
  if (!org) return '';
  if (org.code === 'TRST_DIRECT' || org.code === 'TRST') {
    return language === 'mr'
      ? (org.nameMr || 'ताराचंद रामनाथ सेवा ट्रस्ट (थेट)')
      : 'Tarachand Ramnath Seva Trust (Direct)';
  }
  if (language === 'mr') {
    return org.nameMr || org.nameEn || org.code || '';
  }
  // English: prefer English name if available and does not contain Devanagari script
  if (org.nameEn && !/[\u0900-\u097F]/.test(org.nameEn)) {
    return org.nameEn;
  }
  return org.nameEn || org.nameMr || org.code || '';
};

/**
 * Format Gender based on active language.
 */
export const formatGender = (
  gender: string | undefined,
  language: 'mr' | 'en'
): string => {
  if (gender === 'FEMALE') return language === 'mr' ? 'मुलगी' : 'Female';
  if (gender === 'MALE') return language === 'mr' ? 'मुलगा' : 'Male';
  return gender || '—';
};

/**
 * Format Assessment Status based on active language.
 */
export const formatAssessmentStatus = (
  status: string | undefined,
  language: 'mr' | 'en'
): string => {
  if (status === 'ALL_COMPLETED') return language === 'mr' ? 'पूर्ण' : 'Completed';
  if (status === 'PRE_COMPLETED') return language === 'mr' ? 'Pre पूर्ण' : 'Pre Done';
  if (status === 'POST_COMPLETED' || status === 'POST_ONLY') return language === 'mr' ? 'Post पूर्ण' : 'Post Done';
  return language === 'mr' ? 'बाकी' : 'Pending';
};

/**
 * Generate a clean, unique uppercase Organization Code from an organization's name.
 */
export const generateOrgCode = (
  orgName: string,
  existingCodes: string[] = []
): string => {
  const words = orgName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let base = '';
  if (words.length === 0) {
    base = 'ORG';
  } else if (words.length === 1) {
    base = words[0].slice(0, 14);
  } else {
    const joined = words.join('_');
    base = joined.length <= 16 ? joined : words.map((w) => w[0]).join('').slice(0, 8);
  }

  const upperExisting = new Set(existingCodes.map((c) => c.toUpperCase()));
  if (!upperExisting.has(base)) return base;

  let counter = 2;
  while (upperExisting.has(`${base}_${counter}`)) {
    counter++;
  }
  return `${base}_${counter}`;
};

/**
 * Compute the current Indian Financial Year (April 1 to March 31), e.g. '2026-27'.
 */
export const getCurrentFinancialYear = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0 = Jan, 3 = Apr
  const startYear = month >= 3 ? year : year - 1;
  const endYearShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endYearShort}`;
};

/**
 * Build sorted list of available Financial Years (newest first),
 * always including the current FY and baseline FY 2025-26.
 */
export const getAvailableFinancialYears = (
  recordYears: (string | undefined)[] = []
): string[] => {
  const years = new Set<string>([getCurrentFinancialYear(), '2025-26']);
  for (const fy of recordYears) {
    if (fy && fy !== 'ALL') {
      years.add(fy);
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
};

/**
 * Check whether a record matches the active Financial Year filter ('ALL' or 'YYYY-YY').
 */
export const matchesFinancialYear = (
  recordFY: string | undefined,
  selectedFY: string
): boolean => {
  if (selectedFY === 'ALL') return true;
  return !recordFY || recordFY === selectedFY;
};
