import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import type { RiskStatus } from '../../../src/merchant-applications/entities/MerchantApplication.entity.js';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

// Goes to the reviewer just assigned; the owner's contact details stay out of it
export interface ReviewerAssignedData {
  recipientFirstName: string;
  assignedByName: string;
  businessName: string;
  legalBusinessName: string;
  submissionNumber: number;
  riskStatus: RiskStatus;
}

@Injectable()
export class ReviewerAssignedMail implements Mailable<ReviewerAssignedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({
    recipientFirstName,
    assignedByName,
    businessName,
    legalBusinessName,
    submissionNumber,
    riskStatus,
  }: ReviewerAssignedData) {
    const m = this.constantMessage.messages.mail;
    const intro = `${assignedByName} ${m.reviewerAssignedBody}`;
    return {
      subject: `${m.reviewerAssignedSubject} ${businessName}`,
      html: html`<p>${m.greeting} ${recipientFirstName},</p>
        <p>${intro}</p>
        <p>
          ${m.applicationBusiness}: <strong>${businessName}</strong><br />
          ${m.applicationLegalName}: ${legalBusinessName}<br />
          ${m.applicationSubmission}: ${submissionNumber}<br />
          ${m.riskLevel}: ${riskStatus}
        </p>
        <p>${m.reviewerAssignedNextStep}</p>
        <p>${m.regards}<br />${m.signature}</p>`,
      text: [
        `${m.greeting} ${recipientFirstName},`,
        intro,
        [
          `${m.applicationBusiness}: ${businessName}`,
          `${m.applicationLegalName}: ${legalBusinessName}`,
          `${m.applicationSubmission}: ${submissionNumber}`,
          `${m.riskLevel}: ${riskStatus}`,
        ].join('\n'),
        m.reviewerAssignedNextStep,
        `${m.regards}\n${m.signature}`,
      ].join('\n\n'),
    };
  }
}
