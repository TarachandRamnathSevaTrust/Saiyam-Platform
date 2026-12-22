import { calculateAssessmentScore, Question, School, Student, UserProfile } from '@saiyam/shared';
import { apiService } from './api';
import { normalizeOrgCode } from './security';
import {
  BulkParseResult,
  downloadBulkUploadTemplate,
  normalizeLookupKey,
  ParsedAssessmentInput,
  parseBulkUploadWorkbook,
} from './bulkImportParser';

export type {
  ParsedBulkSchool,
  ParsedBulkSession,
  ParsedQuestionResponse,
  ParsedAssessmentInput,
  ParsedPaperAssessment,
  ParsedBulkStudentPrePost,
  BulkParseResult,
} from './bulkImportParser';
export { downloadBulkUploadTemplate, parseBulkUploadWorkbook };

export interface BulkImportSummary {
  trainerName: string;
  schoolsCreated: number;
  schoolsMatched: number;
  sessionsSaved: number;
  studentsCreated: number;
  studentsMatched: number;
  assessmentsSaved: number;
  failedRows: string[];
}

const gradeParsedAssessment = (
  paperType: 'MKMH' | 'MMAT' | 'ERT',
  input: ParsedAssessmentInput,
  questions: Question[]
): {
  scoreData: {
    totalQuestions: number;
    answeredCount: number;
    correctCount: number;
    scorePercentage: number;
  };
  responses: {
    questionId: string;
    selectedOptionCode?: string;
    isCorrect?: boolean;
    pointsAwarded?: number;
  }[];
} => {
  if (!input.questionResponses || input.questionResponses.length === 0) {
    return {
      scoreData: {
        totalQuestions: input.totalQuestions,
        answeredCount: input.answeredCount,
        correctCount: input.correctCount,
        scorePercentage: input.scorePercentage,
      },
      responses: [],
    };
  }

  const paperQuestions = questions.filter((q) => q.paperType === paperType);
  const byQNumber = new Map(paperQuestions.map((q) => [q.questionNumber, q]));

  const mappedResponses = input.questionResponses
    .map((qr) => {
      const q = byQNumber.get(qr.questionNumber);
      if (!q) return null;
      const isCorrect = Boolean(
        q.correctOptionCode && q.correctOptionCode === qr.selectedOptionCode
      );
      const pointsAwarded = q.scoringRubric
        ? q.scoringRubric[qr.selectedOptionCode] ?? 0
        : isCorrect
        ? q.marks ?? 1
        : 0;
      return {
        questionId: q.id,
        questionNumber: q.questionNumber,
        selectedOptionCode: qr.selectedOptionCode,
        isCorrect,
        pointsAwarded,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  if (paperQuestions.length > 0 && mappedResponses.length > 0) {
    const scoreResult = calculateAssessmentScore(mappedResponses, paperQuestions);
    return {
      scoreData: {
        totalQuestions: scoreResult.totalQuestions,
        answeredCount: scoreResult.answeredCount,
        correctCount: scoreResult.correctCount,
        scorePercentage: scoreResult.scorePercentage,
      },
      responses: mappedResponses.map((r) => ({
        questionId: r.questionId,
        selectedOptionCode: r.selectedOptionCode,
        isCorrect: r.isCorrect,
        pointsAwarded: r.pointsAwarded,
      })),
    };
  }

  return {
    scoreData: {
      totalQuestions: input.totalQuestions,
      answeredCount: input.answeredCount,
      correctCount: input.correctCount,
      scorePercentage: input.scorePercentage,
    },
    responses: [],
  };
};

export async function executeBulkImport(params: {
  organizationId?: string;
  organizationCode: string;
  financialYear: string;
  defaultTrainerId: string;
  defaultTrainerName: string;
  allTrainers?: UserProfile[];
  questions: Question[];
  existingSchools: School[];
  existingStudents: Student[];
  parsed: BulkParseResult;
  onProgress?: (message: string) => void;
}): Promise<BulkImportSummary> {
  const {
    organizationId,
    organizationCode,
    financialYear,
    defaultTrainerId,
    defaultTrainerName,
    allTrainers = [],
    questions,
    existingSchools,
    existingStudents,
    parsed,
    onProgress,
  } = params;

  const summary: BulkImportSummary = {
    trainerName: defaultTrainerName,
    schoolsCreated: 0,
    schoolsMatched: 0,
    sessionsSaved: 0,
    studentsCreated: 0,
    studentsMatched: 0,
    assessmentsSaved: 0,
    failedRows: [],
  };

  const trainerByEmail = new Map<string, { id: string; name: string }>();
  allTrainers.forEach((u) => {
    if (u.email) {
      trainerByEmail.set(u.email.trim().toLowerCase(), {
        id: u.authUserId || u.id,
        name: u.fullName,
      });
    }
  });

  const resolveTrainer = (email?: string): { id: string; name: string } => {
    if (email) {
      const matched = trainerByEmail.get(email.trim().toLowerCase());
      if (matched) return matched;
    }
    return { id: defaultTrainerId, name: defaultTrainerName };
  };

  const schoolByKey = new Map<string, School>();
  const schoolByNameOnly = new Map<string, School>();
  existingSchools
    .filter((s) => (s.financialYear || financialYear) === financialYear)
    .forEach((s) => {
      schoolByKey.set(normalizeLookupKey(s.name, s.taluka), s);
      schoolByNameOnly.set(normalizeLookupKey(s.name), s);
    });

  const ensureSchool = async (input: {
    name: string;
    village?: string;
    taluka?: string;
    district?: string;
    pinCode?: string;
    programStartDate?: string;
    representativeName?: string;
    representativeContact?: string;
    trainerEmail?: string;
    sourceLabel: string;
  }): Promise<School | undefined> => {
    const cleanTaluka = input.taluka || input.village || 'Pune';
    const key = normalizeLookupKey(input.name, cleanTaluka);
    const exact = schoolByKey.get(key);
    if (exact) return exact;

    const byName = schoolByNameOnly.get(normalizeLookupKey(input.name));
    if (byName && !input.taluka) return byName;

    const trainer = resolveTrainer(input.trainerEmail);
    if (!trainer.id) {
      summary.failedRows.push(
        `${input.sourceLabel}: no Field Trainer matched for school "${input.name}".`
      );
      return undefined;
    }

    const created = await apiService.createSchool({
      financialYear,
      organizationId,
      organizationCode: normalizeOrgCode(organizationCode) || 'TRST_DIRECT',
      name: input.name,
      village: input.village || cleanTaluka,
      taluka: cleanTaluka,
      district: input.district || cleanTaluka,
      pinCode: input.pinCode || '411001',
      programStartDate: input.programStartDate || new Date().toISOString().split('T')[0],
      representativeName: input.representativeName || 'School Coordinator',
      representativeContact: input.representativeContact || '',
      assignedTrainerId: trainer.id,
      assignedTrainerName: trainer.name,
    });

    if (created) {
      schoolByKey.set(key, created);
      schoolByNameOnly.set(normalizeLookupKey(created.name), created);
      summary.schoolsCreated += 1;
      return created;
    }

    summary.failedRows.push(`${input.sourceLabel}: failed to save school "${input.name}".`);
    return undefined;
  };

  // 1. Schools Tab
  for (let i = 0; i < parsed.schools.length; i++) {
    const row = parsed.schools[i];
    onProgress?.(`Processing schools (${i + 1}/${parsed.schools.length})...`);
    const key = normalizeLookupKey(row.name, row.taluka);
    if (schoolByKey.has(key)) {
      summary.schoolsMatched += 1;
      continue;
    }
    await ensureSchool({
      name: row.name,
      village: row.village,
      taluka: row.taluka,
      district: row.district,
      pinCode: row.pinCode,
      programStartDate: row.programStartDate,
      representativeName: row.representativeName,
      representativeContact: row.representativeContact,
      trainerEmail: row.trainerEmail,
      sourceLabel: `Schools row ${row.rowNumber}`,
    });
  }

  // 2. Sessions Tab
  for (let i = 0; i < parsed.sessions.length; i++) {
    const row = parsed.sessions[i];
    onProgress?.(`Importing sessions (${i + 1}/${parsed.sessions.length})...`);
    const school = await ensureSchool({
      name: row.schoolName,
      taluka: row.taluka || undefined,
      trainerEmail: row.trainerEmail,
      sourceLabel: `Sessions row ${row.rowNumber}`,
    });
    if (!school) continue;

    const trainer = resolveTrainer(row.trainerEmail);
    const saved = await apiService.createSessionLog({
      schoolId: school.id,
      financialYear,
      standard: row.standard,
      division: row.division,
      sessionNumber: row.sessionNumber,
      conductedDate: row.conductedDate,
      durationMinutes: row.durationMinutes,
      totalAttendance: row.totalAttendance,
      girlsPresent: row.girlsPresent,
      boysPresent: row.boysPresent,
      toolsUsed: row.toolsUsed,
      specialNotes: row.specialNotes,
      conductedBy: trainer.id,
      media: [],
    });

    if (saved) {
      summary.sessionsSaved += 1;
    } else {
      summary.failedRows.push(
        `Sessions row ${row.rowNumber}: failed to save Session ${row.sessionNumber} for "${row.schoolName}".`
      );
    }
  }

  // 3. Students & Pre/Post Assessments (Batched for 10x+ speed)
  const studentByKey = new Map<string, Student>();
  const makeStudentKey = (schoolId: string, std: string, div: string, bundleNo: number) =>
    `${schoolId}::${financialYear}::${std.trim()}::${div.trim().toUpperCase()}::${bundleNo}`;

  existingStudents
    .filter((st) => (st.financialYear || financialYear) === financialYear)
    .forEach((st) => {
      studentByKey.set(
        makeStudentKey(st.schoolId, st.standard, st.division, st.bundleSequenceNo),
        st
      );
    });

  // 3a. Ensure schools for all student rows & collect unique students to upsert
  onProgress?.(`Preparing ${parsed.students.length} student & test rows...`);
  const resolvedStudentRows: Array<{
    row: (typeof parsed.students)[number];
    school: School;
    sKey: string;
  }> = [];
  const studentsToCreateMap = new Map<string, Omit<Student, 'id' | 'createdAt'>>();

  for (let i = 0; i < parsed.students.length; i++) {
    const row = parsed.students[i];
    const school = await ensureSchool({
      name: row.schoolName,
      village: row.village,
      taluka: row.taluka || undefined,
      district: row.district,
      trainerEmail: row.trainerEmail,
      sourceLabel: `Students_PrePost row ${row.rowNumber}`,
    });
    if (!school) continue;

    const sKey = makeStudentKey(school.id, row.standard, row.division, row.bundleSequenceNo);
    resolvedStudentRows.push({ row, school, sKey });

    if (studentByKey.has(sKey)) {
      summary.studentsMatched += 1;
    } else if (!studentsToCreateMap.has(sKey)) {
      studentsToCreateMap.set(sKey, {
        schoolId: school.id,
        financialYear,
        bundleSequenceNo: row.bundleSequenceNo,
        fullName: row.fullName,
        gender: row.gender,
        standard: row.standard,
        division: row.division,
      });
    }
  }

  // 3b. Batch upsert all new students in chunks of 100
  const studentsToUpsert = Array.from(studentsToCreateMap.values());
  if (studentsToUpsert.length > 0) {
    onProgress?.(`Saving ${studentsToUpsert.length} students in fast batch...`);
    const createdStudents = await apiService.bulkUpsertStudents(studentsToUpsert);
    for (const created of createdStudents) {
      const key = makeStudentKey(
        created.schoolId,
        created.standard,
        created.division,
        created.bundleSequenceNo
      );
      studentByKey.set(key, created);
      summary.studentsCreated += 1;
    }
  }

  // 3c. Grade & batch-save all Pre/Post assessments in chunks of 100
  const assessmentBatch: Parameters<typeof apiService.bulkSaveAssessments>[0] = [];
  const assessmentKeySet = new Set<string>();

  for (const { row, sKey } of resolvedStudentRows) {
    const student = studentByKey.get(sKey);
    if (!student) {
      summary.failedRows.push(
        `Students_PrePost row ${row.rowNumber}: could not resolve student "${row.fullName}".`
      );
      continue;
    }

    const trainer = resolveTrainer(row.trainerEmail);
    for (const item of row.assessments) {
      if (item.pre) {
        const dedupeKey = `${student.id}::${item.paperType}::PRE`;
        if (!assessmentKeySet.has(dedupeKey)) {
          assessmentKeySet.add(dedupeKey);
          const gradedPre = gradeParsedAssessment(item.paperType, item.pre, questions);
          assessmentBatch.push({
            studentId: student.id,
            paperType: item.paperType,
            phase: 'PRE',
            ...gradedPre.scoreData,
            recordedBy: trainer.id,
            responses: gradedPre.responses,
          });
        }
      }

      if (item.post) {
        const dedupeKey = `${student.id}::${item.paperType}::POST`;
        if (!assessmentKeySet.has(dedupeKey)) {
          assessmentKeySet.add(dedupeKey);
          const gradedPost = gradeParsedAssessment(item.paperType, item.post, questions);
          assessmentBatch.push({
            studentId: student.id,
            paperType: item.paperType,
            phase: 'POST',
            ...gradedPost.scoreData,
            recordedBy: trainer.id,
            responses: gradedPost.responses,
          });
        }
      }
    }
  }

  if (assessmentBatch.length > 0) {
    onProgress?.(`Saving ${assessmentBatch.length} Pre/Post assessments in fast batch...`);
    const batchRes = await apiService.bulkSaveAssessments(assessmentBatch);
    summary.assessmentsSaved += batchRes.savedCount;
    if (batchRes.failedCount > 0) {
      summary.failedRows.push(
        `${batchRes.failedCount} assessment(s) failed to save during batch upsert.`
      );
    }
  }

  return summary;
}
