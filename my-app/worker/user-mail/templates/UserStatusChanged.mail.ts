import { Injectable } from '@nestjs/common';
import { html, type Mailable } from '@nestjs/mail';
import { UserStatus } from '../../../src/users/entities/User.entity.js';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

export interface UserStatusChangedData {
  firstName: string;
  status: UserStatus;
}

@Injectable()
export class UserStatusChangedMail implements Mailable<UserStatusChangedData> {
  constructor(private readonly constantMessage: ConstantMessageService) {}

  render({ firstName, status }: UserStatusChangedData) {
    const m = this.constantMessage.messages.mail;
    const active = status === UserStatus.Active;
    const body = active ? m.statusActivatedBody : m.statusDeactivatedBody;
    return {
      subject: active ? m.statusActivatedSubject : m.statusDeactivatedSubject,
      html: html`<p>${m.greeting} ${firstName},</p>
        <p>${body}</p>
        <p>${m.signature}</p>`,
      text: [`${m.greeting} ${firstName},`, body, m.signature].join('\n\n'),
    };
  }
}
