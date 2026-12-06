// The built-in roles. Code and the seeder refer to them by name, so they can't be renamed.
export const ROLE_NAMES = ['ADMIN', 'REVIEWER', 'SALES'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const isBuiltInRole = (name: string): name is RoleName =>
  (ROLE_NAMES as readonly string[]).includes(name);
