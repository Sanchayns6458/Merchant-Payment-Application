import { Injectable, Module } from '@nestjs/common';
import { ApplicationJobs } from '../../src/merchant-applications/ApplicationJobs.service.js';

// Records the jobs the API would queue, instead of needing Redis
@Injectable()
export class RecordingApplicationJobs {
  riskReviews: { applicationId: string; submissionNumber: number }[] = [];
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
}

@Module({
  providers: [
    RecordingApplicationJobs,
    { provide: ApplicationJobs, useExisting: RecordingApplicationJobs },
  ],
  exports: [ApplicationJobs, RecordingApplicationJobs],
})
export class FakeApplicationJobsModule {}
