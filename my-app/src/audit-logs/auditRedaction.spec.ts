import { redactAuditMetadata } from './auditRedaction.js';

describe('redactAuditMetadata', () => {
  it('masks the owner email and phone', () => {
    expect(
      redactAuditMetadata({
        ownerEmail: 'owner@example.test',
        ownerPhone: '+1 555 0114',
      }),
    ).toEqual({ ownerEmail: 'o***@example.test', ownerPhone: '***0114' });
  });

  it('masks both sides of a change', () => {
    expect(
      redactAuditMetadata({
        changes: { ownerEmail: { from: 'a@x.test', to: 'b@x.test' } },
      }),
    ).toEqual({
      changes: { ownerEmail: { from: 'a***@x.test', to: 'b***@x.test' } },
    });
  });

  it('drops passwords, tokens and secrets at any depth', () => {
    expect(
      redactAuditMetadata({
        password: 'p',
        nested: { accessToken: 't', apiSecret: 's', keep: 1 },
      }),
    ).toEqual({ nested: { keep: 1 } });
  });

  it('leaves other fields untouched', () => {
    const metadata = {
      businessName: 'Blue Fern Cafe',
      submissionNumber: 2,
      reasons: ['HIGH_MONTHLY_VOLUME'],
      reviewerId: null,
    };
    expect(redactAuditMetadata(metadata)).toEqual(metadata);
  });
});
