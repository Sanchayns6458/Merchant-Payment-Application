import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuditableType } from './auditableTypes.js';
import { AuditLog } from './entities/AuditLog.entity.js';

@Injectable()
export class AuditLogsRepository {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
  ) {}

  async pageFor(
    auditableType: AuditableType,
    auditableId: string,
    { page, limit }: { page: number; limit: number },
  ) {
    const [items, total] = await this.auditLogs.findAndCount({
      where: { auditableType, auditableId },
      order: { createdAt: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total };
  }
}
