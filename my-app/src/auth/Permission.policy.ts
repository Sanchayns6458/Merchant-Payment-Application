import { Policy } from '@nestjs/authorization';
import {
  manageHandlesFor,
  type PermissionHandle,
} from '../permissions/permissionHandles.js';
import type { AuthUser } from '../users/Users.repository.js';

// Route-level check: may this role do this kind of action at all.
// Any <prefix>.manage covers everything under it, so those are checked first.
// Whether it's their own record is checked by each feature's service.
@Policy()
export class PermissionPolicy {
  has(user: AuthUser | null, handle: PermissionHandle) {
    if (!user) return false;
    return (
      manageHandlesFor(handle).some((manage) => user.permissions.has(manage)) ||
      user.permissions.has(handle)
    );
  }
}
