import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/AuditLogs.module.js';
import { ApplicationDecision } from './entities/ApplicationDecision.entity.js';
import { MerchantApplication } from './entities/MerchantApplication.entity.js';
import { RiskCheck } from './entities/RiskCheck.entity.js';
import { MerchantApplicationsController } from './MerchantApplications.controller.js';
import { MerchantApplicationsRepository } from './MerchantApplications.repository.js';
import { MerchantApplicationsService } from './MerchantApplications.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MerchantApplication,
      RiskCheck,
      ApplicationDecision,
    ]),
    AuditLogsModule,
  ],
  controllers: [MerchantApplicationsController],
  providers: [MerchantApplicationsRepository, MerchantApplicationsService],
})
export class MerchantApplicationsModule {}
