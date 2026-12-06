import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../../src/audit-logs/AuditLogs.module.js';
import { QUEUES } from '../../src/config/queue.config.js';
import { ApplicationDecision } from '../../src/merchant-applications/entities/ApplicationDecision.entity.js';
import { MerchantApplication } from '../../src/merchant-applications/entities/MerchantApplication.entity.js';
import { RiskCheck } from '../../src/merchant-applications/entities/RiskCheck.entity.js';
import { Permission } from '../../src/permissions/entities/Permission.entity.js';
import { Role } from '../../src/roles/entities/Role.entity.js';
import { RolePermission } from '../../src/roles/entities/RolePermission.entity.js';
import { User } from '../../src/users/entities/User.entity.js';
import { FakeKybProvider } from './FakeKybProvider.js';
import { RiskReviewProcessor } from './RiskReview.processor.js';

@Module({
  imports: [
    // the creator, reviewer and audit actor relations pull in the whole user and role graph
    TypeOrmModule.forFeature([
      MerchantApplication,
      RiskCheck,
      ApplicationDecision,
      User,
      Role,
      RolePermission,
      Permission,
    ]),
    BullModule.registerQueue(
      { name: QUEUES.RISK_REVIEW },
      // the worker queues the risk result email for the application-mail processor
      { name: QUEUES.APPLICATION_MAIL },
    ),
    AuditLogsModule,
  ],
  providers: [RiskReviewProcessor, FakeKybProvider],
})
export class RiskReviewModule {}
