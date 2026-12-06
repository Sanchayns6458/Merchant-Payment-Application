import type { EntityManager } from 'typeorm';
import type { PermissionHandle } from '../permissions/permissionHandles.js';
import type { RoleName } from '../roles/roleNames.js';

// Reference data the code depends on: safe to run in every environment, and twice.
const PERMISSIONS: [handle: string, name: string][] = [
  ['roles.manage', 'Manage roles'],
  ['roles.view', 'View role'],
  ['roles.view_all', 'List roles'],
  ['roles.create', 'Create role'],
  ['roles.update', 'Edit role'],
  ['roles.delete', 'Delete role'],
  ['permissions.manage', 'Manage permissions'],
  ['permissions.view', 'View permission'],
  ['permissions.view_all', 'List permissions'],
  ['permissions.create', 'Create permission'],
  ['permissions.update', 'Edit permission'],
  ['users.view', 'View user'],
  ['users.view_all', 'List users'],
  ['users.create', 'Create user'],
  ['users.update', 'Edit user'],
  ['users.status.manage', 'Activate or deactivate users'],
  ['users.role.manage', 'Assign roles to users'],
  ['applications.manage', 'Manage merchant applications'],
  ['applications.view_all', 'List all merchant applications'],
  ['applications.view', 'View any merchant application'],
  ['applications.request', 'Request merchant applications'],
  ['applications.assign.reviewer', 'Assign a reviewer to an application'],
  ['applications.review', 'Review assigned applications'],
  ['audit_logs.view_all', 'View audit logs'],
];

// Each <area>.manage covers its whole area; users.manage also covers users.status.manage.
// To move users.manage to a future SUPER_ADMIN: drop it here (the seeder only adds) and delete ADMIN's row.
// users.manage also comes from the CreatePermissions migration; listing it keeps ADMIN's grants in one place.
const ROLE_GRANTS: Record<RoleName, PermissionHandle[]> = {
  ADMIN: [
    'roles.manage',
    'permissions.manage',
    'users.manage',
    'applications.manage',
    'audit_logs.view_all',
  ],
  REVIEWER: ['applications.review'],
  SALES: ['applications.request'],
};
const grantPairs = Object.entries(ROLE_GRANTS).flatMap(([role, handles]) =>
  handles.map((handle) => [role, handle]),
);

export interface SeedCounts {
  created: number;
  updated: number;
  unchanged: number;
}

// xmax = 0 only on a freshly inserted row, so RETURNING tells created from updated
export function countUpserts(
  rows: { inserted: boolean }[],
  total: number,
): SeedCounts {
  const created = rows.filter((row) => row.inserted).length;
  const updated = rows.length - created;
  return { created, updated, unchanged: total - rows.length };
}

export async function seedPermissions(manager: EntityManager) {
  // existing handles keep their id and grants; only a changed name is updated
  const permissionRows = await manager.query<{ inserted: boolean }[]>(
    `INSERT INTO "permissions" ("handle", "name")
     SELECT * FROM unnest($1::varchar[], $2::varchar[])
     ON CONFLICT ("handle") DO UPDATE SET "name" = EXCLUDED."name", "updated_at" = now()
     WHERE "permissions"."name" IS DISTINCT FROM EXCLUDED."name"
     RETURNING (xmax = 0) AS inserted`,
    [
      PERMISSIONS.map(([handle]) => handle),
      PERMISSIONS.map(([, name]) => name),
    ],
  );

  const grantRows = await manager.query<{ inserted: boolean }[]>(
    `INSERT INTO "role_permissions" ("role_id", "permission_id")
     SELECT r."id", p."id"
     FROM unnest($1::varchar[], $2::varchar[]) AS g("role", "handle")
     JOIN "roles" r ON r."name" = g."role"
     JOIN "permissions" p ON p."handle" = g."handle"
     ON CONFLICT ("role_id", "permission_id") DO NOTHING
     RETURNING true AS inserted`,
    [grantPairs.map(([role]) => role), grantPairs.map(([, handle]) => handle)],
  );

  return {
    permissions: countUpserts(permissionRows, PERMISSIONS.length),
    grants: countUpserts(grantRows, grantPairs.length),
  };
}
