import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

export interface UserRoleChangedData {
  firstName: string;
  fromRole: string;
  toRole: string;
}

@Injectable()
export class UserRoleChangedMail implements Mailable<UserRoleChangedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({ firstName, fromRole, toRole }: UserRoleChangedData) {
    const m = this.constantMessage.messages.mail;
    return {
      subject: m.roleChangedSubject,
      html: html`<p>${m.greeting} ${firstName},</p>
        <p>
          ${m.roleChangedBody} <strong>${fromRole}</strong> ${m.roleChangedTo}
          <strong>${toRole}</strong>.
        </p>
        <p>${m.roleChangedNote}</p>
        <p>${m.signature}</p>`,
      text: [
        `${m.greeting} ${firstName},`,
        `${m.roleChangedBody} ${fromRole} ${m.roleChangedTo} ${toRole}.`,
        m.roleChangedNote,
        m.signature,
      ].join('\n\n'),
    };
  }
}
