import { ConfigService } from '@nestjs/config';
import type { QueueOptions } from 'bullmq';
import type { Env } from './env.validation.js';
import { redisConfig } from './redis.config.js';

export const QUEUES = {
  RISK_REVIEW: 'risk-review',
  MAIL: 'mail',
  // its own queue, so UserMailProcessor never picks up an application email
  APPLICATION_MAIL: 'application-mail',
} as const;

export const queueConfig = (
  config: ConfigService<Env, true>,
): QueueOptions => ({
  // BullMQ workers block on Redis, so commands must not give up after a fixed retry count
  connection: { ...redisConfig(config), maxRetriesPerRequest: null },
  prefix: 'bull',
  defaultJobOptions: {
    // Jobs call out to third parties: retry with backoff, and keep Redis from growing forever
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  },
});
