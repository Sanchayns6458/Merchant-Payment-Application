import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Permission } from '../permissions/entities/Permission.entity.js';
import { Role } from '../roles/entities/Role.entity.js';
import { RolePermission } from '../roles/entities/RolePermission.entity.js';
import { User } from './entities/User.entity.js';
import { UsersRepository } from './Users.repository.js';

// Sign-in loads a user with their role and its permissions, so the whole graph is registered
@Module({
  imports: [TypeOrmModule.forFeature([User, Role, RolePermission, Permission])],
  providers: [UsersRepository],
  exports: [UsersRepository],
})
export class UsersModule {}
