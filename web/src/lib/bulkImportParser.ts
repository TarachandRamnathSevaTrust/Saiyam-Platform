import * as XLSX from 'xlsx';
import type { Gender, PaperType } from '@saiyam/shared';
import { normalizeOrgCode } from './security.ts';

export interface ParsedBulkSchool {
  rowNumber: number;
  trainerEmail?: string;
  name: string;
  village: string;
  taluka: string;
  district: string;
  pinCode: string;
  programStartDate: string;
  representativeName: string;
  representativeContact: string;
}

export interface ParsedBulkSession {
  rowNumber: number;
  trainerEmail?: string;
  schoolName: string;
  taluka: string;
  standard: string;
  division: string;
  sessionNumber: number;
  conductedDate: string;
  durationMinutes: number;
  girlsPresent: number;
  boysPresent: number;
  totalAttendance: number;
  toolsUsed?: string;
  specialNotes?: string;
}

export interface ParsedQuestionResponse {
  questionNumber: number;
  selectedOptionCode: string;
}

export interface ParsedAssessmentInput {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  scorePercentage: number;
  completedDate?: string;
  questionResponses?: ParsedQuestionResponse[];
}

export interface ParsedPaperAssessment {
  paperType: PaperType;
  pre?: ParsedAssessmentInput;
  post?: ParsedAssessmentInput;
}

export interface ParsedBulkStudentPrePost {
  rowNumber: number;
  trainerEmail?: string;
  schoolName: string;
  village?: string;
  taluka: string;
  district?: string;
  standard: string;
  division: string;
  bundleSequenceNo: number;
  fullName: string;
  gender: Gender;
  assessments: ParsedPaperAssessment[];
}

export interface BulkParseResult {
  schools: ParsedBulkSchool[];
  sessions: ParsedBulkSession[];
  students: ParsedBulkStudentPrePost[];
  errors: string[];
  warnings: string[];
}

const normalizeHeader = (key: string): string =>
  key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const normalizeText = (val: unknown): string => String(val ?? '').trim();

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const MARATHI_DIVISIONS: Record<string, string> = {
  अ: 'A',
  ब: 'B',
  क: 'C',
  ड: 'D',
  इ: 'E',
  ई: 'F',
  फ: 'F',
};

const toAsciiDigits = (str: string): string =>
  str.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);

const normalizeStandard = (val: unknown): string => {
  const ascii = toAsciiDigits(normalizeText(val));
  const numMatch = ascii.match(/(\d{1,2})/);
  return numMatch ? numMatch[1] : ascii;
};

const normalizeDivision = (val: unknown): string => {
  const raw = normalizeText(val);
  if (!raw) return 'A';
  if (MARATHI_DIVISIONS[raw]) return MARATHI_DIVISIONS[raw];
  return raw.toUpperCase();
};

/**
 * Strips leading class/division prefixes from school names (e.g. "८ वी ब नारायणराव सणस विद्यालय" -> "नारायणराव सणस विद्यालय")
 * so multiple divisions of the same school merge under one school record.
 */
export const cleanSchoolName = (rawVal: unknown): string => {
  const raw = normalizeText(rawVal);
  if (!raw) return '';
  const stripped = raw
    .replace(
      /^(?:class\s*)?[०-९\d]{1,2}\s*(?:वी|th|st|nd|rd)?(?:\s*[-–—/]?\s*(?:[अ-ह]|[A-Za-z]))?\s*[-–—:]*\s+/i,
      ''
    )
    .trim();
  return stripped.length >= 3 ? stripped : raw;
};

export const normalizeLookupKey = (name: string, taluka?: string): string => {
  const cleanName = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanTaluka = (taluka || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return cleanTaluka ? `${cleanName}::${cleanTaluka}` : cleanName;
};

/**
 * Parses either separate standard/division OR shorthand like "8A", "8-A", "9 B".
 */
const parseClassAndDivision = (
  standardRaw: unknown,
  divisionRaw: unknown,
  classCombinedRaw: unknown
): { standard: string; division: string } => {
  const explicitStd = normalizeStandard(standardRaw);
  const explicitDiv = normalizeDivision(divisionRaw);
  if (explicitStd) {
    return { standard: explicitStd, division: explicitDiv || 'A' };
  }

  const combined = toAsciiDigits(normalizeText(classCombinedRaw));
  if (!combined) return { standard: '', division: 'A' };

  const match = combined.match(/^(\d{1,2})\s*[-_/ ]?\s*([^\d\s]+)?$/);
  if (match) {
    return {
      standard: match[1],
      division: match[2] ? normalizeDivision(match[2]) : explicitDiv || 'A',
    };
  }
  return { standard: combined, division: explicitDiv || 'A' };
};

const parseExcelDate = (val: unknown, fallbackDate: string): string => {
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const str = normalizeText(val);
  if (!str) return fallbackDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const ddmmyyyy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsedDate = new Date(str);
  if (!Number.isNaN(parsedDate.getTime())) {
    return parsedDate.toISOString().split('T')[0];
  }
  return fallbackDate;
};

const parseGender = (val: unknown): Gender | null => {
  const clean = normalizeText(val).toUpperCase();
  if (clean === 'MALE' || clean === 'M' || clean === 'B' || clean === 'BOY' || clean === 'BOYS') return 'MALE';
  if (clean === 'FEMALE' || clean === 'F' || clean === 'G' || clean === 'GIRL' || clean === 'GIRLS') return 'FEMALE';
  if (clean === 'OTHER' || clean === 'O') return 'OTHER';
  return null;
};

const parsePaperType = (val: unknown): PaperType | null => {
  const raw = normalizeText(val);
  const clean = raw.toUpperCase();
  if (clean === 'MKMH' || clean === 'MMAT' || clean === 'MMET' || clean === 'ERT') {
    return clean === 'MMET' ? 'ERT' : (clean as PaperType);
  }
  if (raw.includes('स्व-भावना') || raw.includes('भावना नियमन') || clean.includes('EMOTION')) {
    return 'ERT';
  }
  if (raw.includes('किशोरावस्था') || raw.includes('मैत्री') || clean.includes('ADOLESC')) {
    return 'MKMH';
  }
  if (raw.includes('माझी मते') || raw.includes('मते') || clean.includes('ATTITUDE') || clean.includes('OPINION')) {
    return 'MMAT';
  }
  return null;
};

const parseOptionCode = (paperType: PaperType, val: unknown): string | null => {
  const raw = normalizeText(val).replace(/[-–—]/g, 'ऱ').trim();
  const clean = normalizeText(val).toUpperCase();
  if (!clean) return null;

  if (paperType === 'MKMH') {
    if (clean === 'CORRECT' || clean === 'C' || clean === '1' || clean === 'YES' || clean === 'TRUE' || clean === 'बरोबर') {
      return 'CORRECT';
    }
    if (clean === 'WRONG' || clean === 'W' || clean === '0' || clean === 'NO' || clean === 'FALSE' || clean === 'चूक') {
      return 'WRONG';
    }
    if (clean === 'DONT_KNOW' || clean === 'DK' || clean === '?' || clean === 'DONT KNOW' || clean === 'माहीत नाही' || clean === 'माहित नाही') {
      return 'DONT_KNOW';
    }
    return null;
  }

  if (paperType === 'MMAT') {
    if (clean === 'CORRECT' || clean === 'C' || clean === '1' || clean === 'YES' || clean === 'TRUE' || clean === 'बरोबर') {
      return 'CORRECT';
    }
    if (clean === 'WRONG' || clean === 'W' || clean === '0' || clean === 'NO' || clean === 'FALSE' || clean === 'चूक') {
      return 'WRONG';
    }
    if (clean === 'CANNOT_SAY' || clean === 'CS' || clean === '?' || clean === 'CANNOT SAY' || clean === 'सांगता येत नाही') {
      return 'CANNOT_SAY';
    }
    return null;
  }

  // ERT (handles 'ब-याच वेळा', 'बऱ्याच वेळा', etc.)
  if (clean === 'ALWAYS' || clean === 'A' || clean === '3' || clean === 'नेहमी') return 'ALWAYS';
  if (clean === 'OFTEN' || clean === 'O' || clean === '2' || clean === 'बऱ्याच वेळा' || clean === 'ब-याच वेळा' || raw.includes('बऱ्याच') || clean.includes('ब-याच')) {
    return 'OFTEN';
  }
  if (clean === 'SOMETIMES' || clean === 'S' || clean === '1' || clean === 'कधी कधी') return 'SOMETIMES';
  if (clean === 'NEVER' || clean === 'N' || clean === '0' || clean === 'कधीच नाही') return 'NEVER';
  return null;
};

const toOptionalNumber = (val: unknown): number | undefined => {
  const str = normalizeText(val).replace(/%$/, '');
  if (!str) return undefined;
  const num = Number(str);
  return Number.isFinite(num) ? num : undefined;
};

const buildAssessmentInput = (
  paperType: PaperType,
  totalQRaw: unknown,
  answeredRaw: unknown,
  correctRaw: unknown,
  scorePctRaw: unknown,
  dateRaw?: unknown
): ParsedAssessmentInput | undefined => {
  const totalQ = toOptionalNumber(totalQRaw);
  const answered = toOptionalNumber(answeredRaw);
  const correct = toOptionalNumber(correctRaw);
  const scorePct = toOptionalNumber(scorePctRaw);

  if (
    totalQ === undefined &&
    answered === undefined &&
    correct === undefined &&
    scorePct === undefined
  ) {
    return undefined;
  }

  const defaultTotal = paperType === 'ERT' ? 25 : 35;
  const resolvedTotal = Math.max(1, Math.round(totalQ ?? defaultTotal));
  const clampedPct =
    scorePct !== undefined
      ? Math.max(0, Math.min(100, Number(scorePct.toFixed(2))))
      : undefined;
  const resolvedCorrect =
    correct !== undefined
      ? Math.max(0, Math.round(correct))
      : clampedPct !== undefined
      ? Math.round((clampedPct / 100) * resolvedTotal)
      : 0;
  const resolvedAnswered = Math.max(
    resolvedCorrect,
    Math.min(resolvedTotal, Math.round(answered ?? resolvedTotal))
  );
  const finalPct =
    clampedPct !== undefined
      ? clampedPct
      : Number(((resolvedCorrect / resolvedTotal) * 100).toFixed(2));

  return {
    totalQuestions: resolvedTotal,
    answeredCount: resolvedAnswered,
    correctCount: resolvedCorrect,
    scorePercentage: Math.max(0, Math.min(100, finalPct)),
    completedDate: normalizeText(dateRaw) ? parseExcelDate(dateRaw, '') : undefined,
  };
};

const extractQuestionResponsesForRow = (
  row: Record<string, unknown>
): Map<string, ParsedQuestionResponse[]> => {
  const map = new Map<string, ParsedQuestionResponse[]>();
  const paperAliasToType: Record<string, PaperType> = {
    p1: 'MKMH',
    paper1: 'MKMH',
    paper_1: 'MKMH',
    mkmh: 'MKMH',
    p2: 'MMAT',
    paper2: 'MMAT',
    paper_2: 'MMAT',
    mmat: 'MMAT',
    p3: 'ERT',
    paper3: 'ERT',
    paper_3: 'ERT',
    ert: 'ERT',
  };

  Object.entries(row).forEach(([header, rawVal]) => {
    const match = header.match(/^(pre|post)_(p[123]|paper_?[123]|mkmh|mmat|ert)_q(\d+)(?:_ans)?$/);
    if (!match) return;
    const phase = match[1].toUpperCase() as 'PRE' | 'POST';
    const paperType = paperAliasToType[match[2]];
    const questionNumber = Number(match[3]);
    if (!paperType || !Number.isInteger(questionNumber) || questionNumber < 1) return;

    const optionCode = parseOptionCode(paperType, rawVal);
    if (!optionCode) return;

    const key = `${paperType}::${phase}`;
    const existing = map.get(key) || [];
    existing.push({ questionNumber, selectedOptionCode: optionCode });
    map.set(key, existing);
  });

  return map;
};

const normalizeRows = (sheet: XLSX.WorkSheet): Record<string, unknown>[] => {
  // Read as 2D array first so we can auto-detect header row (e.g. Row 1 blank, Row 2 headers)
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (matrix.length === 0) return [];

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 5); i++) {
    const cells = (matrix[i] || []).map((c) => normalizeHeader(String(c ?? '')));
    if (
      cells.some(
        (c) =>
          c === 'school_name' ||
          c === 'student' ||
          c === 'student_name' ||
          c === 'full_name' ||
          c === 'ans1'
      )
    ) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = (matrix[headerRowIdx] || []).map((h) => normalizeHeader(String(h ?? '')));
  const results: Record<string, unknown>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    if (rowArr.every((cell) => normalizeText(cell) === '')) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, colIdx) => {
      if (h) obj[h] = rowArr[colIdx] ?? '';
    });
    results.push(obj);
  }
  return results;
};

export function downloadBulkUploadTemplate(
  orgCode: string,
  financialYear: string,
  trainerName?: string,
  includeTrainerEmailColumn?: boolean,
  paperCounts: { MKMH: number; MMAT: number; ERT: number } = { MKMH: 35, MMAT: 35, ERT: 25 }
): void {
  const wb = XLSX.utils.book_new();

  // Primary 1-Sheet Format: All Schools + Divisions + Students + Pre/Post Paper 1/2/3 Q1..QN
  const sampleRow: Record<string, unknown> = {};
  if (includeTrainerEmailColumn) {
    sampleRow.trainer_email = 'trainer@org.in';
  }
  Object.assign(sampleRow, {
    school_name: 'Nav Maharashtra Vidyalay',
    village: 'Pune',
    taluka: 'Pune',
    district: 'Pune',
    standard: '8',
    division: 'A',
    student_name: 'Aarav Sharma',
    gender: 'M',
  });

  const addPaperQCols = (prefix: string, count: number, sampleVal: string) => {
    for (let q = 1; q <= count; q++) {
      sampleRow[`${prefix}_q${q}`] = q <= 2 ? sampleVal : '';
    }
  };

  addPaperQCols('pre_mkmh', paperCounts.MKMH, 'C');
  addPaperQCols('pre_mmat', paperCounts.MMAT, 'C');
  addPaperQCols('pre_ert', paperCounts.ERT, 'A');
  addPaperQCols('post_mkmh', paperCounts.MKMH, 'C');
  addPaperQCols('post_mmat', paperCounts.MMAT, 'C');
  addPaperQCols('post_ert', paperCounts.ERT, 'A');

  const guideRows = [
    { Field: 'pre_mkmh_q1..qN / post_mkmh_q1..qN (MKMH)', Valid_Values: 'C (or CORRECT), W (or WRONG), DK (or DONT_KNOW), or blank' },
    { Field: 'pre_mmat_q1..qN / post_mmat_q1..qN (MMAT)', Valid_Values: 'C (or CORRECT), W (or WRONG), CS (or CANNOT_SAY), or blank' },
    { Field: 'pre_ert_q1..qN / post_ert_q1..qN (ERT)', Valid_Values: 'A (ALWAYS), O (OFTEN), S (SOMETIMES), N (NEVER), or blank' },
    { Field: 'gender', Valid_Values: 'M (or MALE), F (or FEMALE), OTHER' },
    { Field: 'Multiple Schools / Divisions', Valid_Values: 'Simply write the next school_name / division on the next rows in the same sheet.' },
  ];

  const sessionSample: Record<string, unknown> = {
    school_name: 'Nav Maharashtra Vidyalay',
    standard: '8',
    division: 'A',
    session_number: 1,
    conducted_date: '2026-07-20',
    girls_present: 22,
    boys_present: 25,
    tools_used: 'Activity Cards, Chart',
    special_notes: 'Introductory session',
  };

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([sampleRow]),
    'Students_PrePost'
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([sessionSample]), 'Sessions');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(guideRows), 'Answer_Codes_Guide');

  const safeOrg = normalizeOrgCode(orgCode) || 'ORG';
  const safeTrainer = trainerName
    ? `_${trainerName.trim().replace(/[^a-zA-Z0-9]+/g, '_')}`
    : '';
  XLSX.writeFile(wb, `SAIYAM_Bulk_Template_${safeOrg}_${financialYear}${safeTrainer}.xlsx`);
}

export function parseBulkUploadWorkbook(
  arrayBuffer: ArrayBuffer,
  defaultPaperType?: PaperType
): BulkParseResult {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const errors: string[] = [];
  const warnings: string[] = [];
  const schools: ParsedBulkSchool[] = [];
  const sessions: ParsedBulkSession[] = [];
  const students: ParsedBulkStudentPrePost[] = [];
  const today = new Date().toISOString().split('T')[0];

  const findSheet = (candidates: string[]): XLSX.WorkSheet | undefined => {
    const matchedName = wb.SheetNames.find((name) =>
      candidates.some((c) => name.trim().toLowerCase() === c.toLowerCase())
    );
    return matchedName ? wb.Sheets[matchedName] : undefined;
  };

  let schoolsSheet = findSheet(['Schools', 'School']);
  const sessionsSheet = findSheet(['Sessions', 'Session_Logs', 'SessionLogs']);
  let studentsSheet = findSheet([
    'Students_PrePost',
    'Students',
    'Pre_Post_Tests',
    'PrePost',
    'All_Data',
  ]);

  // Support single-sheet CSV/Excel uploads automatically (including existing 'Student' + 'Ans1..AnsN' sheets)
  if (!schoolsSheet && !sessionsSheet && !studentsSheet && wb.SheetNames.length >= 1) {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const previewRows = normalizeRows(firstSheet);
    const firstRow = previewRows[0] || {};
    if (
      'student' in firstRow ||
      'student_name' in firstRow ||
      'full_name' in firstRow ||
      'ans1' in firstRow ||
      'bundle_no' in firstRow ||
      'bundle_sequence_no' in firstRow
    ) {
      studentsSheet = firstSheet;
    } else if ('school_name' in firstRow || 'name' in firstRow) {
      schoolsSheet = firstSheet;
    }
  }

  if (!schoolsSheet && !sessionsSheet && !studentsSheet) {
    errors.push(
      'No recognized sheets found. Please use the template tab "Students_PrePost" (and optionally "Sessions").'
    );
    return { schools, sessions, students, errors, warnings };
  }

  if (schoolsSheet) {
    const rows = normalizeRows(schoolsSheet);
    rows.forEach((row, idx) => {
      const rowNum = idx + 2;
      const name = cleanSchoolName(row.school_name || row.name);
      if (!name) return;
      const village = normalizeText(row.village) || normalizeText(row.taluka || row.tq) || 'Pune';
      const taluka = normalizeText(row.taluka || row.tq) || village;
      const district = normalizeText(row.district || row.dist) || taluka;
      schools.push({
        rowNumber: rowNum,
        trainerEmail: normalizeText(row.trainer_email).toLowerCase() || undefined,
        name,
        village,
        taluka,
        district,
        pinCode: normalizeText(row.pin_code) || '411001',
        programStartDate: parseExcelDate(row.program_start_date, today),
        representativeName: normalizeText(row.representative_name) || 'School Coordinator',
        representativeContact: normalizeText(row.representative_contact),
      });
    });
  }

  if (sessionsSheet) {
    const rows = normalizeRows(sessionsSheet);
    rows.forEach((row, idx) => {
      const rowNum = idx + 2;
      const schoolName = cleanSchoolName(row.school_name || row.name);
      if (!schoolName) return;
      const taluka = normalizeText(row.taluka || row.tq);
      const { standard, division } = parseClassAndDivision(
        row.standard || row.std,
        row.division || row.div,
        row.class || row.class_div
      );
      const sessionNumber = Number(row.session_number);

      if (!standard || !Number.isInteger(sessionNumber) || sessionNumber < 1 || sessionNumber > 25) {
        errors.push(
          `Sessions row ${rowNum}: valid "standard"/"class" and "session_number" (1-25) are required.`
        );
        return;
      }
      const girlsPresent = Math.max(0, Math.round(Number(row.girls_present) || 0));
      const boysPresent = Math.max(0, Math.round(Number(row.boys_present) || 0));
      const rawTotal = toOptionalNumber(row.total_attendance);
      const totalAttendance =
        rawTotal !== undefined ? Math.max(0, Math.round(rawTotal)) : girlsPresent + boysPresent;

      sessions.push({
        rowNumber: rowNum,
        trainerEmail: normalizeText(row.trainer_email).toLowerCase() || undefined,
        schoolName,
        taluka,
        standard,
        division,
        sessionNumber,
        conductedDate: parseExcelDate(row.conducted_date, today),
        durationMinutes: Math.max(15, Math.round(Number(row.duration_minutes) || 45)),
        girlsPresent,
        boysPresent,
        totalAttendance,
        toolsUsed: normalizeText(row.tools_used) || undefined,
        specialNotes: normalizeText(row.special_notes) || undefined,
      });
    });
  }

  if (studentsSheet) {
    const rows = normalizeRows(studentsSheet);
    const autoSeqByClass = new Map<string, number>();

    rows.forEach((row, idx) => {
      const rowNum = idx + 2;
      const schoolName = cleanSchoolName(row.school_name || row.name);
      const fullName = normalizeText(row.full_name || row.student_name || row.student);
      if (!schoolName && !fullName) return;

      const village = normalizeText(row.village);
      const taluka = normalizeText(row.taluka || row.tq) || village;
      const district = normalizeText(row.district || row.dist) || taluka;
      const { standard, division } = parseClassAndDivision(
        row.standard || row.std,
        row.division || row.div,
        row.class || row.class_div
      );
      const rawSeq = toOptionalNumber(
        row.bundle_sequence_no || row.bundle_no || row.roll_no || row.sr_no
      );
      const classSeqKey = `${normalizeLookupKey(schoolName, taluka)}::${standard}::${division}`;
      const nextAutoSeq = (autoSeqByClass.get(classSeqKey) || 0) + 1;
      const bundleSeq =
        rawSeq !== undefined && Number.isInteger(rawSeq) && rawSeq >= 1
          ? rawSeq
          : nextAutoSeq;
      autoSeqByClass.set(classSeqKey, Math.max(nextAutoSeq, bundleSeq));

      const gender = parseGender(row.gender);

      if (!schoolName || !fullName || !standard) {
        errors.push(
          `Students_PrePost row ${rowNum}: "school_name", "student_name"/"Student", and "standard"/"class" are required.`
        );
        return;
      }
      if (!gender) {
        errors.push(
          `Students_PrePost row ${rowNum}: invalid gender "${normalizeText(row.gender)}" (use B/G, M/F, or MALE/FEMALE/OTHER).`
        );
        return;
      }

      const assessments: ParsedPaperAssessment[] = [];
      const qResponsesMap = extractQuestionResponsesForRow(row);

      // Support single-paper sheet format: Test Paper + Type (Pre/Post) + Ans1, Ans2, Ans3...
      const ansColumns = Object.entries(row)
        .map(([k, v]) => {
          const m = k.match(/^ans_?(\d+)$/);
          return m ? { qNum: Number(m[1]), val: v } : null;
        })
        .filter((x): x is { qNum: number; val: unknown } => x !== null)
        .sort((a, b) => a.qNum - b.qNum);

      const singlePaperRaw = normalizeText(row.test_paper || row.paper_type || row.paper);
      const singlePhaseRaw = normalizeText(row.type || row.phase).toUpperCase();
      if (ansColumns.length > 0 && (singlePaperRaw || defaultPaperType)) {
        const paperType = singlePaperRaw
          ? parsePaperType(singlePaperRaw) || defaultPaperType || null
          : defaultPaperType || null;
        const phase: 'PRE' | 'POST' =
          singlePhaseRaw === 'POST' ? 'POST' : 'PRE';
        if (!paperType) {
          errors.push(
            `Students_PrePost row ${rowNum}: unrecognized Test Paper "${singlePaperRaw}".`
          );
          return;
        }
        const qResponses: ParsedQuestionResponse[] = [];
        ansColumns.forEach(({ qNum, val }) => {
          const code = parseOptionCode(paperType, val);
          if (code) qResponses.push({ questionNumber: qNum, selectedOptionCode: code });
        });
        if (qResponses.length > 0) {
          const defaultTotal = paperType === 'ERT' ? 25 : 35;
          const payload: ParsedAssessmentInput = {
            totalQuestions: defaultTotal,
            answeredCount: qResponses.length,
            correctCount: 0,
            scorePercentage: 0,
            questionResponses: qResponses,
          };
          assessments.push(
            phase === 'PRE'
              ? { paperType, pre: payload }
              : { paperType, post: payload }
          );
        }
      } else if (qResponsesMap.size > 0) {
        (['MKMH', 'MMAT', 'ERT'] as PaperType[]).forEach((paperType) => {
          const preResponses = qResponsesMap.get(`${paperType}::PRE`);
          const postResponses = qResponsesMap.get(`${paperType}::POST`);
          if (!preResponses && !postResponses) return;

          const defaultTotal = paperType === 'ERT' ? 25 : 35;
          assessments.push({
            paperType,
            pre: preResponses
              ? {
                  totalQuestions: defaultTotal,
                  answeredCount: preResponses.length,
                  correctCount: 0,
                  scorePercentage: 0,
                  questionResponses: preResponses,
                }
              : undefined,
            post: postResponses
              ? {
                  totalQuestions: defaultTotal,
                  answeredCount: postResponses.length,
                  correctCount: 0,
                  scorePercentage: 0,
                  questionResponses: postResponses,
                }
              : undefined,
          });
        });
      } else {
        // Fallback: summary percentage or single paper_type format
        const paperTypeRaw = normalizeText(row.paper_type);
        const explicitPaperType = paperTypeRaw ? parsePaperType(paperTypeRaw) : null;
        if (paperTypeRaw && !explicitPaperType) {
          errors.push(
            `Students_PrePost row ${rowNum}: invalid paper_type "${paperTypeRaw}" (use MKMH, MMAT, or ERT).`
          );
          return;
        }

        if (explicitPaperType) {
          const pre = buildAssessmentInput(
            explicitPaperType,
            row.pre_total_questions,
            row.pre_answered_count,
            row.pre_correct_count,
            row.pre_score_percentage,
            row.pre_date
          );
          const post = buildAssessmentInput(
            explicitPaperType,
            row.post_total_questions,
            row.post_answered_count,
            row.post_correct_count,
            row.post_score_percentage,
            row.post_date
          );
          if (pre || post) {
            assessments.push({ paperType: explicitPaperType, pre, post });
          }
        } else {
          const paperConfigs: { paper: PaperType; prefix: string }[] = [
            { paper: 'MKMH', prefix: 'mkmh' },
            { paper: 'MMAT', prefix: 'mmat' },
            { paper: 'ERT', prefix: 'ert' },
          ];
          paperConfigs.forEach(({ paper, prefix }) => {
            const pre = buildAssessmentInput(
              paper,
              row[`${prefix}_total_questions`],
              row[`${prefix}_pre_answered`],
              row[`${prefix}_pre_correct`] ?? row[`${prefix}_pre_marks`],
              row[`${prefix}_pre_pct`] ?? row[`${prefix}_pre`]
            );
            const post = buildAssessmentInput(
              paper,
              row[`${prefix}_total_questions`],
              row[`${prefix}_post_answered`],
              row[`${prefix}_post_correct`] ?? row[`${prefix}_post_marks`],
              row[`${prefix}_post_pct`] ?? row[`${prefix}_post`]
            );
            if (pre || post) {
              assessments.push({ paperType: paper, pre, post });
            }
          });
        }
      }

      students.push({
        rowNumber: rowNum,
        trainerEmail: normalizeText(row.trainer_email).toLowerCase() || undefined,
        schoolName,
        village: village || undefined,
        taluka,
        district: district || undefined,
        standard,
        division,
        bundleSequenceNo: bundleSeq,
        fullName,
        gender,
        assessments,
      });
    });
  }

  return { schools, sessions, students, errors, warnings };
}
