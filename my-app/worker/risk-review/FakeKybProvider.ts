import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../src/config/env.validation.js';
import {
  BusinessType,
  type MerchantApplication,
  RiskStatus,
} from '../../src/merchant-applications/entities/MerchantApplication.entity.js';

export interface KybResult {
  reference: string;
  score: number;
  level: RiskStatus;
  reasons: string[];
}

// Stands in for a third-party KYB service. The rules are fixed so results are
// predictable; RISK_PROVIDER_FAILURE_RATE makes it fail now and then, to show retries.
@Injectable()
export class FakeKybProvider {
  readonly name = 'fake-kyb';

  constructor(private readonly config: ConfigService<Env, true>) {}

  async check(application: MerchantApplication): Promise<KybResult> {
    if (
      Math.random() <
      this.config.get('RISK_PROVIDER_FAILURE_RATE', { infer: true })
    ) {
      throw new Error('KYB provider unavailable');
    }

    let score = 20;
    const reasons: string[] = [];
    // above 500.00 per sale
    if (application.averageTicketMinor > 50_000) {
      score += 30;
      reasons.push('HIGH_AVERAGE_TICKET');
    }
    // above 100,000.00 a month
    if (application.monthlyVolumeMinor > 10_000_000) {
      score += 30;
      reasons.push('HIGH_MONTHLY_VOLUME');
    }
    if (application.businessType === BusinessType.SoleProprietor) {
      score += 20;
      reasons.push('SOLE_PROPRIETOR');
    }

    const level =
      score < 40
        ? RiskStatus.Low
        : score < 70
          ? RiskStatus.Medium
          : RiskStatus.High;
    return { reference: `fake-kyb-${randomUUID()}`, score, level, reasons };
  }
}
