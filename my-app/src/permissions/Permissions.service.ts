import { Injectable, NotFoundException } from '@nestjs/common';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import type { UpdatePermissionDto } from './dto/Permission.dto.js';
import { PermissionsRepository } from './Permissions.repository.js';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly permissionsRepository: PermissionsRepository,
    private readonly constantMessage: ConstantMessageService,
  ) {}

  private get messages() {
    return this.constantMessage.messages.permissions;
  }

  list() {
    return this.permissionsRepository.list();
  }

  async findOne(id: string) {
    const permission = await this.permissionsRepository.findById(id);
    if (!permission) throw new NotFoundException(this.messages.notFound);
    const roles = await this.permissionsRepository.rolesWith(id);
    return { ...permission, roles };
  }

  async update(id: string, { name }: UpdatePermissionDto) {
    const permission = await this.permissionsRepository.findById(id);
    if (!permission) throw new NotFoundException(this.messages.notFound);
    await this.permissionsRepository.rename(id, name);
    return { ...permission, name };
  }
}
