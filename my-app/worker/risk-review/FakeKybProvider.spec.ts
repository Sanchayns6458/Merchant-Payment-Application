import type { ConfigService } from '@nestjs/config';
import type { Env } from '../../src/config/env.validation.js';
import {
  BusinessType,
  type MerchantApplication,
  RiskStatus,
} from '../../src/merchant-applications/entities/MerchantApplication.entity.js';
import { FakeKybProvider } from './FakeKybProvider.js';

const application = (fields: Partial<MerchantApplication>) =>
  ({
    businessType: BusinessType.PrivateCompany,
    monthlyVolumeMinor: 1_000_000,
    averageTicketMinor: 2_500,
    ...fields,
  }) as MerchantApplication;

const providerFailing = (rate: number) =>
  new FakeKybProvider({
    get: () => rate,
  } as unknown as ConfigService<Env, true>);

describe('FakeKybProvider', () => {
  const provider = providerFailing(0);

  it('scores a small restaurant as LOW', async () => {
    const result = await provider.check(application({}));

    expect(result).toMatchObject({
      score: 20,
      level: RiskStatus.Low,
      reasons: [],
    });
    expect(result.reference).toMatch(/^fake-kyb-/);
  });

  it('flags a high ticket sole proprietor as HIGH', async () => {
    const result = await provider.check(
      application({
        businessType: BusinessType.SoleProprietor,
        averageTicketMinor: 90_000,
      }),
    );

    expect(result).toMatchObject({
      score: 70,
      level: RiskStatus.High,
      reasons: ['HIGH_AVERAGE_TICKET', 'SOLE_PROPRIETOR'],
    });
  });

  it('rates a high monthly volume as MEDIUM', async () => {
    const result = await provider.check(
      application({ monthlyVolumeMinor: 20_000_000 }),
    );

    expect(result).toMatchObject({
      score: 50,
      level: RiskStatus.Medium,
      reasons: ['HIGH_MONTHLY_VOLUME'],
    });
  });

  it('fails as often as RISK_PROVIDER_FAILURE_RATE says', async () => {
    await expect(providerFailing(1).check(application({}))).rejects.toThrow(
      'KYB provider unavailable',
    );
  });
});
