import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PermissionsRepository } from '../permissions/Permissions.repository.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { isForeignKeyViolation, isUniqueViolation } from '../utils/database.js';
import type {
  AssignRolePermissionsDto,
  CreateRoleDto,
  RoleDto,
  UpdateRoleDto,
} from './dto/Role.dto.js';
import { RoleStatus } from './entities/Role.entity.js';
import { isBuiltInRole } from './roleNames.js';
import { type RoleChangeResult, RolesRepository } from './Roles.repository.js';
import type { AuthUser } from '../users/Users.repository.js';

@Injectable()
export class RolesService {
  constructor(
    private readonly rolesRepository: RolesRepository,
    private readonly permissionsRepository: PermissionsRepository,
    private readonly constantMessage: ConstantMessageService,
  ) {}

  private get messages() {
    return this.constantMessage.messages.roles;
  }

  list() {
    return this.rolesRepository.list();
  }

  async findOne(id: string) {
    const role = await this.rolesRepository.findById(id);
    if (!role) throw new NotFoundException(this.messages.notFound);
    return role;
  }

  async create({ name, permissions }: CreateRoleDto) {
    const permissionIds = await this.resolvePermissions(permissions);
    try {
      const id = await this.rolesRepository.create(name, permissionIds);
      return (await this.rolesRepository.findById(id))!;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(this.messages.nameTaken);
      }
      throw error;
    }
  }

  async update(actor: AuthUser, id: string, { name, status }: UpdateRoleDto) {
    const role = await this.findOwnedByOthers(actor, id);
    // the seeder and the reviewer-assignment rule refer to built-in roles by name,
    // and switching one off would lock out every user who has it
    if (name !== undefined && name !== role.name && isBuiltInRole(role.name)) {
      throw new BadRequestException(this.messages.builtInRename);
    }
    if (status === RoleStatus.Inactive && isBuiltInRole(role.name)) {
      throw new BadRequestException(this.messages.builtInDeactivate);
    }

    if (name !== undefined && name !== role.name) {
      try {
        await this.rolesRepository.rename(id, name);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(this.messages.nameTaken);
        }
        throw error;
      }
    }
    if (status !== undefined && status !== role.status) {
      this.assertDone(
        await this.rolesRepository.setStatus(
          id,
          status,
          holdsRolesManage(role),
        ),
      );
    }
    return (await this.rolesRepository.findById(id))!;
  }

  async assignPermissions(
    actor: AuthUser,
    id: string,
    { permissionIds }: AssignRolePermissionsDto,
  ) {
    await this.findOwnedByOthers(actor, id);
    // every id must exist before anything is assigned
    const found = await this.permissionsRepository.findByIds(permissionIds);
    const unknown = permissionIds.filter(
      (permissionId) =>
        !found.some((permission) => permission.id === permissionId),
    );
    if (unknown.length) {
      throw new BadRequestException(
        `${this.messages.unknownPermissions}: ${unknown.join(', ')}`,
      );
    }
    await this.rolesRepository.addPermissions(id, permissionIds);
    return (await this.rolesRepository.findById(id))!;
  }

  async removePermission(actor: AuthUser, id: string, permissionId: string) {
    const role = await this.findOwnedByOthers(actor, id);
    const permission = await this.permissionsRepository.findById(permissionId);
    if (!permission) {
      throw new NotFoundException(
        this.constantMessage.messages.permissions.notFound,
      );
    }
    if (!role.permissions.some((granted) => granted.id === permissionId)) {
      throw new NotFoundException(this.messages.permissionNotAssigned);
    }
    this.assertDone(
      await this.rolesRepository.removePermission(
        id,
        permissionId,
        permission.handle === 'roles.manage' && holdsRolesManage(role),
      ),
    );
    return (await this.rolesRepository.findById(id))!;
  }

  async delete(actor: AuthUser, id: string) {
    const role = await this.findOwnedByOthers(actor, id);
    if (isBuiltInRole(role.name)) {
      throw new BadRequestException(this.messages.builtInDelete);
    }
    try {
      this.assertDone(
        await this.rolesRepository.delete(id, holdsRolesManage(role)),
      );
    } catch (error) {
      // a user assigned between the count and the delete still can't orphan the row
      if (isForeignKeyViolation(error)) {
        throw new ConflictException(this.messages.inUse);
      }
      throw error;
    }
  }

  // Nobody changes the role they belong to, whatever permissions it has:
  // otherwise roles.update alone could grant its own role roles.manage.
  private async findOwnedByOthers(actor: AuthUser, id: string) {
    const role = await this.findOne(id);
    if (role.name === actor.role) {
      throw new BadRequestException(this.messages.ownRole);
    }
    return role;
  }

  private assertDone(result: RoleChangeResult) {
    // otherwise nobody could ever grant roles.manage again without a migration
    if (result === 'last-manage') {
      throw new ConflictException(this.messages.lastManage);
    }
    if (result === 'in-use') throw new ConflictException(this.messages.inUse);
  }

  private async resolvePermissions(handles: string[]) {
    const found = await this.permissionsRepository.findByHandles(handles);
    const unknown = handles.filter(
      (handle) => !found.some((permission) => permission.handle === handle),
    );
    if (unknown.length) {
      throw new BadRequestException(
        `${this.messages.unknownPermissions}: ${unknown.join(', ')}`,
      );
    }
    return found.map((permission) => permission.id);
  }
}

const holdsRolesManage = (role: RoleDto) =>
  role.status === RoleStatus.Active &&
  role.permissions.some((permission) => permission.handle === 'roles.manage');
