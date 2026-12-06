import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job, Queue } from 'bullmq';
import { DataSource, Not, Repository } from 'typeorm';
import { AuditLogsService } from '../../src/audit-logs/AuditLogs.service.js';
import { QUEUES } from '../../src/config/queue.config.js';
import {
  APPLICATION_JOBS,
  type RiskReviewedJob,
  type RiskReviewJob,
} from '../../src/merchant-applications/applicationJobs.js';
import {
  ApplicationStatus,
  MerchantApplication,
  RiskStatus,
} from '../../src/merchant-applications/entities/MerchantApplication.entity.js';
import {
  RiskCheck,
  RiskCheckStatus,
} from '../../src/merchant-applications/entities/RiskCheck.entity.js';
import { FakeKybProvider } from './FakeKybProvider.js';

type RiskReviewResult = { skipped: string } | { level: RiskStatus };

// Runs the KYB check for one submission. Safe to run twice for the same job:
// the risk_checks row is keyed on (application, submission) and a completed one is never redone.
// A thrown error makes BullMQ retry with backoff (queue.config.ts).
@Processor(QUEUES.RISK_REVIEW)
export class RiskReviewProcessor extends WorkerHost {
  private readonly logger = new Logger(RiskReviewProcessor.name);

  constructor(
    @InjectRepository(MerchantApplication)
    private readonly applications: Repository<MerchantApplication>,
    @InjectRepository(RiskCheck)
    private readonly riskChecks: Repository<RiskCheck>,
    private readonly dataSource: DataSource,
    private readonly provider: FakeKybProvider,
    private readonly audit: AuditLogsService,
    @InjectQueue(QUEUES.APPLICATION_MAIL) private readonly mailQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<RiskReviewJob>): Promise<RiskReviewResult> {
    const { applicationId, submissionNumber } = job.data;
    const application = await this.applications.findOneBy({
      id: applicationId,
    });
    if (!application) return { skipped: 'application not found' };
    // the API queues the job just before its transaction commits
    if (application.submissionNumber < submissionNumber) {
      throw new Error('submission not committed yet');
    }
    // resubmitted since: the newer job owns the result
    if (application.submissionNumber > submissionNumber) {
      return { skipped: 'stale submission' };
    }

    await this.riskChecks
      .createQueryBuilder()
      .insert()
      .values({ applicationId, submissionNumber, provider: this.provider.name })
      .orIgnore()
      .execute();
    const check = await this.riskChecks.findOneByOrFail({
      applicationId,
      submissionNumber,
    });
    if (check.status === RiskCheckStatus.Completed) {
      return { skipped: 'already completed' };
    }
    await this.riskChecks.increment({ id: check.id }, 'attempts', 1);

    let result;
    try {
      result = await this.provider.check(application);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.riskChecks.update(check.id, { lastError: message });
      throw error;
    }

    // the provider can take a while: only apply the result if this submission
    // is still the one under review and no other run has completed it meanwhile
    const applied = await this.dataSource.transaction(async (manager) => {
      const checkUpdate = await manager.update(
        RiskCheck,
        { id: check.id, status: Not(RiskCheckStatus.Completed) },
        {
          status: RiskCheckStatus.Completed,
          providerReference: result.reference,
          score: result.score,
          riskLevel: result.level,
          reasons: result.reasons,
          lastError: null,
          completedAt: new Date(),
        },
      );
      if (!checkUpdate.affected) return false;
      const applicationUpdate = await manager
        .createQueryBuilder()
        .update(MerchantApplication)
        .set({ riskStatus: result.level, status: ApplicationStatus.InReview })
        .where('id = :applicationId', { applicationId })
        .andWhere('submission_number = :submissionNumber', { submissionNumber })
        .andWhere('status = :submitted', {
          submitted: ApplicationStatus.Submitted,
        })
        .execute();
      if (!applicationUpdate.affected) return false;
      await this.audit.record(manager, {
        action: 'risk_check.completed',
        auditable: ['merchant_application', applicationId],
        actorId: null,
        metadata: {
          submissionNumber,
          riskLevel: result.level,
          score: result.score,
          attempts: check.attempts + 1,
        },
      });
      return true;
    });
    if (!applied) return { skipped: 'stale submission' };
    await this.notifyManagers(job.data);
    return { level: result.level };
  }

  // Out of retries, whatever failed (the provider, the database, a lost lock): the
  // application waits in SUBMITTED with risk FAILED until someone acts. BullMQ has
  // already counted the attempt when it emits this event.
  @OnWorkerEvent('failed')
  async onFailed(job: Job<RiskReviewJob>) {
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    const { applicationId, submissionNumber } = job.data;
    // a rolled-back or superseded submission has nothing to mark
    const marked = await this.dataSource.transaction(async (manager) => {
      const applicationUpdate = await manager
        .createQueryBuilder()
        .update(MerchantApplication)
        .set({ riskStatus: RiskStatus.Failed })
        .where('id = :applicationId', { applicationId })
        .andWhere('submission_number = :submissionNumber', { submissionNumber })
        .andWhere('status = :submitted', {
          submitted: ApplicationStatus.Submitted,
        })
        .execute();
      if (!applicationUpdate.affected) return false;
      this.logger.warn('Risk check failed after every retry', {
        applicationId,
        submissionNumber,
      });
      await manager.update(
        RiskCheck,
        {
          applicationId,
          submissionNumber,
          status: Not(RiskCheckStatus.Completed),
        },
        { status: RiskCheckStatus.Failed },
      );
      await this.audit.record(manager, {
        action: 'risk_check.failed',
        auditable: ['merchant_application', applicationId],
        actorId: null,
        metadata: { submissionNumber },
      });
      return true;
    });
    if (marked) await this.notifyManagers(job.data);
  }

  // The result is already saved, so a missed email is logged rather than failing the job
  // (a retry would find the check COMPLETED and never send it anyway)
  private async notifyManagers({
    applicationId,
    submissionNumber,
  }: RiskReviewJob) {
    try {
      await this.mailQueue.add(
        APPLICATION_JOBS.RISK_REVIEWED,
        { applicationId, submissionNumber } satisfies RiskReviewedJob,
        {
          jobId: `application-risk-reviewed-${applicationId}-${submissionNumber}`,
        },
      );
    } catch (error) {
      this.logger.error(`Could not queue ${APPLICATION_JOBS.RISK_REVIEWED}`, {
        error: String(error),
      });
    }
  }
}
