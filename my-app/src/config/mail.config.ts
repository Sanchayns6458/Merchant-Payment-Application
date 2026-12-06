import { ConfigService } from '@nestjs/config';
import { type MailModuleOptions, SmtpTransport } from '@nestjs/mail';
import type { Env } from './env.validation.js';

export const mailConfig = (
  config: ConfigService<Env, true>,
): MailModuleOptions => ({
  transport: new SmtpTransport({
    url: config.get('SMTP_URL', { infer: true }),
    startTls: config.get('SMTP_STARTTLS', { infer: true }),
    pool: true,
  }),
  from: config.get('MAIL_FROM', { infer: true }),
});
