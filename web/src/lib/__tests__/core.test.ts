import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeMediaUrl,
  isSafeImageUrl,
  isValidUuid,
  normalizeOrgCode,
} from '../security.ts';
import {
  getCurrentFinancialYear,
  getAvailableFinancialYears,
  matchesFinancialYear,
} from '../formatters.ts';
import { canEditFieldRecords, getScopedSchoolsForUser } from '../userGuards.ts';

describe('security validators', () => {
  it('blocks XSS and credential-bearing URLs while allowing safe media', () => {
    assert.equal(isSafeMediaUrl('https://example.supabase.co/storage/v1/photo.jpg'), true);
    assert.equal(isSafeMediaUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
    assert.equal(isSafeMediaUrl('data:application/pdf;base64,JVBERi0xLjQ='), true);

    assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
    assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeMediaUrl('https://user:pass@evil.com/x.jpg'), false);
    assert.equal(isSafeMediaUrl('http://insecure.example.com/x.jpg'), false);
  });

  it('restricts isSafeImageUrl to images only (blocks PDFs)', () => {
    assert.equal(isSafeImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafeImageUrl('data:application/pdf;base64,JVBERi0xLjQ='), false);
  });

  it('validates UUIDs and normalizes org codes', () => {
    assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
    assert.equal(isValidUuid('not-a-uuid'), false);
    assert.equal(normalizeOrgCode('  trst_direct '), 'TRST_DIRECT');
  });
});

describe('financial year formatters', () => {
  it('computes Indian Financial Year (Apr–Mar boundary)', () => {
    assert.equal(getCurrentFinancialYear(new Date('2026-03-31T12:00:00Z')), '2025-26');
    assert.equal(getCurrentFinancialYear(new Date('2026-04-01T12:00:00Z')), '2026-27');
    assert.equal(getCurrentFinancialYear(new Date('2026-12-09T12:00:00Z')), '2026-27');
  });

  it('matches financial year filters accurately', () => {
    assert.equal(matchesFinancialYear('2025-26', 'ALL'), true);
    assert.equal(matchesFinancialYear('2025-26', '2025-26'), true);
    assert.equal(matchesFinancialYear('2025-26', '2026-27'), false);
    const years = getAvailableFinancialYears(['2024-25', '2025-26']);
    assert.ok(years.includes('2025-26'));
    assert.ok(years.includes('2024-25'));
  });
});

describe('role and organization access guards', () => {
  const sampleSchools = [
    {
      id: 'sch-1',
      name: 'School A',
      village: 'Pune',
      taluka: 'Pune',
      district: 'Pune',
      pinCode: '411030',
      programStartDate: '2026-01-01',
      representativeName: 'HM A',
      organizationCode: 'TRST_DIRECT',
      assignedTrainerId: 'ft-1',
      createdAt: '2026-01-01',
    },
    {
      id: 'sch-2',
      name: 'School B',
      village: 'Pune',
      taluka: 'Pune',
      district: 'Pune',
      pinCode: '411030',
      programStartDate: '2026-01-01',
      representativeName: 'HM B',
      organizationCode: 'JPIP_DEMO',
      assignedTrainerId: 'ft-2',
      createdAt: '2026-01-01',
    },
  ];

  it('restricts field record edits to trainers only', () => {
    assert.equal(
      canEditFieldRecords({ id: '1', fullName: 'FT', email: 'a@b.c', role: 'FIELD_TRAINER', isActive: true, createdAt: '' }),
      true
    );
    assert.equal(
      canEditFieldRecords({ id: '2', fullName: 'Admin', email: 'a@b.c', role: 'TRUST_ADMIN', isActive: true, createdAt: '' }),
      false
    );
  });

  it('scopes schools strictly by role and assignment', () => {
    const trainer = {
      id: 'ft-1',
      fullName: 'Gauri',
      email: 'g@t.in',
      role: 'FIELD_TRAINER' as const,
      organizationCode: 'TRST_DIRECT',
      isActive: true,
      createdAt: '',
    };
    const scoped = getScopedSchoolsForUser(sampleSchools, trainer, []);
    assert.equal(scoped.length, 1);
    assert.equal(scoped[0].id, 'sch-1');
  });
});
