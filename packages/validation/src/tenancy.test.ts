import { describe, expect, it } from 'vitest';
import {
  acceptInvitationSchema,
  changeMemberSchema,
  createCorporationSchema,
  createDocumentSchema,
  inviteMemberSchema,
  updateCorporationSettingsSchema,
} from './tenancy';

const id = '3f2b8d4e-9a1c-4e7b-8c5d-0a1b2c3d4e5f';

describe('tenancy schemas', () => {
  it('normalises and validates an invitation', () => {
    const ok = inviteMemberSchema.parse({ email: '  Person@Example.CA ', role: 'viewer' });
    expect(ok).toMatchObject({
      email: 'person@example.ca',
      role: 'viewer',
      corporationScope: 'all',
    });
    expect(inviteMemberSchema.safeParse({ email: 'x@y.ca', role: 'owner' }).success).toBe(false); // nobody invites an owner
    expect(
      inviteMemberSchema.safeParse({
        email: 'x@y.ca',
        role: 'viewer',
        corporationScope: 'selected',
      }).success,
    ).toBe(false);
    expect(
      inviteMemberSchema.safeParse({
        email: 'x@y.ca',
        role: 'viewer',
        corporationScope: 'selected',
        corporationIds: [id],
      }).success,
    ).toBe(true);
    expect(
      inviteMemberSchema.safeParse({ email: 'x@y.ca', role: 'viewer', corporationIds: [id] })
        .success,
    ).toBe(false);
  });

  it('accepts only a 64-character hex invitation token', () => {
    expect(acceptInvitationSchema.safeParse({ token: 'a'.repeat(64) }).success).toBe(true);
    for (const bad of ['', 'a'.repeat(63), 'A'.repeat(64), 'g'.repeat(64), "' or 1=1 --"]) {
      expect(acceptInvitationSchema.safeParse({ token: bad }).success, bad).toBe(false);
    }
  });

  it('refuses mass assignment and unknown keys when changing corporation settings', () => {
    expect(updateCorporationSettingsSchema.safeParse({ operatingName: 'x' }).success).toBe(true);
    expect(updateCorporationSettingsSchema.safeParse({ workspace_id: id }).success).toBe(false);
    expect(updateCorporationSettingsSchema.safeParse({ id }).success).toBe(false);
    expect(updateCorporationSettingsSchema.safeParse({}).success).toBe(false);
  });

  it('defaults a corporation to an Ontario December 31 year end and checks the business number', () => {
    expect(createCorporationSchema.parse({ legalName: 'A Corp' })).toMatchObject({
      province: 'ON',
      fiscalYearEndMonth: 12,
      fiscalYearEndDay: 31,
    });
    expect(
      createCorporationSchema.safeParse({ legalName: 'A', businessNumber: '123456789rt0001' })
        .success,
    ).toBe(true);
    expect(
      createCorporationSchema.safeParse({ legalName: 'A', businessNumber: '12345' }).success,
    ).toBe(false);
  });

  it('allows only PDF, JPEG and PNG up to 10 MB with a safe file name', () => {
    const base = { fileName: 'receipt.pdf', contentType: 'application/pdf', fileSize: 1000 };
    expect(createDocumentSchema.safeParse(base).success).toBe(true);
    expect(createDocumentSchema.safeParse({ ...base, contentType: 'text/html' }).success).toBe(
      false,
    );
    expect(
      createDocumentSchema.safeParse({ ...base, fileSize: 10 * 1024 * 1024 + 1 }).success,
    ).toBe(false);
    expect(createDocumentSchema.safeParse({ ...base, fileSize: 0 }).success).toBe(false);
    for (const name of ['../x.pdf', 'a/b.pdf', 'a\\b.pdf', 'a\u0000.pdf', '']) {
      expect(createDocumentSchema.safeParse({ ...base, fileName: name }).success, name).toBe(false);
    }
  });

  it('a member change needs something to change, and a scope needs matching corporations', () => {
    expect(changeMemberSchema.safeParse({}).success).toBe(false);
    expect(changeMemberSchema.safeParse({ role: 'viewer' }).success).toBe(true);
    expect(changeMemberSchema.safeParse({ role: 'owner' }).success).toBe(false);
    expect(changeMemberSchema.safeParse({ corporationScope: 'selected' }).success).toBe(false);
    expect(changeMemberSchema.safeParse({ corporationScope: 'all' }).success).toBe(true);
  });
});
