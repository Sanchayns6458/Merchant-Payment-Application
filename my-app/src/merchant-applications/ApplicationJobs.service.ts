import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { QUEUES } from '../config/queue.config.js';
import {
  APPLICATION_JOBS,
  type ApplicationDecidedJob,
  type ApplicationSubmittedJob,
  type ReviewerAssignedJob,
  type RiskReviewJob,
} from './applicationJobs.js';

const RISK_REVIEW_DELAY_MS = 1000;

@Injectable()
export class ApplicationJobs {
  private readonly logger = new Logger(ApplicationJobs.name);

  constructor(
    @InjectQueue(QUEUES.RISK_REVIEW) private readonly riskQueue: Queue,
    @InjectQueue(QUEUES.APPLICATION_MAIL) private readonly mailQueue: Queue,
  ) {}

  // Throws on failure: the submit runs this inside its transaction, so a queue
  // outage rolls the submit back instead of leaving it PENDING with no job.
  // One job per submission, however often it is queued (BullMQ refuses ':' in ids).
  async riskReview(applicationId: string, submissionNumber: number) {
    const jobId = `risk-review-${applicationId}-${submissionNumber}`;
    // a submit that rolled back after queueing leaves a job that failed every retry;
    // BullMQ would drop the next submit's job as a duplicate of it
    const leftover = await this.riskQueue.getJob(jobId);
    if (leftover && (await leftover.isFailed())) await leftover.remove();
    await this.riskQueue.add(
      APPLICATION_JOBS.RISK_REVIEW,
      { applicationId, submissionNumber } satisfies RiskReviewJob,
      // queued just before the commit; the delay lets the commit land first
      { jobId, delay: RISK_REVIEW_DELAY_MS },
    );
  }

  // The mail jobs are queued after the change commits; a missed email is logged
  // and the change stands
  submitted(
    applicationId: string,
    submissionNumber: number,
    submittedById: string,
  ) {
    return this.queueMail(
      APPLICATION_JOBS.SUBMITTED,
      {
        applicationId,
        submissionNumber,
        submittedById,
      } satisfies ApplicationSubmittedJob,
      { jobId: `application-submitted-${applicationId}-${submissionNumber}` },
    );
  }

  // every assignment is its own email, a reassignment back to the same reviewer included
  reviewerAssigned(
    applicationId: string,
    reviewerId: string,
    assignedById: string,
  ) {
    return this.queueMail(
      APPLICATION_JOBS.REVIEWER_ASSIGNED,
      { applicationId, reviewerId, assignedById } satisfies ReviewerAssignedJob,
      { jobId: `application-reviewer-assigned-${randomUUID()}` },
    );
  }

  decided(applicationId: string, decisionId: string) {
    return this.queueMail(
      APPLICATION_JOBS.DECIDED,
      { applicationId, decisionId } satisfies ApplicationDecidedJob,
      { jobId: `application-decided-${decisionId}` },
    );
  }

  private async queueMail(name: string, data: object, options: JobsOptions) {
    try {
      await this.mailQueue.add(name, data, options);
    } catch (error) {
      this.logger.error(`Could not queue ${name}`, { error: String(error) });
    }
  }
}
