import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import {
  ApplicationDecision,
  type DecisionType,
} from './entities/ApplicationDecision.entity.js';
import type {
  CreateApplicationDto,
  ListApplicationsQueryDto,
  UpdateApplicationDto,
} from './dto/MerchantApplication.dto.js';
import {
  ApplicationStatus,
  MerchantApplication,
} from './entities/MerchantApplication.entity.js';

// 'all', or the caller's own rows and/or the rows assigned to them.
// A row matches when either id matches; null leaves that side out.
export type ApplicationScope =
  'all' | { createdById: string | null; assignedReviewerId: string | null };

@Injectable()
export class MerchantApplicationsRepository {
  constructor(
    @InjectRepository(MerchantApplication)
    private readonly applications: Repository<MerchantApplication>,
  ) {}

  // the scope is part of the query, so totals count only rows the caller may see
  async page(
    scope: ApplicationScope,
    { page, limit, status, riskStatus }: ListApplicationsQueryDto,
  ) {
    const query = this.scoped(scope)
      .orderBy('application.created_at', 'DESC')
      .addOrderBy('application.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);
    if (status) query.andWhere('application.status = :status', { status });
    if (riskStatus) {
      query.andWhere('application.risk_status = :riskStatus', { riskStatus });
    }
    const [items, total] = await query.getManyAndCount();
    return { items, total };
  }

  findInScope(id: string, scope: ApplicationScope) {
    return this.scoped(scope).andWhere('application.id = :id', { id }).getOne();
  }

  findDetailInScope(id: string, scope: ApplicationScope) {
    return this.scoped(scope)
      .leftJoinAndSelect('application.riskChecks', 'riskCheck')
      .leftJoinAndSelect('application.decisions', 'decision')
      .andWhere('application.id = :id', { id })
      .orderBy('riskCheck.submission_number', 'ASC')
      .addOrderBy('decision.created_at', 'ASC')
      .getOne();
  }

  // locks the row until the transaction ends, so a submit can't slip in between check and write
  lockOwn(manager: EntityManager, id: string, ownerId: string) {
    return manager.findOne(MerchantApplication, {
      where: { id, createdById: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  lock(manager: EntityManager, id: string) {
    return manager.findOne(MerchantApplication, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  // Only matches while the application is in review and still assigned to this reviewer,
  // so a reassignment or a second decision in between makes it affect nothing.
  // Returns the new decision's id, or null when nothing matched.
  async decide(
    manager: EntityManager,
    id: string,
    reviewerId: string,
    decision: DecisionType,
    note: string | null,
  ) {
    const result = await manager
      .createQueryBuilder()
      .update(MerchantApplication)
      .set({ status: decision as unknown as ApplicationStatus })
      .where('id = :id', { id })
      .andWhere('assigned_reviewer_id = :reviewerId', { reviewerId })
      .andWhere('status = :inReview', { inReview: ApplicationStatus.InReview })
      .execute();
    if (!result.affected) return null;
    const { identifiers } = await manager.insert(ApplicationDecision, {
      applicationId: id,
      reviewerId,
      decision,
      note,
    });
    return identifiers[0].id as string;
  }

  async create(
    manager: EntityManager,
    createdById: string,
    fields: CreateApplicationDto,
  ) {
    const { identifiers } = await manager.insert(MerchantApplication, {
      ...fields,
      createdById,
    });
    return identifiers[0].id as string;
  }

  async update(
    manager: EntityManager,
    id: string,
    changes: UpdateApplicationDto &
      Partial<
        Pick<
          MerchantApplication,
          'status' | 'riskStatus' | 'submissionNumber' | 'assignedReviewerId'
        >
      >,
  ) {
    await manager.update(MerchantApplication, id, changes);
  }

  async delete(manager: EntityManager, id: string) {
    await manager.delete(MerchantApplication, id);
  }

  private scoped(
    scope: ApplicationScope,
  ): SelectQueryBuilder<MerchantApplication> {
    const query = this.applications.createQueryBuilder('application');
    if (scope === 'all') return query;
    const visible: string[] = [];
    if (scope.createdById) {
      visible.push('application.created_by_id = :createdById');
    }
    if (scope.assignedReviewerId) {
      visible.push('application.assigned_reviewer_id = :assignedReviewerId');
    }
    return query.where(`(${visible.join(' OR ')})`, scope);
  }
}
