import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import { RiskStatus } from '../../../src/merchant-applications/entities/MerchantApplication.entity.js';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

// Goes to people who manage applications once the risk check has an outcome
export interface ApplicationRiskReviewedData {
  recipientFirstName: string;
  businessName: string;
  legalBusinessName: string;
  currency: string;
  submissionNumber: number;
  // null when the check failed every retry
  riskLevel: RiskStatus | null;
  score: number | null;
  reasons: string[];
  failure: string | null;
}

// LOW and MEDIUM pass; HIGH, or a check that never completed, does not
const PASSING = [RiskStatus.Low, RiskStatus.Medium];

@Injectable()
export class ApplicationRiskReviewedMail implements Mailable<ApplicationRiskReviewedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({
    recipientFirstName,
    businessName,
    legalBusinessName,
    currency,
    submissionNumber,
    riskLevel,
    score,
    reasons,
    failure,
  }: ApplicationRiskReviewedData) {
    const m = this.constantMessage.messages.mail;
    const passed = riskLevel !== null && PASSING.includes(riskLevel);
    const level =
      riskLevel === null
        ? m.riskLevelUnavailable
        : `${riskLevel} (${m.riskScore} ${score})`;
    // the provider's reason codes, in words; a failed check gives its error instead
    const reasonLines = failure
      ? [`${m.riskReasonCheckFailed} (${failure})`]
      : reasons.map(
          (code) =>
            ({
              HIGH_AVERAGE_TICKET: `${m.riskReasonHighAverageTicket} ${currency}`,
              HIGH_MONTHLY_VOLUME: `${m.riskReasonHighMonthlyVolume} ${currency}`,
              SOLE_PROPRIETOR: m.riskReasonSoleProprietor,
            })[code] ?? code,
        );
    const showReasons = !passed && reasonLines.length > 0;

    const subject = passed ? m.riskPassedSubject : m.riskNotPassedSubject;
    const intro = passed ? m.riskPassedBody : m.riskNotPassedBody;
    const nextStep = passed ? m.riskPassedNextStep : m.riskNotPassedNextStep;
    return {
      subject: `${subject} ${businessName}`,
      html: html`<p>${m.greeting} ${recipientFirstName},</p>
        <p>${intro}</p>
        <p>
          ${m.applicationBusiness}: <strong>${businessName}</strong><br />
          ${m.applicationLegalName}: ${legalBusinessName}<br />
          ${m.applicationSubmission}: ${submissionNumber}<br />
          ${m.riskLevel}: ${level}
        </p>
        ${
          showReasons
            ? html`<p>${m.riskReasons}:</p>
                <ul>
                  ${reasonLines.map((line) => html`<li>${line}</li>`)}
                </ul>`
            : ''
        }
        <p>${nextStep}</p>
        <p>${m.regards}<br />${m.signature}</p>`,
      text: [
        `${m.greeting} ${recipientFirstName},`,
        intro,
        [
          `${m.applicationBusiness}: ${businessName}`,
          `${m.applicationLegalName}: ${legalBusinessName}`,
          `${m.applicationSubmission}: ${submissionNumber}`,
          `${m.riskLevel}: ${level}`,
        ].join('\n'),
        ...(showReasons
          ? [
              [
                `${m.riskReasons}:`,
                ...reasonLines.map((line) => `- ${line}`),
              ].join('\n'),
            ]
          : []),
        nextStep,
        `${m.regards}\n${m.signature}`,
      ].join('\n\n'),
    };
  }
}
