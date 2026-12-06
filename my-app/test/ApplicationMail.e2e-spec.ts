import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { InMemoryMailTransport, MailModule } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { type Job, UnrecoverableError } from 'bullmq';
import { DataSource } from 'typeorm';
import { QUEUES } from '../src/config/queue.config.js';
import { APPLICATION_JOBS } from '../src/merchant-applications/applicationJobs.js';
import { ApplicationDecision } from '../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { MerchantApplication } from '../src/merchant-applications/entities/MerchantApplication.entity.js';
import { RiskCheck } from '../src/merchant-applications/entities/RiskCheck.entity.js';
import { Permission } from '../src/permissions/entities/Permission.entity.js';
import { Role } from '../src/roles/entities/Role.entity.js';
import { RolePermission } from '../src/roles/entities/RolePermission.entity.js';
import { User } from '../src/users/entities/User.entity.js';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import { ApplicationMailProcessor } from '../worker/application-mail/ApplicationMail.processor.js';
import { ApplicationDecidedMail } from '../worker/application-mail/templates/ApplicationDecided.mail.js';
import { ApplicationRiskReviewedMail } from '../worker/application-mail/templates/ApplicationRiskReviewed.mail.js';
import { ReviewerAssignedMail } from '../worker/application-mail/templates/ReviewerAssigned.mail.js';
import { ApplicationSubmittedMail } from '../worker/application-mail/templates/ApplicationSubmitted.mail.js';
import { resetTestDatabase, testDatabaseUrl } from './support/testDatabase.js';

const job = (name: string, data: object) =>
  ({
    id: 'job-1',
    name,
    data,
    attemptsMade: 0,
    timestamp: Date.now(),
  }) as unknown as Job;

// The real processor and recipient query against the test database; mail goes to memory
describe('Application mail worker (e2e, real database)', () => {
  const transport = new InMemoryMailTransport();
  const queue = { addBulk: vi.fn() };
  let dataSource: DataSource;
  let processor: ApplicationMailProcessor;
  let close: () => Promise<void>;
  let salesId: string;
  let applicationId: string;

  const insertUser = async (
    email: string,
    role: string,
    firstName = 'Test',
  ) => {
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "users" ("first_name", "last_name", "email", "password", "role_id")
       SELECT $3::varchar, 'User', $1::varchar, 'x', r."id" FROM "roles" r WHERE r."name" = $2::varchar
       RETURNING "id"`,
      [email, role, firstName],
    );
    return id;
  };

  const fanOut = (submissionNumber = 1) =>
    processor.process(
      job(APPLICATION_JOBS.SUBMITTED, {
        applicationId,
        submissionNumber,
        submittedById: salesId,
      }),
    );

  const send = (recipientId: string, submissionNumber = 1) =>
    processor.process(
      job(APPLICATION_JOBS.SUBMITTED_SEND, {
        applicationId,
        submissionNumber,
        submittedById: salesId,
        recipientId,
      }),
    );

  beforeAll(async () => {
    await resetTestDatabase();
    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: testDatabaseUrl(),
          autoLoadEntities: true,
        }),
        TypeOrmModule.forFeature([
          MerchantApplication,
          RiskCheck,
          ApplicationDecision,
          User,
          Role,
          RolePermission,
          Permission,
        ]),
        MailModule.forRoot({
          transport,
          from: 'Merchant Payment Application Management System <no-reply@merchant-payments.test>',
          retry: false,
        }),
      ],
      providers: [
        ApplicationMailProcessor,
        ApplicationSubmittedMail,
        ApplicationRiskReviewedMail,
        ReviewerAssignedMail,
        ApplicationDecidedMail,
        ConstantMessageService,
        { provide: getQueueToken(QUEUES.APPLICATION_MAIL), useValue: queue },
        {
          provide: ConfigService,
          useValue: { get: () => 'http://localhost:3000' },
        },
      ],
    }).compile();
    const app = await moduleRef.init();
    close = () => app.close();
    dataSource = moduleRef.get(DataSource);
    processor = moduleRef.get(ApplicationMailProcessor);

    salesId = await insertUser('sam@test.test', 'SALES', 'Sam');
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "merchant_applications"
         ("business_name", "legal_business_name", "business_type", "owner_name", "owner_email",
          "owner_phone", "currency", "monthly_volume_minor", "average_ticket_minor",
          "status", "submission_number", "created_by_id")
       VALUES ('Blue Fern Cafe', 'Blue Fern Cafe Pty Ltd', 'PRIVATE_COMPANY', 'Olive Owner',
               'owner@example.test', '+1 555 0114', 'USD', 1000000, 2500, 'SUBMITTED', 1, $1)
       RETURNING "id"`,
      [salesId],
    );
    applicationId = id;
  });

  afterAll(async () => {
    await close();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    transport.clear();
  });

  it('sends nothing when no user can manage applications', async () => {
    await insertUser('reviewer@test.test', 'REVIEWER');

    expect(await fanOut()).toEqual({ skipped: 'no recipients' });
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('queues one send per active manager, keyed by recipient', async () => {
    const first = await insertUser('admin-one@test.test', 'ADMIN');
    const second = await insertUser('admin-two@test.test', 'ADMIN');
    const inactive = await insertUser('admin-off@test.test', 'ADMIN');
    await dataSource.query(
      `UPDATE "users" SET "status" = 'INACTIVE' WHERE "id" = $1`,
      [inactive],
    );

    expect(await fanOut(2)).toEqual({ recipients: 2 });

    const [jobs] = queue.addBulk.mock.calls[0];
    expect(jobs).toHaveLength(2);
    expect(jobs).toEqual(
      expect.arrayContaining(
        [first, second].map((recipientId) => ({
          name: APPLICATION_JOBS.SUBMITTED_SEND,
          data: {
            applicationId,
            submissionNumber: 2,
            submittedById: salesId,
            recipientId,
          },
          opts: {
            jobId: `application-submitted-${applicationId}-2-${recipientId}`,
          },
        })),
      ),
    );
  });

  it('emails one recipient without the owner contact details', async () => {
    const managerId = await insertUser('manager@test.test', 'ADMIN', 'Maya');

    await send(managerId);

    expect(transport.mails).toHaveLength(1);
    const mail = transport.assertSent({ to: 'manager@test.test' });
    expect(mail.subject).toBe('New merchant application: Blue Fern Cafe');
    expect(mail.text).toContain('Hi Maya,');
    expect(mail.text).toContain(
      'A new merchant application has been submitted and sent for risk analysis.',
    );
    expect(mail.text).toContain('Legal name: Blue Fern Cafe Pty Ltd');
    expect(mail.text).toContain('Submitted by: Sam User');
    expect(mail.text).toContain(
      'Once the risk analysis is complete, please assign a reviewer',
    );
    expect(mail.text).not.toContain('The risk check runs automatically');
    expect(mail.text).toMatch(
      /Regards,\nMerchant Payment Application Management System$/,
    );
    expect(mail.text).not.toContain('owner@example.test');
    expect(mail.text).not.toContain('555 0114');
  });

  it('says resubmitted for a later submission', async () => {
    const managerId = await insertUser('manager-two@test.test', 'ADMIN');

    await send(managerId, 2);

    const mail = transport.assertSent({ to: 'manager-two@test.test' });
    expect(mail.subject).toBe(
      'Merchant application resubmitted: Blue Fern Cafe',
    );
    expect(mail.text).toContain(
      'A merchant application has been resubmitted and sent for risk analysis.',
    );
  });

  it('shows the submit time in a readable UTC format', async () => {
    const managerId = await insertUser('manager-three@test.test', 'ADMIN');

    await processor.process({
      ...job(APPLICATION_JOBS.SUBMITTED_SEND, {
        applicationId,
        submissionNumber: 1,
        submittedById: salesId,
        recipientId: managerId,
      }),
      timestamp: Date.UTC(2026, 11, 6, 18, 44, 50),
    } as unknown as Job);

    expect(
      transport.assertSent({ to: 'manager-three@test.test' }).text,
    ).toContain('Submitted at: 6 Dec 2026, 18:44 UTC');
  });

  describe('after the risk check', () => {
    let managerId: string;

    // an application at submission 1 whose risk check ended as given
    const reviewedApplication = async (check: {
      status: string;
      riskLevel?: string;
      score?: number;
      reasons?: string[];
      lastError?: string;
    }) => {
      const [{ id }] = await dataSource.query<{ id: string }[]>(
        `INSERT INTO "merchant_applications"
           ("business_name", "legal_business_name", "business_type", "owner_name", "owner_email",
            "owner_phone", "currency", "monthly_volume_minor", "average_ticket_minor",
            "status", "submission_number", "created_by_id")
         VALUES ('Harbour Tools', 'Harbour Tools Ltd', 'SOLE_PROPRIETOR', 'Olive Owner',
                 'owner@example.test', '+1 555 0114', 'USD', 1000000, 90000, 'IN_REVIEW', 1, $1)
         RETURNING "id"`,
        [salesId],
      );
      await dataSource.query(
        `INSERT INTO "risk_checks"
           ("application_id", "submission_number", "provider", "status", "risk_level", "score", "reasons", "last_error")
         VALUES ($1, 1, 'fake-kyb', $2, $3, $4, $5, $6)`,
        [
          id,
          check.status,
          check.riskLevel ?? null,
          check.score ?? null,
          JSON.stringify(check.reasons ?? []),
          check.lastError ?? null,
        ],
      );
      return id;
    };

    const sendResult = (id: string, submissionNumber = 1) =>
      processor.process(
        job(APPLICATION_JOBS.RISK_REVIEWED_SEND, {
          applicationId: id,
          submissionNumber,
          recipientId: managerId,
        }),
      );

    beforeAll(async () => {
      managerId = await insertUser('risk-manager@test.test', 'ADMIN', 'Demo');
    });

    it('queues one result email per active manager', async () => {
      const id = await reviewedApplication({
        status: 'COMPLETED',
        riskLevel: 'LOW',
        score: 20,
      });

      await processor.process(
        job(APPLICATION_JOBS.RISK_REVIEWED, {
          applicationId: id,
          submissionNumber: 1,
        }),
      );

      const [jobs] = queue.addBulk.mock.calls[0];
      expect(jobs).toContainEqual({
        name: APPLICATION_JOBS.RISK_REVIEWED_SEND,
        data: {
          applicationId: id,
          submissionNumber: 1,
          recipientId: managerId,
        },
        opts: { jobId: `application-risk-reviewed-${id}-1-${managerId}` },
      });
    });

    it('tells managers a LOW or MEDIUM application passed and is ready for a reviewer', async () => {
      const id = await reviewedApplication({
        status: 'COMPLETED',
        riskLevel: 'MEDIUM',
        score: 50,
      });

      await sendResult(id);

      const mail = transport.assertSent({ to: 'risk-manager@test.test' });
      expect(mail.subject).toBe('Risk check passed: Harbour Tools');
      expect(mail.text).toContain('Hi Demo,');
      expect(mail.text).toContain('has passed the automatic risk check');
      expect(mail.text).toContain('Risk level: MEDIUM (score 50)');
      expect(mail.text).toContain('Please assign a reviewer');
      expect(mail.text).not.toContain('Reasons');
      expect(mail.text).toMatch(
        /Regards,\nMerchant Payment Application Management System$/,
      );
    });

    it('tells managers a HIGH application did not pass, with the reasons', async () => {
      const id = await reviewedApplication({
        status: 'COMPLETED',
        riskLevel: 'HIGH',
        score: 70,
        reasons: ['HIGH_AVERAGE_TICKET', 'SOLE_PROPRIETOR'],
      });

      await sendResult(id);

      const mail = transport.assertSent({ to: 'risk-manager@test.test' });
      expect(mail.subject).toBe('Risk check did not pass: Harbour Tools');
      expect(mail.text).toContain('did not pass the automatic risk check');
      expect(mail.text).toContain('Risk level: HIGH (score 70)');
      expect(mail.text).toContain('- Average ticket is above 500.00 USD');
      expect(mail.text).toContain('- The business is a sole proprietorship');
      expect(mail.text).not.toContain('owner@example.test');
    });

    it('tells managers when the risk check could not be completed, and why', async () => {
      const id = await reviewedApplication({
        status: 'FAILED',
        lastError: 'KYB provider unavailable',
      });

      await sendResult(id);

      const mail = transport.assertSent({ to: 'risk-manager@test.test' });
      expect(mail.subject).toBe('Risk check did not pass: Harbour Tools');
      expect(mail.text).toContain(
        '- The risk check could not be completed after every retry (KYB provider unavailable)',
      );
      expect(mail.text).toContain('Risk level: not available');
    });

    it('sends nothing for a submission that has since been replaced', async () => {
      const id = await reviewedApplication({
        status: 'COMPLETED',
        riskLevel: 'LOW',
        score: 20,
      });
      await dataSource.query(
        `UPDATE "merchant_applications" SET "submission_number" = 2 WHERE "id" = $1`,
        [id],
      );

      expect(await sendResult(id)).toEqual({ skipped: 'stale submission' });
      expect(transport.mails).toHaveLength(0);
    });
  });

  describe('reviewer and decision emails', () => {
    let reviewerId: string;
    let adminId: string;

    // an IN_REVIEW application, risk MEDIUM, assigned to the reviewer, created by Sam
    const assignedApplication = async () => {
      const [{ id }] = await dataSource.query<{ id: string }[]>(
        `INSERT INTO "merchant_applications"
           ("business_name", "legal_business_name", "business_type", "owner_name", "owner_email",
            "owner_phone", "currency", "monthly_volume_minor", "average_ticket_minor",
            "status", "risk_status", "submission_number", "created_by_id", "assigned_reviewer_id")
         VALUES ('Fern Bakery', 'Fern Bakery Ltd', 'PRIVATE_COMPANY', 'Olive Owner',
                 'owner@example.test', '+1 555 0114', 'USD', 1000000, 2500,
                 'IN_REVIEW', 'MEDIUM', 1, $1, $2)
         RETURNING "id"`,
        [salesId, reviewerId],
      );
      return id;
    };

    const recordDecision = async (
      id: string,
      decision: string,
      note: string | null,
    ) => {
      await dataSource.query(
        `UPDATE "merchant_applications" SET "status" = $2 WHERE "id" = $1`,
        [id, decision],
      );
      const [{ id: decisionId }] = await dataSource.query<{ id: string }[]>(
        `INSERT INTO "application_decisions" ("application_id", "reviewer_id", "decision", "note")
         VALUES ($1, $2, $3, $4) RETURNING "id"`,
        [id, reviewerId, decision, note],
      );
      return decisionId;
    };

    beforeAll(async () => {
      reviewerId = await insertUser('rita@test.test', 'REVIEWER', 'Rita');
      adminId = await insertUser('assigning-admin@test.test', 'ADMIN', 'Ada');
    });

    it('asks the assigned reviewer to review, with the details and risk level', async () => {
      const id = await assignedApplication();

      await processor.process(
        job(APPLICATION_JOBS.REVIEWER_ASSIGNED, {
          applicationId: id,
          reviewerId,
          assignedById: adminId,
        }),
      );

      const mail = transport.assertSent({ to: 'rita@test.test' });
      expect(mail.subject).toBe(
        'Merchant application assigned to you: Fern Bakery',
      );
      expect(mail.text).toContain('Hi Rita,');
      expect(mail.text).toContain(
        'Ada User has assigned you to review the merchant application below.',
      );
      expect(mail.text).toContain('Legal name: Fern Bakery Ltd');
      expect(mail.text).toContain('Risk level: MEDIUM');
      expect(mail.text).toContain(
        'Please review the application and record your decision',
      );
      expect(mail.text).not.toContain('owner@example.test');
      expect(mail.text).toMatch(
        /Regards,\nMerchant Payment Application Management System$/,
      );
    });

    it('sends nothing to a reviewer who has been replaced since', async () => {
      const id = await assignedApplication();
      const other = await insertUser('other-reviewer@test.test', 'REVIEWER');
      await dataSource.query(
        `UPDATE "merchant_applications" SET "assigned_reviewer_id" = $2 WHERE "id" = $1`,
        [id, other],
      );

      expect(
        await processor.process(
          job(APPLICATION_JOBS.REVIEWER_ASSIGNED, {
            applicationId: id,
            reviewerId,
            assignedById: adminId,
          }),
        ),
      ).toEqual({ skipped: 'no longer assigned' });
      expect(transport.mails).toHaveLength(0);
    });

    it('tells the creator their application was approved', async () => {
      const id = await assignedApplication();
      const decisionId = await recordDecision(id, 'APPROVED', null);

      await processor.process(
        job(APPLICATION_JOBS.DECIDED, { applicationId: id, decisionId }),
      );

      const mail = transport.assertSent({ to: 'sam@test.test' });
      expect(mail.subject).toBe('Merchant application approved: Fern Bakery');
      expect(mail.text).toContain('Hi Sam,');
      expect(mail.text).toContain(
        'Rita User has reviewed your merchant application and approved it.',
      );
      expect(mail.text).toContain('Decision: Approved');
      expect(mail.text).not.toContain('Reviewer note');
      expect(mail.text).toContain('No further action is needed');
    });

    it("gives the creator the reviewer's reason when more information is needed", async () => {
      const id = await assignedApplication();
      const decisionId = await recordDecision(
        id,
        'INFO_REQUESTED',
        'Upload proof of address',
      );

      await processor.process(
        job(APPLICATION_JOBS.DECIDED, { applicationId: id, decisionId }),
      );

      const mail = transport.assertSent({ to: 'sam@test.test' });
      expect(mail.subject).toBe(
        'More information needed for merchant application: Fern Bakery',
      );
      expect(mail.text).toContain('requested more information');
      expect(mail.text).toContain('Decision: More information requested');
      expect(mail.text).toContain('Reviewer note: Upload proof of address');
      expect(mail.text).toContain(
        'Please update the application with the requested information and submit it again.',
      );
    });

    it("gives the creator the reviewer's reason for a rejection", async () => {
      const id = await assignedApplication();
      const decisionId = await recordDecision(
        id,
        'REJECTED',
        'Business type not supported',
      );

      await processor.process(
        job(APPLICATION_JOBS.DECIDED, { applicationId: id, decisionId }),
      );

      const mail = transport.assertSent({ to: 'sam@test.test' });
      expect(mail.subject).toBe('Merchant application rejected: Fern Bakery');
      expect(mail.text).toContain('Decision: Rejected');
      expect(mail.text).toContain('Reviewer note: Business type not supported');
    });

    it('escapes the reviewer note in the HTML body', async () => {
      const id = await assignedApplication();
      const decisionId = await recordDecision(
        id,
        'REJECTED',
        '<script>alert(1)</script>',
      );

      await processor.process(
        job(APPLICATION_JOBS.DECIDED, { applicationId: id, decisionId }),
      );

      const html = String(transport.assertSent({ to: 'sam@test.test' }).html);
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;');
    });
  });

  it('skips a recipient who no longer exists', async () => {
    expect(await send('00000000-0000-4000-8000-000000000000')).toEqual({
      skipped: 'recipient or application not found',
    });
    expect(transport.mails).toHaveLength(0);
  });

  it('fails an unknown job type for good instead of retrying it', async () => {
    await expect(
      processor.process(job('application.unknown', {})),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
