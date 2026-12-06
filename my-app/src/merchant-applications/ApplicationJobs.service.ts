import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '../config/queue.config.js';
import { APPLICATION_JOBS, type RiskReviewJob } from './applicationJobs.js';

const RISK_REVIEW_DELAY_MS = 1000;

@Injectable()
export class ApplicationJobs {
  constructor(
    @InjectQueue(QUEUES.RISK_REVIEW) private readonly riskQueue: Queue,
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
}
