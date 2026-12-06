import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QUEUES } from '../../src/config/queue.config.js';
import { ApplicationDecision } from '../../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { MerchantApplication } from '../../src/merchant-applications/entities/MerchantApplication.entity.js';
import { RiskCheck } from '../../src/merchant-applications/entities/RiskCheck.entity.js';
import { Permission } from '../../src/permissions/entities/Permission.entity.js';
import { Role } from '../../src/roles/entities/Role.entity.js';
import { RolePermission } from '../../src/roles/entities/RolePermission.entity.js';
import { User } from '../../src/users/entities/User.entity.js';
import { ApplicationMailProcessor } from './ApplicationMail.processor.js';
import { ApplicationDecidedMail } from './templates/ApplicationDecided.mail.js';
import { ApplicationRiskReviewedMail } from './templates/ApplicationRiskReviewed.mail.js';
import { ApplicationSubmittedMail } from './templates/ApplicationSubmitted.mail.js';
import { ReviewerAssignedMail } from './templates/ReviewerAssigned.mail.js';

@Module({
  imports: [
    // the application's user relations pull in the whole user and role graph
    TypeOrmModule.forFeature([
      MerchantApplication,
      RiskCheck,
      ApplicationDecision,
      User,
      Role,
      RolePermission,
      Permission,
    ]),
    BullModule.registerQueue({ name: QUEUES.APPLICATION_MAIL }),
  ],
  providers: [
    ApplicationMailProcessor,
    ApplicationSubmittedMail,
    ApplicationRiskReviewedMail,
    ReviewerAssignedMail,
    ApplicationDecidedMail,
  ],
})
export class ApplicationMailModule {}
