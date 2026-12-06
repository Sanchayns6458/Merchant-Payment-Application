import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Mailer } from '@nestjs/mail';
import { InjectRepository } from '@nestjs/typeorm';
import { type Job, UnrecoverableError } from 'bullmq';
import { Repository } from 'typeorm';
import { QUEUES } from '../../src/config/queue.config.js';
import {
  USER_MAIL_JOBS,
  type UserInvitedJob,
  type UserRoleChangedJob,
  type UserStatusChangedJob,
} from '../../src/notifications/userMailJobs.js';
import { User } from '../../src/users/entities/User.entity.js';
import { UserInvitedMail } from './templates/UserInvited.mail.js';
import { UserRoleChangedMail } from './templates/UserRoleChanged.mail.js';
import { UserStatusChangedMail } from './templates/UserStatusChanged.mail.js';

type UserMailJob = Job<
  UserInvitedJob | UserStatusChangedJob | UserRoleChangedJob
>;

// Sends the user emails the API queues. A thrown error makes BullMQ retry the job
// with backoff (queue.config.ts); an UnrecoverableError fails it at once.
@Processor(QUEUES.MAIL)
export class UserMailProcessor extends WorkerHost {
  private readonly logger = new Logger(UserMailProcessor.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mailer: Mailer,
  ) {
    super();
  }

  async process(job: UserMailJob) {
    // the address is loaded now, not stored in the job, so Redis holds no personal data
    const user = await this.users.findOne({
      where: { id: job.data.userId },
      relations: { role: true },
    });
    if (!user) {
      this.logger.warn(`Skipped ${job.name}: user no longer exists`, {
        jobId: job.id,
      });
      return { skipped: 'user not found' };
    }

    switch (job.name) {
      case USER_MAIL_JOBS.INVITED:
        await this.mailer.send(UserInvitedMail, {
          to: user.email,
          data: {
            firstName: user.firstName,
            email: user.email,
            role: user.role.name,
          },
        });
        break;
      case USER_MAIL_JOBS.STATUS_CHANGED:
        await this.mailer.send(UserStatusChangedMail, {
          to: user.email,
          data: {
            firstName: user.firstName,
            status: (job.data as UserStatusChangedJob).status,
          },
        });
        break;
      case USER_MAIL_JOBS.ROLE_CHANGED: {
        const { fromRole, toRole } = job.data as UserRoleChangedJob;
        await this.mailer.send(UserRoleChangedMail, {
          to: user.email,
          data: { firstName: user.firstName, fromRole, toRole },
        });
        break;
      }
      default:
        // retrying can't fix a job type this worker doesn't know
        throw new UnrecoverableError(`Unknown mail job ${job.name}`);
    }

    // ids only: no email address in the logs
    this.logger.log(`Sent ${job.name}`, {
      jobId: job.id,
      userId: user.id,
      attempt: job.attemptsMade + 1,
    });
    return { sent: job.name };
  }
}
