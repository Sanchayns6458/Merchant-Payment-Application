import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsModule } from '../permissions/Permissions.module.js';
import { Role } from './entities/Role.entity.js';
import { RolePermission } from './entities/RolePermission.entity.js';
import { RolesController } from './Roles.controller.js';
import { RolesRepository } from './Roles.repository.js';
import { RolesService } from './Roles.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Role, RolePermission]),
    PermissionsModule,
  ],
  controllers: [RolesController],
  providers: [RolesRepository, RolesService],
  exports: [RolesRepository],
})
export class RolesModule {}
