import { Injectable, Module } from '@nestjs/common';
import { UserNotifications } from '../../src/notifications/UserNotifications.service.js';

// Records the emails the API would queue, instead of needing Redis
@Injectable()
export class RecordingUserNotifications {
  queued: { name: string; userId: string; detail?: string }[] = [];

  async invited(userId: string) {
    this.queued.push({ name: 'invited', userId });
  }
  async statusChanged(userId: string, status: string) {
    this.queued.push({ name: 'status', userId, detail: status });
  }
  async roleChanged(userId: string, fromRole: string, toRole: string) {
    this.queued.push({
      name: 'role',
      userId,
      detail: `${fromRole}->${toRole}`,
    });
  }
  for(userId: string) {
    return this.queued.filter((q) => q.userId === userId);
  }
}

@Module({
  providers: [
    RecordingUserNotifications,
    { provide: UserNotifications, useExisting: RecordingUserNotifications },
  ],
  exports: [UserNotifications, RecordingUserNotifications],
})
export class FakeNotificationsModule {}
