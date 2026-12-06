import { Can } from '@nestjs/authorization';
import type { PermissionHandle } from '../permissions/permissionHandles.js';
import { PermissionPolicy } from './Permission.policy.js';

export const RequirePermission = (handle: PermissionHandle) =>
  Can(PermissionPolicy, 'has', () => [handle] as const);
