import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { QUEUES } from '../config/queue.config.js';
import type { UserStatus } from '../users/entities/User.entity.js';
import {
  USER_MAIL_JOBS,
  type UserInvitedJob,
  type UserRoleChangedJob,
  type UserStatusChangedJob,
} from './userMailJobs.js';

// Queues user emails for the worker. Called after the database change has been saved,
// so a failure here never undoes it: the change stands and the miss is logged.
@Injectable()
export class UserNotifications {
  private readonly logger = new Logger(UserNotifications.name);

  constructor(@InjectQueue(QUEUES.MAIL) private readonly mail: Queue) {}

  // one invite per user, however often the call is repeated
  invited(userId: string, invitedById: string) {
    return this.queue<UserInvitedJob>(
      USER_MAIL_JOBS.INVITED,
      { userId, invitedById },
      {
        jobId: `user-invited-${userId}`,
      },
    );
  }

  statusChanged(userId: string, status: UserStatus, changedById: string) {
    return this.queue<UserStatusChangedJob>(USER_MAIL_JOBS.STATUS_CHANGED, {
      userId,
      status,
      changedById,
    });
  }

  roleChanged(
    userId: string,
    fromRole: string,
    toRole: string,
    changedById: string,
  ) {
    return this.queue<UserRoleChangedJob>(USER_MAIL_JOBS.ROLE_CHANGED, {
      userId,
      fromRole,
      toRole,
      changedById,
    });
  }

  private async queue<T extends object>(
    name: string,
    data: T,
    options: JobsOptions = {},
  ) {
    try {
      // every change is its own email; BullMQ refuses ':' in custom ids
      await this.mail.add(name, data, {
        jobId: `${name}-${randomUUID()}`,
        ...options,
      });
    } catch (error) {
      this.logger.error(`Could not queue ${name}`, { error: String(error) });
    }
  }
}
