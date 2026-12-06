import { Injectable, Module } from '@nestjs/common';
import { ApplicationJobs } from '../../src/merchant-applications/ApplicationJobs.service.js';

// Records the jobs the API would queue, instead of needing Redis
@Injectable()
export class RecordingApplicationJobs {
  riskReviews: { applicationId: string; submissionNumber: number }[] = [];
  submittedMails: {
    applicationId: string;
    submissionNumber: number;
    submittedById: string;
  }[] = [];
  reviewerAssignedMails: {
    applicationId: string;
    reviewerId: string;
    assignedById: string;
  }[] = [];
  decidedMails: { applicationId: string; decisionId: string }[] = [];
  private failNextRiskReview = false;

  // the next riskReview() throws, as it would with Redis down
  failRiskReviewOnce() {
    this.failNextRiskReview = true;
  }

  async riskReview(applicationId: string, submissionNumber: number) {
    if (this.failNextRiskReview) {
      this.failNextRiskReview = false;
      throw new Error('Connection is closed');
    }
    this.riskReviews.push({ applicationId, submissionNumber });
  }

  async submitted(
    applicationId: string,
    submissionNumber: number,
    submittedById: string,
  ) {
    this.submittedMails.push({
      applicationId,
      submissionNumber,
      submittedById,
    });
  }

  async reviewerAssigned(
    applicationId: string,
    reviewerId: string,
    assignedById: string,
  ) {
    this.reviewerAssignedMails.push({
      applicationId,
      reviewerId,
      assignedById,
    });
  }

  async decided(applicationId: string, decisionId: string) {
    this.decidedMails.push({ applicationId, decisionId });
  }
}

@Module({
  providers: [
    RecordingApplicationJobs,
    { provide: ApplicationJobs, useExisting: RecordingApplicationJobs },
  ],
  exports: [ApplicationJobs, RecordingApplicationJobs],
})
export class FakeApplicationJobsModule {}
