import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { AuditLogsModule } from '../src/audit-logs/AuditLogs.module.js';
import { ApplicationDecision } from '../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { MerchantApplication } from '../src/merchant-applications/entities/MerchantApplication.entity.js';
import { RiskCheck } from '../src/merchant-applications/entities/RiskCheck.entity.js';
import { Permission } from '../src/permissions/entities/Permission.entity.js';
import { Role } from '../src/roles/entities/Role.entity.js';
import { RolePermission } from '../src/roles/entities/RolePermission.entity.js';
import { User } from '../src/users/entities/User.entity.js';
import { QUEUES } from '../src/config/queue.config.js';
import {
  APPLICATION_JOBS,
  type RiskReviewJob,
} from '../src/merchant-applications/applicationJobs.js';
import { FakeKybProvider } from '../worker/risk-review/FakeKybProvider.js';
import { RiskReviewProcessor } from '../worker/risk-review/RiskReview.processor.js';
import { resetTestDatabase, testDatabaseUrl } from './support/testDatabase.js';

const job = (data: RiskReviewJob, attemptsMade = 0) =>
  ({
    id: `risk-review-${data.applicationId}-${data.submissionNumber}`,
    data,
    attemptsMade,
    opts: { attempts: 5 },
  }) as unknown as Job<RiskReviewJob>;

// The real processor against the test database; only the KYB provider is stubbed when a test needs it to fail
describe('Risk review worker (e2e, real database)', () => {
  const mailQueue = { add: vi.fn() };
  let dataSource: DataSource;
  let processor: RiskReviewProcessor;
  let provider: FakeKybProvider;
  let creatorId: string;
  let close: () => Promise<void>;

  const submittedApplication = async (submissionNumber = 1) => {
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "merchant_applications"
         ("business_name", "legal_business_name", "business_type", "owner_name", "owner_email",
          "owner_phone", "currency", "monthly_volume_minor", "average_ticket_minor",
          "status", "risk_status", "submission_number", "created_by_id")
       VALUES ('Blue Fern Cafe', 'Blue Fern Cafe Pty Ltd', 'PRIVATE_COMPANY', 'Olive Owner',
               'owner@example.test', '+1 555 0114', 'USD', 1000000, 2500,
               'SUBMITTED', 'PENDING', $1, $2)
       RETURNING "id"`,
      [submissionNumber, creatorId],
    );
    return id;
  };

  const applicationRow = async (id: string) =>
    (
      await dataSource.query<{ status: string; risk_status: string }[]>(
        `SELECT "status", "risk_status" FROM "merchant_applications" WHERE "id" = $1`,
        [id],
      )
    )[0];

  const checksFor = (id: string) =>
    dataSource.query<
      {
        status: string;
        attempts: number;
        risk_level: string;
        last_error: string;
      }[]
    >(`SELECT * FROM "risk_checks" WHERE "application_id" = $1`, [id]);

  const auditActionsFor = async (id: string) =>
    (
      await dataSource.query<{ action: string; actor_id: string | null }[]>(
        `SELECT "action", "actor_id" FROM "audit_logs" WHERE "auditable_id" = $1 ORDER BY "created_at"`,
        [id],
      )
    ).map((row) => `${row.action}:${row.actor_id ?? 'system'}`);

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
        AuditLogsModule,
      ],
      providers: [
        RiskReviewProcessor,
        FakeKybProvider,
        { provide: ConfigService, useValue: { get: () => 0 } },
        {
          provide: getQueueToken(QUEUES.APPLICATION_MAIL),
          useValue: mailQueue,
        },
      ],
    }).compile();
    const app = await moduleRef.init();
    close = () => app.close();
    dataSource = moduleRef.get(DataSource);
    processor = moduleRef.get(RiskReviewProcessor);
    provider = moduleRef.get(FakeKybProvider);

    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "users" ("first_name", "last_name", "email", "password", "role_id")
       SELECT 'Sam', 'Sales', 'sam@test.test', 'x', r."id" FROM "roles" r WHERE r."name" = 'SALES'
       RETURNING "id"`,
    );
    creatorId = id;
  });

  afterAll(async () => {
    await close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mailQueue.add.mockReset();
  });

  const managerEmailsQueued = (id: string) =>
    mailQueue.add.mock.calls.filter(
      ([name, data]) =>
        name === APPLICATION_JOBS.RISK_REVIEWED && data.applicationId === id,
    );

  it('moves the application to IN_REVIEW with the risk level', async () => {
    const id = await submittedApplication();

    const result = await processor.process(
      job({ applicationId: id, submissionNumber: 1 }),
    );

    expect(result).toEqual({ level: 'LOW' });
    expect(await applicationRow(id)).toEqual({
      status: 'IN_REVIEW',
      risk_status: 'LOW',
    });
    expect(await checksFor(id)).toEqual([
      expect.objectContaining({
        status: 'COMPLETED',
        attempts: 1,
        risk_level: 'LOW',
      }),
    ]);
    expect(await auditActionsFor(id)).toEqual(['risk_check.completed:system']);
  });

  it('does nothing for a check that already completed', async () => {
    const id = await submittedApplication();
    await processor.process(job({ applicationId: id, submissionNumber: 1 }));

    const again = await processor.process(
      job({ applicationId: id, submissionNumber: 1 }),
    );

    expect(again).toEqual({ skipped: 'already completed' });
    expect(await checksFor(id)).toEqual([
      expect.objectContaining({ attempts: 1 }),
    ]);
    expect(await auditActionsFor(id)).toHaveLength(1);
  });

  it('skips a job whose submission was superseded', async () => {
    const id = await submittedApplication(2);

    const result = await processor.process(
      job({ applicationId: id, submissionNumber: 1 }),
    );

    expect(result).toEqual({ skipped: 'stale submission' });
    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'PENDING',
    });
    expect(await checksFor(id)).toEqual([]);
  });

  it('retries when the submission is not committed yet', async () => {
    const id = await submittedApplication(0);

    await expect(
      processor.process(job({ applicationId: id, submissionNumber: 1 })),
    ).rejects.toThrow('submission not committed yet');
    expect(await checksFor(id)).toEqual([]);
  });

  it('keeps PENDING and rethrows on an earlier failed attempt', async () => {
    const id = await submittedApplication();
    vi.spyOn(provider, 'check').mockRejectedValue(
      new Error('KYB provider unavailable'),
    );

    await expect(
      processor.process(job({ applicationId: id, submissionNumber: 1 }, 1)),
    ).rejects.toThrow('KYB provider unavailable');
    // BullMQ counts the attempt before it emits 'failed'
    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 2),
    );

    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'PENDING',
    });
    expect(await checksFor(id)).toEqual([
      expect.objectContaining({
        status: 'PENDING',
        attempts: 1,
        last_error: 'KYB provider unavailable',
      }),
    ]);
  });

  it('marks the check and the application FAILED on the last attempt', async () => {
    const id = await submittedApplication();
    vi.spyOn(provider, 'check').mockRejectedValue(
      new Error('KYB provider unavailable'),
    );

    await expect(
      processor.process(job({ applicationId: id, submissionNumber: 1 }, 4)),
    ).rejects.toThrow('KYB provider unavailable');
    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 5),
    );

    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'FAILED',
    });
    expect(await checksFor(id)).toEqual([
      expect.objectContaining({ status: 'FAILED' }),
    ]);
    expect(await auditActionsFor(id)).toEqual(['risk_check.failed:system']);
  });

  it('marks the application FAILED when the last attempt fails for any reason', async () => {
    // e.g. the database dropped before the check row was even written
    const id = await submittedApplication();

    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 5),
    );

    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'FAILED',
    });
    expect(await auditActionsFor(id)).toEqual(['risk_check.failed:system']);
  });

  it('ignores the failure of a job whose submission was rolled back or superseded', async () => {
    const id = await submittedApplication(2);

    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 5),
    );

    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'PENDING',
    });
    expect(await auditActionsFor(id)).toEqual([]);
  });

  it('applies nothing when the application was resubmitted while the provider ran', async () => {
    const id = await submittedApplication();
    const check = provider.check.bind(provider);
    vi.spyOn(provider, 'check').mockImplementation(async (application) => {
      await dataSource.query(
        `UPDATE "merchant_applications" SET "submission_number" = 2 WHERE "id" = $1`,
        [id],
      );
      return check(application);
    });

    const result = await processor.process(
      job({ applicationId: id, submissionNumber: 1 }),
    );

    expect(result).toEqual({ skipped: 'stale submission' });
    expect(await applicationRow(id)).toEqual({
      status: 'SUBMITTED',
      risk_status: 'PENDING',
    });
    expect(await auditActionsFor(id)).toEqual([]);
  });

  it('queues the manager email once the risk result is saved', async () => {
    const id = await submittedApplication();

    await processor.process(job({ applicationId: id, submissionNumber: 1 }));

    expect(managerEmailsQueued(id)).toEqual([
      [
        APPLICATION_JOBS.RISK_REVIEWED,
        { applicationId: id, submissionNumber: 1 },
        { jobId: `application-risk-reviewed-${id}-1` },
      ],
    ]);
  });

  it('queues the manager email when the check fails every retry', async () => {
    const id = await submittedApplication();

    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 5),
    );

    expect(managerEmailsQueued(id)).toHaveLength(1);
  });

  it('queues no manager email for an earlier failed attempt or a stale result', async () => {
    const id = await submittedApplication();
    await processor.onFailed(
      job({ applicationId: id, submissionNumber: 1 }, 2),
    );
    const stale = await submittedApplication(2);
    await processor.process(job({ applicationId: stale, submissionNumber: 1 }));

    expect(managerEmailsQueued(id)).toEqual([]);
    expect(managerEmailsQueued(stale)).toEqual([]);
  });

  it('keeps the risk result when the manager email cannot be queued', async () => {
    const id = await submittedApplication();
    mailQueue.add.mockRejectedValue(new Error('Connection is closed'));

    await expect(
      processor.process(job({ applicationId: id, submissionNumber: 1 })),
    ).resolves.toEqual({ level: 'LOW' });
    expect(await applicationRow(id)).toEqual({
      status: 'IN_REVIEW',
      risk_status: 'LOW',
    });
  });

  it('skips an application that no longer exists', async () => {
    const result = await processor.process(
      job({
        applicationId: '00000000-0000-4000-8000-000000000000',
        submissionNumber: 1,
      }),
    );

    expect(result).toEqual({ skipped: 'application not found' });
  });
});
