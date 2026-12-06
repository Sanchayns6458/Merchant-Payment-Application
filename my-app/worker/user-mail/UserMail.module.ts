import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QUEUES } from '../../src/config/queue.config.js';
import { Permission } from '../../src/permissions/entities/Permission.entity.js';
import { Role } from '../../src/roles/entities/Role.entity.js';
import { RolePermission } from '../../src/roles/entities/RolePermission.entity.js';
import { User } from '../../src/users/entities/User.entity.js';
import { UserInvitedMail } from './templates/UserInvited.mail.js';
import { UserRoleChangedMail } from './templates/UserRoleChanged.mail.js';
import { UserStatusChangedMail } from './templates/UserStatusChanged.mail.js';
import { UserMailProcessor } from './UserMail.processor.js';

@Module({
  imports: [
    // User needs its role relation mapped, which pulls in the whole role graph
    TypeOrmModule.forFeature([User, Role, RolePermission, Permission]),
    BullModule.registerQueue({ name: QUEUES.MAIL }),
  ],
  providers: [
    UserMailProcessor,
    UserInvitedMail,
    UserStatusChangedMail,
    UserRoleChangedMail,
  ],
})
export class UserMailModule {}
