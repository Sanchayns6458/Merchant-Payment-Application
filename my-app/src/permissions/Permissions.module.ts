import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Permission } from './entities/Permission.entity.js';
import { PermissionsController } from './Permissions.controller.js';
import { PermissionsRepository } from './Permissions.repository.js';
import { PermissionsService } from './Permissions.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Permission])],
  controllers: [PermissionsController],
  providers: [PermissionsRepository, PermissionsService],
  exports: [PermissionsRepository],
})
export class PermissionsModule {}
