import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

// Goes to people who manage applications; the owner's contact details stay out of it
export interface ApplicationSubmittedData {
  recipientFirstName: string;
  businessName: string;
  legalBusinessName: string;
  submissionNumber: number;
  submittedByName: string;
  submittedAt: Date;
}

// recipients can be anywhere, so the time is always shown in UTC: 6 Dec 2026, 18:44 UTC
const SUBMITTED_AT_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

@Injectable()
export class ApplicationSubmittedMail implements Mailable<ApplicationSubmittedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({
    recipientFirstName,
    businessName,
    legalBusinessName,
    submissionNumber,
    submittedByName,
    submittedAt,
  }: ApplicationSubmittedData) {
    const m = this.constantMessage.messages.mail;
    const resubmitted = submissionNumber > 1;
    const subject = resubmitted
      ? m.applicationResubmittedSubject
      : m.applicationSubmittedSubject;
    const intro = resubmitted
      ? m.applicationResubmittedBody
      : m.applicationSubmittedBody;
    const when = `${SUBMITTED_AT_FORMAT.format(submittedAt)} UTC`;
    return {
      subject: `${subject} ${businessName}`,
      html: html`<p>${m.greeting} ${recipientFirstName},</p>
        <p>${intro}</p>
        <p>
          ${m.applicationBusiness}: <strong>${businessName}</strong><br />
          ${m.applicationLegalName}: ${legalBusinessName}<br />
          ${m.applicationSubmission}: ${submissionNumber}<br />
          ${m.applicationSubmittedBy}: ${submittedByName}<br />
          ${m.applicationSubmittedAt}: ${when}
        </p>
        <p>${m.applicationNextStep}</p>
        <p>${m.regards}<br />${m.signature}</p>`,
      text: [
        `${m.greeting} ${recipientFirstName},`,
        intro,
        [
          `${m.applicationBusiness}: ${businessName}`,
          `${m.applicationLegalName}: ${legalBusinessName}`,
          `${m.applicationSubmission}: ${submissionNumber}`,
          `${m.applicationSubmittedBy}: ${submittedByName}`,
          `${m.applicationSubmittedAt}: ${when}`,
        ].join('\n'),
        m.applicationNextStep,
        `${m.regards}\n${m.signature}`,
      ].join('\n\n'),
    };
  }
}
