// Every handle the code checks with @RequirePermission(). Permissions come only from
// migrations and the seeder; the API can rename them but never create one.
export const PERMISSION_HANDLES = [
  'applications.manage',
  'applications.view_all',
  'applications.view',
  'applications.request',
  'applications.assign.reviewer',
  'applications.review',
  'audit_logs.view_all',
  'roles.manage',
  'roles.view',
  'roles.view_all',
  'roles.create',
  'roles.update',
  'roles.delete',
  'permissions.manage',
  'permissions.view',
  'permissions.view_all',
  'permissions.create',
  'permissions.update',
  'users.manage',
  'users.view',
  'users.view_all',
  'users.create',
  'users.update',
  'users.status.manage',
  'users.role.manage',
] as const;
export type PermissionHandle = (typeof PERMISSION_HANDLES)[number];

// Every <prefix>.manage that covers a handle, broadest first:
// roles.view -> [roles.manage]; users.status.manage -> [users.manage, users.status.manage]
export function manageHandlesFor(handle: string) {
  const parts = handle.split('.');
  return parts
    .slice(1)
    .map((_, i) => `${parts.slice(0, i + 1).join('.')}.manage`);
}
