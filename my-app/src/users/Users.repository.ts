import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RoleStatus } from '../roles/entities/Role.entity.js';
import { User, UserStatus } from './entities/User.entity.js';

// The user as the rest of the app sees it: no password, permissions resolved
export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  contactNumber: string | null;
  role: string;
  status: UserStatus;
  permissions: ReadonlySet<string>;
}

export interface UserPageQuery {
  page: number;
  limit: number;
  role?: string;
  status?: UserStatus;
  search?: string;
}

export interface NewUser {
  firstName: string;
  lastName: string;
  email: string;
  contactNumber: string | null;
  passwordHash: string;
  roleId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  // The only method that reads the password hash; it never leaves CredentialsService
  async findCredentials(email: string) {
    const user = await this.withPermissions()
      .addSelect('user.password')
      .where('lower(user.email) = lower(:email)', { email })
      .getOne();
    return user
      ? { user: toAuthUser(user), passwordHash: user.password }
      : null;
  }

  // Runs on every authenticated request, so a deactivated user is cut off at once
  async findActiveById(id: string): Promise<AuthUser | null> {
    if (!UUID.test(id)) return null;
    const user = await this.withPermissions()
      .where('user.id = :id', { id })
      .andWhere('user.status = :status', { status: UserStatus.Active })
      .getOne();
    return user ? toAuthUser(user) : null;
  }

  async findById(id: string): Promise<AuthUser | null> {
    const user = await this.withPermissions()
      .where('user.id = :id', { id })
      .getOne();
    return user ? toAuthUser(user) : null;
  }

  async page({ page, limit, role, status, search }: UserPageQuery) {
    // ids first, so the limit applies to users and not to joined permission rows
    const ids = this.users
      .createQueryBuilder('user')
      .innerJoin('user.role', 'role')
      .select('user.id', 'id')
      .orderBy('user.created_at', 'ASC')
      .addOrderBy('user.id', 'ASC');
    if (role) ids.andWhere('role.name = :role', { role });
    if (status) ids.andWhere('user.status = :status', { status });
    if (search) {
      ids.andWhere(
        '(user.first_name ILIKE :search OR user.last_name ILIKE :search OR user.email ILIKE :search)',
        { search: `%${escapeLike(search)}%` },
      );
    }

    const total = await ids.getCount();
    const rows = await ids
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<{ id: string }>();
    if (rows.length === 0) return { items: [], total };

    const users = await this.withPermissions()
      .where('user.id IN (:...ids)', { ids: rows.map((row) => row.id) })
      .orderBy('user.created_at', 'ASC')
      .addOrderBy('user.id', 'ASC')
      .getMany();
    return { items: users.map(toAuthUser), total };
  }

  async create(user: NewUser): Promise<string> {
    const { identifiers } = await this.users.insert({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      contactNumber: user.contactNumber,
      password: user.passwordHash,
      role: { id: user.roleId },
    });
    return identifiers[0].id as string;
  }

  // one UPDATE, so profile and status change together or not at all
  async update(
    id: string,
    {
      roleId,
      ...changes
    }: Partial<
      Pick<User, 'firstName' | 'lastName' | 'contactNumber' | 'status'>
    > & { roleId?: string },
  ) {
    await this.users.update(id, {
      ...changes,
      ...(roleId ? { role: { id: roleId } } : {}),
    });
  }

  async updatePassword(id: string, passwordHash: string) {
    await this.users.update(id, { password: passwordHash });
  }

  private withPermissions() {
    return this.users
      .createQueryBuilder('user')
      .innerJoinAndSelect('user.role', 'role')
      .leftJoinAndSelect('role.rolePermissions', 'rolePermission')
      .leftJoinAndSelect('rolePermission.permission', 'permission');
  }
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    contactNumber: user.contactNumber,
    role: user.role.name,
    status: user.status,
    permissions: new Set(
      user.role.status === RoleStatus.Active
        ? user.role.rolePermissions.map(({ permission }) => permission.handle)
        : [],
    ),
  };
}
