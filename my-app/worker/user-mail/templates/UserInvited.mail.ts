import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html, type Mailable } from '@nestjs/mail';
import type { Env } from '../../../src/config/env.validation.js';
import { ConstantMessageService } from '../../../src/utils/ConstantMessage.service.js';

export interface UserInvitedData {
  firstName: string;
  email: string;
  role: string;
}

@Injectable()
export class UserInvitedMail implements Mailable<UserInvitedData> {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly constantMessage: ConstantMessageService,
  ) {}

  render({ firstName, email, role }: UserInvitedData) {
    const m = this.constantMessage.messages.mail;
    // APP_URL is validated as an http(s) URL at startup, so it is safe in an href
    const url = this.config.get('APP_URL', { infer: true });
    return {
      subject: m.invitedSubject,
      html: html`<p>${m.greeting} ${firstName},</p>
        <p>${m.invitedBody} <strong>${role}</strong>.</p>
        <p>${m.invitedSignIn} <a href="${url}">${url}</a> (${email}).</p>
        <p>${m.invitedPassword}</p>
        <p>${m.signature}</p>`,
      text: [
        `${m.greeting} ${firstName},`,
        `${m.invitedBody} ${role}.`,
        `${m.invitedSignIn} ${url} (${email}).`,
        m.invitedPassword,
        m.signature,
      ].join('\n\n'),
    };
  }
}
