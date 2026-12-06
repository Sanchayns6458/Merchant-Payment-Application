import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsRepository } from './AuditLogs.repository.js';
import { AuditLogsService } from './AuditLogs.service.js';
import { AuditLog } from './entities/AuditLog.entity.js';

// Used by the API and the worker alike: both record what they change
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [AuditLogsService, AuditLogsRepository],
  exports: [AuditLogsService, AuditLogsRepository],
})
export class AuditLogsModule {}
