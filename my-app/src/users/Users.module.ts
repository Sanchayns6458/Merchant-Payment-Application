import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule } from '../notifications/Notifications.module.js';
import { RolesModule } from '../roles/Roles.module.js';
import { User } from './entities/User.entity.js';
import { UsersController } from './Users.controller.js';
import { UsersRepository } from './Users.repository.js';
import { UsersService } from './Users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User]), RolesModule, NotificationsModule],
  controllers: [UsersController],
  providers: [UsersRepository, UsersService],
  exports: [UsersRepository],
})
export class UsersModule {}
