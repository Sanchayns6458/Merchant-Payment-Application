import { manageHandlesFor } from '../permissions/permissionHandles.js';
import { UserStatus } from '../users/entities/User.entity.js';
import type { AuthUser } from '../users/Users.repository.js';
import { PermissionPolicy } from './Permission.policy.js';

const userWith = (...permissions: string[]): AuthUser => ({
  id: 'e3a82d9a-358b-4ae2-9ca7-5cf7c219da3f',
  firstName: 'Test',
  lastName: 'User',
  email: 'test@merchant-demo.test',
  contactNumber: null,
  role: 'TEST',
  status: UserStatus.Active,
  permissions: new Set(permissions),
});

describe('PermissionPolicy', () => {
  const policy = new PermissionPolicy();

  it('allows a permission the role has directly', () => {
    expect(policy.has(userWith('roles.view'), 'roles.view')).toBe(true);
  });

  it('allows any action in an area through its manage permission', () => {
    const manager = userWith('roles.manage');
    expect(policy.has(manager, 'roles.view')).toBe(true);
    expect(policy.has(manager, 'roles.update')).toBe(true);
  });

  it('lets users.manage cover users.status.manage', () => {
    expect(policy.has(userWith('users.manage'), 'users.status.manage')).toBe(
      true,
    );
  });

  it('keeps users.status.manage narrow: it grants no other user action', () => {
    const desk = userWith('users.status.manage');
    expect(policy.has(desk, 'users.status.manage')).toBe(true);
    expect(policy.has(desk, 'users.view_all')).toBe(false);
  });

  it('never lets one area’s manage permission reach another area', () => {
    expect(policy.has(userWith('roles.manage'), 'users.view')).toBe(false);
  });

  it('denies a permission the role lacks, and a guest', () => {
    expect(policy.has(userWith('roles.view'), 'roles.update')).toBe(false);
    expect(policy.has(null, 'roles.view')).toBe(false);
  });
});

describe('manageHandlesFor', () => {
  it('lists every manage permission above a handle, broadest first', () => {
    expect(manageHandlesFor('roles.view')).toEqual(['roles.manage']);
    expect(manageHandlesFor('users.status.manage')).toEqual([
      'users.manage',
      'users.status.manage',
    ]);
  });
});
