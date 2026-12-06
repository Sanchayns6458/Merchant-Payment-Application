import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { RoleDto, RoleSummaryDto } from './dto/Role.dto.js';
import { Role, RoleStatus } from './entities/Role.entity.js';
import { RolePermission } from './entities/RolePermission.entity.js';

export type RoleChangeResult = 'done' | 'last-manage' | 'in-use';

@Injectable()
export class RolesRepository {
  constructor(
    @InjectRepository(Role) private readonly roles: Repository<Role>,
  ) {}

  async list(): Promise<RoleSummaryDto[]> {
    return this.roles.manager.query(
      `SELECT r."id", r."name", r."status",
         (SELECT count(*)::int FROM "role_permissions" rp WHERE rp."role_id" = r."id") AS "permissionCount",
         (SELECT count(*)::int FROM "users" u WHERE u."role_id" = r."id") AS "userCount"
       FROM "roles" r
       ORDER BY r."name"`,
    );
  }

  async findById(id: string): Promise<RoleDto | null> {
    const role = await this.roles
      .createQueryBuilder('role')
      .leftJoinAndSelect('role.rolePermissions', 'rolePermission')
      .leftJoinAndSelect('rolePermission.permission', 'permission')
      .where('role.id = :id', { id })
      .orderBy('permission.handle', 'ASC')
      .getOne();
    if (!role) return null;
    return {
      id: role.id,
      name: role.name,
      status: role.status,
      permissions: role.rolePermissions.map(({ permission }) => ({
        id: permission.id,
        handle: permission.handle,
        name: permission.name,
      })),
    };
  }

  findByName(name: string) {
    return this.roles.findOneBy({ name });
  }

  exists(id: string) {
    return this.roles.existsBy({ id });
  }

  async create(name: string, permissionIds: string[]): Promise<string> {
    return this.roles.manager.transaction(async (manager) => {
      const { identifiers } = await manager.insert(Role, { name });
      const roleId = identifiers[0].id as string;
      await insertGrants(
        manager.getRepository(RolePermission),
        roleId,
        permissionIds,
      );
      return roleId;
    });
  }

  async rename(id: string, name: string) {
    await this.roles.update(id, { name });
  }

  // Each change below that could leave no active role with roles.manage takes
  // the lock in anotherActiveRoleManagesRoles first, so two requests can't both pass.

  async setStatus(
    id: string,
    status: RoleStatus,
    holdsRolesManage: boolean,
  ): Promise<RoleChangeResult> {
    return this.roles.manager.transaction(async (manager) => {
      if (
        status === RoleStatus.Inactive &&
        holdsRolesManage &&
        !(await anotherActiveRoleManagesRoles(manager, id))
      ) {
        return 'last-manage';
      }
      await manager.update(Role, id, { status });
      return 'done';
    });
  }

  // ids the role already has are skipped, so assigning one twice changes nothing
  async addPermissions(roleId: string, permissionIds: string[]) {
    await this.roles.manager
      .createQueryBuilder()
      .insert()
      .into(RolePermission)
      .values(
        permissionIds.map((permissionId) => ({
          role: { id: roleId },
          permission: { id: permissionId },
        })),
      )
      .orIgnore()
      .execute();
  }

  async removePermission(
    roleId: string,
    permissionId: string,
    removesRolesManage: boolean,
  ): Promise<RoleChangeResult> {
    return this.roles.manager.transaction(async (manager) => {
      if (
        removesRolesManage &&
        !(await anotherActiveRoleManagesRoles(manager, roleId))
      ) {
        return 'last-manage';
      }
      await manager.delete(RolePermission, {
        role: { id: roleId },
        permission: { id: permissionId },
      });
      return 'done';
    });
  }

  async delete(
    id: string,
    holdsRolesManage: boolean,
  ): Promise<RoleChangeResult> {
    return this.roles.manager.transaction(async (manager) => {
      if (
        holdsRolesManage &&
        !(await anotherActiveRoleManagesRoles(manager, id))
      ) {
        return 'last-manage';
      }
      const [{ count }] = await manager.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM "users" WHERE "role_id" = $1`,
        [id],
      );
      if (count > 0) return 'in-use';
      // role_permissions rows go with it (ON DELETE CASCADE)
      await manager.delete(Role, id);
      return 'done';
    });
  }
}

async function anotherActiveRoleManagesRoles(
  manager: EntityManager,
  roleId: string,
) {
  const others: unknown[] = await manager.query(
    `SELECT rp."id" FROM "role_permissions" rp
     JOIN "permissions" p ON p."id" = rp."permission_id"
     JOIN "roles" r ON r."id" = rp."role_id"
     WHERE p."handle" = 'roles.manage' AND rp."role_id" <> $1 AND r."status" = 'ACTIVE'
     FOR UPDATE OF rp, r`,
    [roleId],
  );
  return others.length > 0;
}

function insertGrants(
  grants: Repository<RolePermission>,
  roleId: string,
  permissionIds: string[],
) {
  if (permissionIds.length === 0) return Promise.resolve();
  return grants.insert(
    permissionIds.map((permissionId) => ({
      role: { id: roleId },
      permission: { id: permissionId },
    })),
  );
}
