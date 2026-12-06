import type { UserStatus } from '../users/entities/User.entity.js';

// Shared by the API, which queues these jobs, and the worker, which sends the mail.
// Payloads carry ids, never email addresses: the worker loads the recipient itself,
// so no personal data sits in Redis.
export const USER_MAIL_JOBS = {
  INVITED: 'user.invited',
  STATUS_CHANGED: 'user.status-changed',
  ROLE_CHANGED: 'user.role-changed',
} as const;

export interface UserInvitedJob {
  userId: string;
  invitedById: string;
}

export interface UserStatusChangedJob {
  userId: string;
  status: UserStatus;
  changedById: string;
}

export interface UserRoleChangedJob {
  userId: string;
  fromRole: string;
  toRole: string;
  changedById: string;
}
