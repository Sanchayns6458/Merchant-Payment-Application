// Shared by the API, which queues these jobs, and the worker, which runs them.
// Payloads carry ids only; the worker loads names and addresses itself.
export const APPLICATION_JOBS = {
  RISK_REVIEW: 'application.risk-review',
  SUBMITTED: 'application.submitted',
  SUBMITTED_SEND: 'application.submitted-send',
  // queued by the risk worker once a check is saved or has failed every retry
  RISK_REVIEWED: 'application.risk-reviewed',
  RISK_REVIEWED_SEND: 'application.risk-reviewed-send',
  // one recipient each: the assigned reviewer, and the creator after a decision
  REVIEWER_ASSIGNED: 'application.reviewer-assigned',
  DECIDED: 'application.decided',
} as const;

export interface RiskReviewJob {
  applicationId: string;
  submissionNumber: number;
}

export interface ApplicationSubmittedJob {
  applicationId: string;
  submissionNumber: number;
  submittedById: string;
}

export interface ApplicationSubmittedSendJob extends ApplicationSubmittedJob {
  recipientId: string;
}

// the outcome isn't in the payload: the mail worker reads it from risk_checks
export interface RiskReviewedJob {
  applicationId: string;
  submissionNumber: number;
}

export interface RiskReviewedSendJob extends RiskReviewedJob {
  recipientId: string;
}

export interface ReviewerAssignedJob {
  applicationId: string;
  reviewerId: string;
  assignedById: string;
}

// the decision row holds the decision and the reviewer's note
export interface ApplicationDecidedJob {
  applicationId: string;
  decisionId: string;
}
