// Shared by the API, which queues these jobs, and the worker, which runs them.
// Payloads carry ids only; the worker loads what it needs itself.
export const APPLICATION_JOBS = {
  RISK_REVIEW: 'application.risk-review',
} as const;

export interface RiskReviewJob {
  applicationId: string;
  submissionNumber: number;
}
