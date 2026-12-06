import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { PermissionPolicy } from '../auth/Permission.policy.js';
import { PasswordHasher } from '@nestjs/authentication';
import { UserNotifications } from '../notifications/UserNotifications.service.js';
import { RolesRepository } from '../roles/Roles.repository.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { isUniqueViolation } from '../utils/database.js';
import type {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
} from './dto/User.dto.js';
import { type AuthUser, UsersRepository } from './Users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly rolesRepository: RolesRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly authorization: AuthorizationService,
    private readonly constantMessage: ConstantMessageService,
    private readonly notifications: UserNotifications,
  ) {}

  private get messages() {
    return this.constantMessage.messages.users;
  }

  async page(query: ListUsersQueryDto) {
    const { items, total } = await this.usersRepository.page(query);
    const meta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
    return { items, meta };
  }

  async findOne(id: string) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException(this.messages.notFound);
    return user;
  }

  async create(actor: AuthUser, { password, role, ...profile }: CreateUserDto) {
    const roleId = await this.roleIdFor(role);
    try {
      const id = await this.usersRepository.create({
        ...profile,
        roleId,
        passwordHash: await this.passwordHasher.hash(password),
      });
      await this.notifications.invited(id, actor.id);
      return (await this.usersRepository.findById(id))!;
    } catch (error) {
      // the unique index on lower(email) decides, so two requests can't both win
      if (isUniqueViolation(error))
        throw new ConflictException(this.messages.emailTaken);
      throw error;
    }
  }

  async update(actor: AuthUser, id: string, changes: UpdateUserDto) {
    // checked before any write: without the permission, nothing in the body is saved
    const { status, roleId, ...profile } = changes;
    if (Object.keys(profile).length > 0) await this.assertCanEditProfile(actor);
    if (status !== undefined) await this.assertCanChangeStatus(actor, id);
    if (roleId !== undefined) {
      await this.assertCanChangeRole(actor, id);
      if (!(await this.rolesRepository.exists(roleId)))
        throw new BadRequestException(this.messages.unknownRole);
    }
    const before = await this.findOne(id);
    await this.usersRepository.update(id, changes);
    const after = await this.findOne(id);
    await this.notifyChanges(actor, before, after);
    return after;
  }

  // an email only for what really changed: setting ACTIVE on an active user sends nothing
  private async notifyChanges(
    actor: AuthUser,
    before: AuthUser,
    after: AuthUser,
  ) {
    if (after.status !== before.status) {
      await this.notifications.statusChanged(after.id, after.status, actor.id);
    }
    if (after.role !== before.role) {
      await this.notifications.roleChanged(
        after.id,
        before.role,
        after.role,
        actor.id,
      );
    }
  }

  // same policy as the routes, so users.manage covers users.update here too
  private async assertCanEditProfile(actor: AuthUser) {
    const allowed = await this.authorization.can(
      PermissionPolicy,
      'has',
      actor,
      'users.update',
    );
    if (!allowed) throw new ForbiddenException(this.messages.updateForbidden);
  }

  // users.manage covers users.status.manage, so either one lets a status change through
  private async assertCanChangeStatus(actor: AuthUser, id: string) {
    const allowed = await this.authorization.can(
      PermissionPolicy,
      'has',
      actor,
      'users.status.manage',
    );
    if (!allowed) throw new ForbiddenException(this.messages.statusForbidden);
    // an admin can't lock themselves out
    if (actor.id === id) throw new BadRequestException(this.messages.ownStatus);
  }

  // users.manage covers users.role.manage, so either one lets a role change through
  private async assertCanChangeRole(actor: AuthUser, id: string) {
    const allowed = await this.authorization.can(
      PermissionPolicy,
      'has',
      actor,
      'users.role.manage',
    );
    if (!allowed) throw new ForbiddenException(this.messages.roleForbidden);
    // stops anyone promoting themselves
    if (actor.id === id) throw new BadRequestException(this.messages.ownRole);
  }

  private async roleIdFor(name: string) {
    const role = await this.rolesRepository.findByName(name);
    if (!role) throw new BadRequestException(this.messages.unknownRole);
    return role.id;
  }
}
