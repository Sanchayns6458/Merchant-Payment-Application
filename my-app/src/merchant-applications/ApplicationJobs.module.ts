import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '../config/queue.config.js';
import { ApplicationJobs } from './ApplicationJobs.service.js';

// Producer side only: the processors live in worker/, so the API never takes jobs off a queue
@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUES.RISK_REVIEW },
      { name: QUEUES.APPLICATION_MAIL },
    ),
  ],
  providers: [ApplicationJobs],
  exports: [ApplicationJobs],
})
export class ApplicationJobsModule {}
