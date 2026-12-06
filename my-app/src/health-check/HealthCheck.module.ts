import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.validation.js';
import { redisConfig } from '../config/redis.config.js';
import { HealthCheckController } from './HealthCheck.controller.js';
import {
  HealthCheckService,
  REDIS_HEALTH_CLIENT,
} from './HealthCheck.service.js';

@Module({
  controllers: [HealthCheckController],
  providers: [
    HealthCheckService,
    {
      provide: REDIS_HEALTH_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new Redis(redisConfig(config).url, {
          // Fail a ping at once while disconnected instead of queueing it until Redis returns
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          connectTimeout: 2000,
        }),
    },
  ],
})
export class HealthCheckModule {}
