import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '../config/queue.config.js';
import { UserNotifications } from './UserNotifications.service.js';

// Producer side only: the processor that sends the mail lives in worker/,
// so the API container never takes jobs off the queue.
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.MAIL })],
  providers: [UserNotifications],
  exports: [UserNotifications],
})
export class NotificationsModule {}
