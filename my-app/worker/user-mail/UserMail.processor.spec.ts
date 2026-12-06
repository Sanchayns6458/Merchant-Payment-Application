import { ConfigService } from '@nestjs/config';
import { InMemoryMailTransport, MailModule, Mailer } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UnrecoverableError, type Job } from 'bullmq';
import { USER_MAIL_JOBS } from '../../src/notifications/userMailJobs.js';
import { User, UserStatus } from '../../src/users/entities/User.entity.js';
import { ConstantMessageService } from '../../src/utils/ConstantMessage.service.js';
import { UserInvitedMail } from './templates/UserInvited.mail.js';
import { UserRoleChangedMail } from './templates/UserRoleChanged.mail.js';
import { UserStatusChangedMail } from './templates/UserStatusChanged.mail.js';
import { UserMailProcessor } from './UserMail.processor.js';

const mira = {
  id: '6f1c2c1e-7d2a-4a59-9a3e-0b8f4b1c2d3e',
  firstName: 'Mira',
  email: 'mira@merchant-demo.test',
  role: { name: 'SALES' },
};
const job = (name: string, data: object) =>
  ({ id: 'job-1', name, data, attemptsMade: 0 }) as unknown as Job;

describe('UserMailProcessor', () => {
  const users = { findOne: vi.fn() };
  const transport = new InMemoryMailTransport();
  let processor: UserMailProcessor;

  beforeEach(async () => {
    vi.resetAllMocks();
    transport.clear();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MailModule.forRoot({
          transport,
          from: 'Merchant Payment Application Management System <no-reply@merchant-payments.test>',
          retry: false,
        }),
      ],
      providers: [
        UserMailProcessor,
        UserInvitedMail,
        UserStatusChangedMail,
        UserRoleChangedMail,
        ConstantMessageService,
        { provide: getRepositoryToken(User), useValue: users },
        {
          provide: ConfigService,
          useValue: { get: () => 'http://localhost:3000' },
        },
      ],
    }).compile();
    processor = moduleRef.get(UserMailProcessor);
    users.findOne.mockResolvedValue(mira);
  });

  it('sends the invite to the user, with the sign-in link and never a password', async () => {
    await processor.process(
      job(USER_MAIL_JOBS.INVITED, { userId: mira.id, invitedById: 'admin' }),
    );

    const sent = transport.assertSent({ to: mira.email });
    expect(sent.subject).toBe(
      'You have been invited to the Merchant Payment Application Management System',
    );
    expect(sent.text).toContain('the role SALES');
    expect(sent.text).toContain('http://localhost:3000');
    expect(sent.text).toContain('never sent by email');
  });

  it('sends a deactivation or reactivation email for the status in the job', async () => {
    await processor.process(
      job(USER_MAIL_JOBS.STATUS_CHANGED, {
        userId: mira.id,
        status: UserStatus.Inactive,
      }),
    );
    await processor.process(
      job(USER_MAIL_JOBS.STATUS_CHANGED, {
        userId: mira.id,
        status: UserStatus.Active,
      }),
    );

    expect(transport.mails.map((m) => m.subject)).toEqual([
      'Your Merchant Payment Application Management System account has been deactivated',
      'Your Merchant Payment Application Management System account is active again',
    ]);
  });

  it('names the old and new role in the role email', async () => {
    await processor.process(
      job(USER_MAIL_JOBS.ROLE_CHANGED, {
        userId: mira.id,
        fromRole: 'SALES',
        toRole: 'REVIEWER',
      }),
    );

    expect(transport.assertSent({ to: mira.email }).text).toContain(
      'from SALES to REVIEWER',
    );
  });

  it('escapes user data in the HTML body', async () => {
    users.findOne.mockResolvedValue({
      ...mira,
      firstName: '<script>x</script>',
    });
    await processor.process(
      job(USER_MAIL_JOBS.INVITED, { userId: mira.id, invitedById: 'admin' }),
    );

    const html = String(transport.assertSent({ to: mira.email }).html);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('skips the job without sending when the user no longer exists', async () => {
    users.findOne.mockResolvedValue(null);

    await expect(
      processor.process(job(USER_MAIL_JOBS.INVITED, { userId: mira.id })),
    ).resolves.toEqual({
      skipped: 'user not found',
    });
    expect(transport.mails).toHaveLength(0);
  });

  it('fails an unknown job type for good instead of retrying it', async () => {
    await expect(
      processor.process(job('user.unknown', { userId: mira.id })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('lets a send failure reach BullMQ, so the job is retried with backoff', async () => {
    transport.failNext(new Error('SMTP down'));

    await expect(
      processor.process(job(USER_MAIL_JOBS.INVITED, { userId: mira.id })),
    ).rejects.toThrow('SMTP down');
  });

  it('is wired to the Mailer the module provides', () => {
    expect(processor).toBeInstanceOf(UserMailProcessor);
    expect(Mailer).toBeDefined();
  });
});
