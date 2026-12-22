import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseBulkUploadWorkbook } from '../bulkImportParser.ts';

describe('bulkImport parser', () => {
  it('parses Schools, Sessions, and 1-row-per-student Students_PrePost sheets cleanly', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          school_name: 'Nav Maharashtra Vidyalay',
          village: 'Pune',
          taluka: 'Pune',
          district: 'Pune',
          pin_code: '411030',
          program_start_date: '2026-07-15',
          representative_name: 'Patil Madam',
          representative_contact: '9876543210',
        },
      ]),
      'Schools'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          school_name: 'Nav Maharashtra Vidyalay',
          taluka: 'Pune',
          class: '8A',
          session_number: 1,
          conducted_date: '2026-07-20',
          girls_present: 20,
          boys_present: 25,
        },
      ]),
      'Sessions'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          school_name: 'Nav Maharashtra Vidyalay',
          class: '8A',
          bundle_no: 1,
          student_name: 'Aarav Sharma',
          gender: 'M',
          mkmh_pre_pct: 60,
          mkmh_post_pct: 80,
          ert_pre_pct: 52,
          ert_post_pct: 88,
        },
      ]),
      'Students_PrePost'
    );

    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseBulkUploadWorkbook(out);

    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.schools.length, 1);
    assert.equal(parsed.sessions.length, 1);
    assert.equal(parsed.sessions[0].standard, '8');
    assert.equal(parsed.sessions[0].division, 'A');
    assert.equal(parsed.sessions[0].totalAttendance, 45);
    assert.equal(parsed.students.length, 1);
    assert.equal(parsed.students[0].gender, 'MALE');
    assert.equal(parsed.students[0].assessments.length, 2);
    assert.equal(parsed.students[0].assessments[0].paperType, 'MKMH');
    assert.equal(parsed.students[0].assessments[0].pre?.scorePercentage, 60);
    assert.equal(parsed.students[0].assessments[0].post?.scorePercentage, 80);
    assert.equal(parsed.students[0].assessments[1].paperType, 'ERT');
  });

  it('parses question-by-question pre/post columns across MKMH/MMAT/ERT and auto-numbers students', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          school_name: 'ZP School Koregaon',
          village: 'Koregaon',
          taluka: 'Koregaon',
          district: 'Satara',
          standard: '9',
          division: 'B',
          student_name: 'Sneha Joshi',
          gender: 'F',
          pre_mkmh_q1: 'C',
          pre_mkmh_q2: 'W',
          pre_ert_q1: 'A',
          post_mkmh_q1: 'CORRECT',
          post_mmat_q1: 'CS',
          post_ert_q1: 'NEVER',
        },
        {
          school_name: 'ZP School Koregaon',
          village: 'Koregaon',
          taluka: 'Koregaon',
          district: 'Satara',
          standard: '9',
          division: 'B',
          student_name: 'Aarav Kale',
          gender: 'M',
          pre_mkmh_q1: 'W',
        },
      ]),
      'Students_PrePost'
    );

    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseBulkUploadWorkbook(out);

    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.students.length, 2);
    const st = parsed.students[0];
    assert.equal(st.bundleSequenceNo, 1);
    assert.equal(parsed.students[1].bundleSequenceNo, 2);
    assert.equal(st.village, 'Koregaon');
    assert.equal(st.district, 'Satara');
    assert.equal(st.standard, '9');
    assert.equal(st.division, 'B');
    assert.equal(st.assessments.length, 3);
    assert.deepEqual(st.assessments[0].pre?.questionResponses, [
      { questionNumber: 1, selectedOptionCode: 'CORRECT' },
      { questionNumber: 2, selectedOptionCode: 'WRONG' },
    ]);
    assert.deepEqual(st.assessments[1].post?.questionResponses, [
      { questionNumber: 1, selectedOptionCode: 'CANNOT_SAY' },
    ]);
    assert.deepEqual(st.assessments[2].post?.questionResponses, [
      { questionNumber: 1, selectedOptionCode: 'NEVER' },
    ]);
  });

  it('parses existing Marathi per-paper Google Sheets with blank row 1 and Ans1..AnsN', () => {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      [],
      ['Sr.No.', 'School Name', 'Student', 'Standard', 'Division', 'Gender', 'Test Paper', 'Type', 'Ans1', 'Ans2', 'Ans3', 'Ans4'],
      [1, '८ वी ब नारायणराव सणस विद्यालय', 'पृथ्वीराज गोविंद आनंदगावकर', '८ वी', 'ब', 'B', 'स्व-भावना नियमन चाचणी', 'Pre', 'कधीच नाही', 'नेहमी', 'ब-याच वेळा', 'कधी कधी'],
    ]);
    XLSX.utils.book_append_sheet(wb, sheet, 'Sheet1');

    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseBulkUploadWorkbook(out);

    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.students.length, 1);
    const st = parsed.students[0];
    assert.equal(st.schoolName, 'नारायणराव सणस विद्यालय');
    assert.equal(st.bundleSequenceNo, 1);
    assert.equal(st.standard, '8');
    assert.equal(st.division, 'B');
    assert.equal(st.gender, 'MALE');
    assert.equal(st.assessments.length, 1);
    assert.equal(st.assessments[0].paperType, 'ERT');
    assert.deepEqual(st.assessments[0].pre?.questionResponses, [
      { questionNumber: 1, selectedOptionCode: 'NEVER' },
      { questionNumber: 2, selectedOptionCode: 'ALWAYS' },
      { questionNumber: 3, selectedOptionCode: 'OFTEN' },
      { questionNumber: 4, selectedOptionCode: 'SOMETIMES' },
    ]);
  });

  it('reports row-level errors for invalid gender and paper_type', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          school_name: 'Test School',
          taluka: 'Pune',
          standard: '8',
          division: 'A',
          bundle_sequence_no: 1,
          full_name: 'Student One',
          gender: 'UNKNOWN',
          paper_type: 'INVALID',
        },
      ]),
      'Students_PrePost'
    );

    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseBulkUploadWorkbook(out);

    assert.equal(parsed.errors.length, 1);
    assert.equal(parsed.students.length, 0);
  });
});
