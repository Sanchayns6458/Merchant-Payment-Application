import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import { DecisionType } from '../../../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

// Goes to the application's creator once the reviewer has decided
export interface ApplicationDecidedData {
  recipientFirstName: string;
  reviewerName: string;
  businessName: string;
  legalBusinessName: string;
  submissionNumber: number;
  decision: DecisionType;
  // required for a rejection or a request for information, optional on approval
  note: string | null;
}

@Injectable()
export class ApplicationDecidedMail implements Mailable<ApplicationDecidedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({
    recipientFirstName,
    reviewerName,
    businessName,
    legalBusinessName,
    submissionNumber,
    decision,
    note,
  }: ApplicationDecidedData) {
    const m = this.constantMessage.messages.mail;
    const wording = {
      [DecisionType.Approved]: {
        subject: m.approvedSubject,
        action: m.approvedAction,
        label: m.approvedLabel,
        nextStep: m.approvedNextStep,
      },
      [DecisionType.Rejected]: {
        subject: m.rejectedSubject,
        action: m.rejectedAction,
        label: m.rejectedLabel,
        nextStep: m.rejectedNextStep,
      },
      [DecisionType.InfoRequested]: {
        subject: m.infoRequestedSubject,
        action: m.infoRequestedAction,
        label: m.infoRequestedLabel,
        nextStep: m.infoRequestedNextStep,
      },
    }[decision];
    const intro = `${reviewerName} ${m.decidedBody} ${wording.action}`;
    return {
      subject: `${wording.subject} ${businessName}`,
      html: html`<p>${m.greeting} ${recipientFirstName},</p>
        <p>${intro}</p>
        <p>
          ${m.applicationBusiness}: <strong>${businessName}</strong><br />
          ${m.applicationLegalName}: ${legalBusinessName}<br />
          ${m.applicationSubmission}: ${submissionNumber}<br />
          ${m.decision}: <strong>${wording.label}</strong><br />
          ${m.reviewedBy}: ${reviewerName}
        </p>
        ${note ? html`<p>${m.reviewerNote}: ${note}</p>` : ''}
        <p>${wording.nextStep}</p>
        <p>${m.regards}<br />${m.signature}</p>`,
      text: [
        `${m.greeting} ${recipientFirstName},`,
        intro,
        [
          `${m.applicationBusiness}: ${businessName}`,
          `${m.applicationLegalName}: ${legalBusinessName}`,
          `${m.applicationSubmission}: ${submissionNumber}`,
          `${m.decision}: ${wording.label}`,
          `${m.reviewedBy}: ${reviewerName}`,
        ].join('\n'),
        ...(note ? [`${m.reviewerNote}: ${note}`] : []),
        wording.nextStep,
        `${m.regards}\n${m.signature}`,
      ].join('\n\n'),
    };
  }
}
