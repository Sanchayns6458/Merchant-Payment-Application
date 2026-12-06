import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { QUEUES } from '../config/queue.config.js';
import { UserStatus } from '../users/entities/User.entity.js';
import { UserNotifications } from './UserNotifications.service.js';
import { USER_MAIL_JOBS } from './userMailJobs.js';

describe('UserNotifications', () => {
  const queue = { add: vi.fn() };
  let notifications: UserNotifications;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UserNotifications,
        { provide: getQueueToken(QUEUES.MAIL), useValue: queue },
      ],
    }).compile();
    notifications = moduleRef.get(UserNotifications);
  });

  it('queues one invite per user, keyed by the user id', async () => {
    await notifications.invited('u1', 'admin');

    expect(queue.add).toHaveBeenCalledWith(
      USER_MAIL_JOBS.INVITED,
      { userId: 'u1', invitedById: 'admin' },
      expect.objectContaining({ jobId: 'user-invited-u1' }),
    );
  });

  it('queues status and role changes with ids only, never an email address', async () => {
    await notifications.statusChanged('u1', UserStatus.Inactive, 'admin');
    await notifications.roleChanged('u1', 'SALES', 'REVIEWER', 'admin');

    const [[, status, statusOptions], [, role]] = queue.add.mock.calls;
    expect(status).toEqual({
      userId: 'u1',
      status: 'INACTIVE',
      changedById: 'admin',
    });
    expect(role).toEqual({
      userId: 'u1',
      fromRole: 'SALES',
      toRole: 'REVIEWER',
      changedById: 'admin',
    });
    expect(statusOptions.jobId).not.toContain(':');
    expect(JSON.stringify(queue.add.mock.calls)).not.toContain('@');
  });

  it('logs and carries on when Redis refuses the job, so the saved change stands', async () => {
    queue.add.mockRejectedValue(new Error('Redis down'));

    await expect(
      notifications.roleChanged('u1', 'SALES', 'ADMIN', 'admin'),
    ).resolves.toBeUndefined();
  });
});
