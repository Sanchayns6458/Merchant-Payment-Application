import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { QUEUES } from '../config/queue.config.js';
import { APPLICATION_JOBS } from './applicationJobs.js';
import { ApplicationJobs } from './ApplicationJobs.service.js';

describe('ApplicationJobs', () => {
  const riskQueue = { add: vi.fn(), getJob: vi.fn() };
  const mailQueue = { add: vi.fn() };
  let jobs: ApplicationJobs;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationJobs,
        { provide: getQueueToken(QUEUES.RISK_REVIEW), useValue: riskQueue },
        {
          provide: getQueueToken(QUEUES.APPLICATION_MAIL),
          useValue: mailQueue,
        },
      ],
    }).compile();
    jobs = moduleRef.get(ApplicationJobs);
  });

  it('keys the risk review on the application and submission number', async () => {
    await jobs.riskReview('app-1', 2);

    expect(riskQueue.add).toHaveBeenCalledWith(
      APPLICATION_JOBS.RISK_REVIEW,
      { applicationId: 'app-1', submissionNumber: 2 },
      expect.objectContaining({ jobId: 'risk-review-app-1-2' }),
    );
  });

  it('waits a moment, so the job normally starts after the submit commits', async () => {
    await jobs.riskReview('app-1', 1);

    expect(riskQueue.add.mock.calls[0][2].delay).toBeGreaterThan(0);
  });

  it('replaces a failed job left behind by a submit that rolled back', async () => {
    const leftover = {
      isFailed: vi.fn().mockResolvedValue(true),
      remove: vi.fn(),
    };
    riskQueue.getJob.mockResolvedValue(leftover);

    await jobs.riskReview('app-1', 1);

    expect(riskQueue.getJob).toHaveBeenCalledWith('risk-review-app-1-1');
    expect(leftover.remove).toHaveBeenCalled();
    expect(riskQueue.add).toHaveBeenCalled();
  });

  it('keeps a job for the same submission that is still running or waiting', async () => {
    const live = {
      isFailed: vi.fn().mockResolvedValue(false),
      remove: vi.fn(),
    };
    riskQueue.getJob.mockResolvedValue(live);

    await jobs.riskReview('app-1', 1);

    expect(live.remove).not.toHaveBeenCalled();
  });

  it('lets a risk review queue failure reach the caller', async () => {
    riskQueue.add.mockRejectedValue(new Error('Connection is closed'));

    await expect(jobs.riskReview('app-1', 1)).rejects.toThrow(
      'Connection is closed',
    );
  });

  it('queues one manager email per submission, with ids only', async () => {
    await jobs.submitted('app-1', 2, 'sales-1');

    expect(mailQueue.add).toHaveBeenCalledWith(
      APPLICATION_JOBS.SUBMITTED,
      { applicationId: 'app-1', submissionNumber: 2, submittedById: 'sales-1' },
      { jobId: 'application-submitted-app-1-2' },
    );
  });

  it('queues a reviewer-assigned email with ids only', async () => {
    await jobs.reviewerAssigned('app-1', 'reviewer-1', 'admin-1');

    expect(mailQueue.add).toHaveBeenCalledWith(
      APPLICATION_JOBS.REVIEWER_ASSIGNED,
      {
        applicationId: 'app-1',
        reviewerId: 'reviewer-1',
        assignedById: 'admin-1',
      },
      expect.objectContaining({
        jobId: expect.stringMatching(/^application-reviewer-assigned-/),
      }),
    );
  });

  it('queues one decision email per decision', async () => {
    await jobs.decided('app-1', 'decision-1');

    expect(mailQueue.add).toHaveBeenCalledWith(
      APPLICATION_JOBS.DECIDED,
      { applicationId: 'app-1', decisionId: 'decision-1' },
      { jobId: 'application-decided-decision-1' },
    );
  });

  it('logs a mail queue failure instead of failing the submit', async () => {
    mailQueue.add.mockRejectedValue(new Error('Connection is closed'));

    await expect(
      jobs.submitted('app-1', 1, 'sales-1'),
    ).resolves.toBeUndefined();
  });
});
