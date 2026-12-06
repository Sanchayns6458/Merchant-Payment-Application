import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Mailer } from '@nestjs/mail';
import { InjectRepository } from '@nestjs/typeorm';
import { type Job, type Queue, UnrecoverableError } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { QUEUES } from '../../src/config/queue.config.js';
import {
  APPLICATION_JOBS,
  type ApplicationDecidedJob,
  type ApplicationSubmittedJob,
  type ApplicationSubmittedSendJob,
  type ReviewerAssignedJob,
  type RiskReviewedJob,
  type RiskReviewedSendJob,
} from '../../src/merchant-applications/applicationJobs.js';
import { ApplicationDecision } from '../../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { MerchantApplication } from '../../src/merchant-applications/entities/MerchantApplication.entity.js';
import {
  RiskCheck,
  RiskCheckStatus,
} from '../../src/merchant-applications/entities/RiskCheck.entity.js';
import { User } from '../../src/users/entities/User.entity.js';
import { ApplicationDecidedMail } from './templates/ApplicationDecided.mail.js';
import { ApplicationRiskReviewedMail } from './templates/ApplicationRiskReviewed.mail.js';
import { ApplicationSubmittedMail } from './templates/ApplicationSubmitted.mail.js';
import { ReviewerAssignedMail } from './templates/ReviewerAssigned.mail.js';

// Emails everyone who manages applications when one is submitted and again when its
// risk check has an outcome. Each first job only finds the recipients and queues one
// send per person; each send retries on its own, and its job id stops a retried
// fan-out from emailing anyone twice.
@Processor(QUEUES.APPLICATION_MAIL)
export class ApplicationMailProcessor extends WorkerHost {
  constructor(
    @InjectQueue(QUEUES.APPLICATION_MAIL) private readonly queue: Queue,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(MerchantApplication)
    private readonly applications: Repository<MerchantApplication>,
    @InjectRepository(RiskCheck)
    private readonly riskChecks: Repository<RiskCheck>,
    @InjectRepository(ApplicationDecision)
    private readonly decisions: Repository<ApplicationDecision>,
    private readonly dataSource: DataSource,
    private readonly mailer: Mailer,
  ) {
    super();
  }

  async process(job: Job) {
    switch (job.name) {
      case APPLICATION_JOBS.SUBMITTED: {
        const data = job.data as ApplicationSubmittedJob;
        return this.fanOut(
          APPLICATION_JOBS.SUBMITTED_SEND,
          `application-submitted-${data.applicationId}-${data.submissionNumber}`,
          data,
        );
      }
      case APPLICATION_JOBS.SUBMITTED_SEND:
        return this.send(job as Job<ApplicationSubmittedSendJob>);
      case APPLICATION_JOBS.RISK_REVIEWED: {
        const data = job.data as RiskReviewedJob;
        return this.fanOut(
          APPLICATION_JOBS.RISK_REVIEWED_SEND,
          `application-risk-reviewed-${data.applicationId}-${data.submissionNumber}`,
          data,
        );
      }
      case APPLICATION_JOBS.RISK_REVIEWED_SEND:
        return this.sendRiskResult(job.data as RiskReviewedSendJob);
      case APPLICATION_JOBS.REVIEWER_ASSIGNED:
        return this.sendReviewerAssigned(job.data as ReviewerAssignedJob);
      case APPLICATION_JOBS.DECIDED:
        return this.sendDecision(job.data as ApplicationDecidedJob);
      default:
        throw new UnrecoverableError(`Unknown job ${job.name}`);
    }
  }

  private async fanOut(
    sendJobName: string,
    jobIdPrefix: string,
    data: ApplicationSubmittedJob | RiskReviewedJob,
  ) {
    // read when the job runs, so a grant or deactivation since the submit counts
    const recipients = await this.dataSource.query<{ id: string }[]>(
      `SELECT u."id"
       FROM "users" u
       JOIN "roles" r ON r."id" = u."role_id"
       JOIN "role_permissions" rp ON rp."role_id" = r."id"
       JOIN "permissions" p ON p."id" = rp."permission_id"
       WHERE p."handle" = 'applications.manage'
         AND u."status" = 'ACTIVE'
         AND r."status" = 'ACTIVE'`,
    );
    if (recipients.length === 0) return { skipped: 'no recipients' };

    await this.queue.addBulk(
      recipients.map(({ id: recipientId }) => ({
        name: sendJobName,
        data: { ...data, recipientId },
        opts: { jobId: `${jobIdPrefix}-${recipientId}` },
      })),
    );
    return { recipients: recipients.length };
  }

  private async send(job: Job<ApplicationSubmittedSendJob>) {
    const { applicationId, submissionNumber, submittedById, recipientId } =
      job.data;
    const [recipient, application, submitter] = await Promise.all([
      this.users.findOneBy({ id: recipientId }),
      this.applications.findOneBy({ id: applicationId }),
      this.users.findOneBy({ id: submittedById }),
    ]);
    if (!recipient || !application) {
      return { skipped: 'recipient or application not found' };
    }

    await this.mailer.send(ApplicationSubmittedMail, {
      to: recipient.email,
      data: {
        recipientFirstName: recipient.firstName,
        businessName: application.businessName,
        legalBusinessName: application.legalBusinessName,
        submissionNumber,
        submittedByName: fullName(submitter),
        // the fan-out job is queued right after the submit commits
        submittedAt: new Date(job.timestamp),
      },
    });
  }

  private async sendRiskResult({
    applicationId,
    submissionNumber,
    recipientId,
  }: RiskReviewedSendJob) {
    const [recipient, application, check] = await Promise.all([
      this.users.findOneBy({ id: recipientId }),
      this.applications.findOneBy({ id: applicationId }),
      this.riskChecks.findOneBy({ applicationId, submissionNumber }),
    ]);
    if (!recipient || !application || !check) {
      return { skipped: 'recipient, application or risk check not found' };
    }
    // resubmitted since: the newer submission gets its own result email
    if (application.submissionNumber !== submissionNumber) {
      return { skipped: 'stale submission' };
    }

    await this.mailer.send(ApplicationRiskReviewedMail, {
      to: recipient.email,
      data: {
        recipientFirstName: recipient.firstName,
        businessName: application.businessName,
        legalBusinessName: application.legalBusinessName,
        currency: application.currency,
        submissionNumber,
        riskLevel: check.riskLevel,
        score: check.score,
        reasons: check.reasons,
        failure:
          check.status === RiskCheckStatus.Failed
            ? (check.lastError ?? 'unknown error')
            : null,
      },
    });
  }

  private async sendReviewerAssigned({
    applicationId,
    reviewerId,
    assignedById,
  }: ReviewerAssignedJob) {
    const [reviewer, application, assignedBy] = await Promise.all([
      this.users.findOneBy({ id: reviewerId }),
      this.applications.findOneBy({ id: applicationId }),
      this.users.findOneBy({ id: assignedById }),
    ]);
    if (!reviewer || !application) {
      return { skipped: 'reviewer or application not found' };
    }
    // reassigned before this email went out: the new reviewer gets their own
    if (application.assignedReviewerId !== reviewerId) {
      return { skipped: 'no longer assigned' };
    }

    await this.mailer.send(ReviewerAssignedMail, {
      to: reviewer.email,
      data: {
        recipientFirstName: reviewer.firstName,
        assignedByName: fullName(assignedBy),
        businessName: application.businessName,
        legalBusinessName: application.legalBusinessName,
        submissionNumber: application.submissionNumber,
        riskStatus: application.riskStatus,
      },
    });
  }

  private async sendDecision({
    applicationId,
    decisionId,
  }: ApplicationDecidedJob) {
    const [decision, application] = await Promise.all([
      this.decisions.findOneBy({ id: decisionId, applicationId }),
      this.applications.findOneBy({ id: applicationId }),
    ]);
    if (!decision || !application) {
      return { skipped: 'decision or application not found' };
    }
    const [creator, reviewer] = await Promise.all([
      this.users.findOneBy({ id: application.createdById }),
      this.users.findOneBy({ id: decision.reviewerId }),
    ]);
    if (!creator) return { skipped: 'creator not found' };

    await this.mailer.send(ApplicationDecidedMail, {
      to: creator.email,
      data: {
        recipientFirstName: creator.firstName,
        reviewerName: fullName(reviewer),
        businessName: application.businessName,
        legalBusinessName: application.legalBusinessName,
        submissionNumber: application.submissionNumber,
        decision: decision.decision,
        note: decision.note,
      },
    });
  }
}

function fullName(user: User | null) {
  return user ? `${user.firstName} ${user.lastName}` : 'A former user';
}
