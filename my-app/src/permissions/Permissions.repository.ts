import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Permission } from './entities/Permission.entity.js';

@Injectable()
export class PermissionsRepository {
  constructor(
    @InjectRepository(Permission)
    private readonly permissions: Repository<Permission>,
  ) {}

  list() {
    return this.permissions.find({ order: { handle: 'ASC' } });
  }

  findById(id: string) {
    return this.permissions.findOneBy({ id });
  }

  findByIds(ids: string[]) {
    return ids.length
      ? this.permissions.findBy({ id: In(ids) })
      : Promise.resolve([]);
  }

  findByHandles(handles: string[]) {
    return handles.length
      ? this.permissions.findBy({ handle: In(handles) })
      : Promise.resolve([]);
  }

  async rolesWith(permissionId: string): Promise<string[]> {
    const rows = await this.permissions.manager.query<{ name: string }[]>(
      `SELECT r."name" FROM "role_permissions" rp
       JOIN "roles" r ON r."id" = rp."role_id"
       WHERE rp."permission_id" = $1
       ORDER BY r."name"`,
      [permissionId],
    );
    return rows.map((row) => row.name);
  }

  async rename(id: string, name: string) {
    await this.permissions.update(id, { name });
  }
}
