import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { DataSource } from 'typeorm';
import { AuditLogsService } from '../audit-logs/AuditLogs.service.js';
import { PermissionPolicy } from '../auth/Permission.policy.js';
import type { PermissionHandle } from '../permissions/permissionHandles.js';
import { AuditLogsRepository } from '../audit-logs/AuditLogs.repository.js';
import { UserStatus } from '../users/entities/User.entity.js';
import { type AuthUser, UsersRepository } from '../users/Users.repository.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import type { AuditLogsQueryDto } from '../audit-logs/dto/AuditLog.dto.js';
import type {
  AssignReviewerDto,
  CreateApplicationDto,
  DecideApplicationDto,
  ListApplicationsQueryDto,
  UpdateApplicationDto,
} from './dto/MerchantApplication.dto.js';
import { ApplicationJobs } from './ApplicationJobs.service.js';
import {
  ApplicationStatus,
  RiskStatus,
} from './entities/MerchantApplication.entity.js';
import {
  type ApplicationScope,
  MerchantApplicationsRepository,
} from './MerchantApplications.repository.js';

const EDITABLE = [ApplicationStatus.Draft, ApplicationStatus.InfoRequested];
// assigned once submitted, and reassignable until a decision is made
const ASSIGNABLE = [ApplicationStatus.Submitted, ApplicationStatus.InReview];

@Injectable()
export class MerchantApplicationsService {
  constructor(
    private readonly applicationsRepository: MerchantApplicationsRepository,
    private readonly dataSource: DataSource,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditLogsService,
    private readonly auditLogsRepository: AuditLogsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly jobs: ApplicationJobs,
    private readonly constantMessage: ConstantMessageService,
  ) {}

  private get messages() {
    return this.constantMessage.messages.merchantApplications;
  }

  async page(actor: AuthUser, query: ListApplicationsQueryDto) {
    const scope = await this.scopeFor(actor, 'applications.view_all');
    const { items, total } = await this.applicationsRepository.page(
      scope,
      query,
    );
    const meta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
    return { items, meta };
  }

  async findOne(actor: AuthUser, id: string) {
    const scope = await this.scopeFor(actor, 'applications.view');
    const application = await this.applicationsRepository.findDetailInScope(
      id,
      scope,
    );
    if (!application) throw new NotFoundException(this.messages.notFound);
    return application;
  }

  async create(actor: AuthUser, fields: CreateApplicationDto) {
    const id = await this.dataSource.transaction(async (manager) => {
      const id = await this.applicationsRepository.create(
        manager,
        actor.id,
        fields,
      );
      await this.audit.record(manager, {
        action: 'application.created',
        auditable: ['merchant_application', id],
        actorId: actor.id,
        metadata: {
          businessName: fields.businessName,
          status: ApplicationStatus.Draft,
        },
      });
      return id;
    });
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
  }

  async update(actor: AuthUser, id: string, changes: UpdateApplicationDto) {
    await this.dataSource.transaction(async (manager) => {
      const application = await this.applicationsRepository.lockOwn(
        manager,
        id,
        actor.id,
      );
      if (!application) throw new NotFoundException(this.messages.notFound);
      if (!EDITABLE.includes(application.status)) {
        throw new ConflictException(this.messages.notEditable);
      }
      await this.applicationsRepository.update(manager, id, changes);
      // only the fields that really changed, as before and after
      const changed = Object.entries(changes).filter(
        ([field, value]) =>
          application[field as keyof UpdateApplicationDto] !== value,
      );
      await this.audit.record(manager, {
        action: 'application.updated',
        auditable: ['merchant_application', id],
        actorId: actor.id,
        metadata: {
          changes: Object.fromEntries(
            changed.map(([field, to]) => [
              field,
              { from: application[field as keyof UpdateApplicationDto], to },
            ]),
          ),
        },
      });
    });
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
  }

  async remove(actor: AuthUser, id: string) {
    await this.dataSource.transaction(async (manager) => {
      const application = await this.applicationsRepository.lockOwn(
        manager,
        id,
        actor.id,
      );
      if (!application) throw new NotFoundException(this.messages.notFound);
      // a submitted application stays, so its review and audit trail stay whole
      if (application.status !== ApplicationStatus.Draft) {
        throw new ConflictException(this.messages.notDeletable);
      }
      await this.applicationsRepository.delete(manager, id);
      await this.audit.record(manager, {
        action: 'application.deleted',
        auditable: ['merchant_application', id],
        actorId: actor.id,
        metadata: { businessName: application.businessName },
      });
    });
  }

  async submit(actor: AuthUser, id: string) {
    const submissionNumber = await this.dataSource.transaction(
      async (manager) => {
        // the row lock makes a second, simultaneous submit wait and then see SUBMITTED
        const application = await this.applicationsRepository.lockOwn(
          manager,
          id,
          actor.id,
        );
        if (!application) throw new NotFoundException(this.messages.notFound);
        if (!EDITABLE.includes(application.status)) {
          throw new ConflictException(this.messages.notSubmittable);
        }
        const submissionNumber = application.submissionNumber + 1;
        await this.applicationsRepository.update(manager, id, {
          status: ApplicationStatus.Submitted,
          riskStatus: RiskStatus.Pending,
          submissionNumber,
        });
        await this.audit.record(manager, {
          action: 'application.submitted',
          auditable: ['merchant_application', id],
          actorId: actor.id,
          metadata: { submissionNumber, fromStatus: application.status },
        });
        // queued before commit: if Redis is down the submit rolls back. A job that
        // runs before the commit lands sees the old number and retries.
        try {
          await this.jobs.riskReview(id, submissionNumber);
        } catch {
          throw new ServiceUnavailableException(this.messages.queueUnavailable);
        }
        return submissionNumber;
      },
    );
    await this.jobs.submitted(id, submissionNumber, actor.id);
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
  }

  async assignReviewer(
    actor: AuthUser,
    id: string,
    { reviewerId }: AssignReviewerDto,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const application = await this.applicationsRepository.lock(manager, id);
      if (!application) throw new NotFoundException(this.messages.notFound);
      if (!ASSIGNABLE.includes(application.status)) {
        throw new ConflictException(this.messages.notAssignable);
      }
      // applications.manage covers both request and review, so without this an
      // admin could create, assign themselves and approve their own application
      if (reviewerId === application.createdById) {
        throw new BadRequestException(this.messages.creatorCannotReview);
      }
      // checked by permission, not role name, so a custom reviewer role works too
      const reviewer = await this.usersRepository.findById(reviewerId);
      if (
        !reviewer ||
        reviewer.status !== UserStatus.Active ||
        !(await this.can(reviewer, 'applications.review'))
      ) {
        throw new BadRequestException(this.messages.reviewerNotEligible);
      }
      await this.applicationsRepository.update(manager, id, {
        assignedReviewerId: reviewerId,
      });
      await this.audit.record(manager, {
        action: 'application.reviewer_assigned',
        auditable: ['merchant_application', id],
        actorId: actor.id,
        metadata: {
          reviewerId,
          previousReviewerId: application.assignedReviewerId,
        },
      });
    });
    await this.jobs.reviewerAssigned(id, reviewerId, actor.id);
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
  }

  async decide(
    actor: AuthUser,
    id: string,
    { decision, note }: DecideApplicationDto,
  ) {
    const scope = await this.scopeFor(actor, 'applications.view');
    const application = await this.applicationsRepository.findInScope(
      id,
      scope,
    );
    if (!application) throw new NotFoundException(this.messages.notFound);
    // applications.manage reaches this route, but only the assigned reviewer may decide
    if (application.assignedReviewerId !== actor.id) {
      throw new ForbiddenException(this.messages.notAssignedReviewer);
    }
    const decisionId = await this.dataSource.transaction(async (manager) => {
      const decisionId = await this.applicationsRepository.decide(
        manager,
        id,
        actor.id,
        decision,
        note ?? null,
      );
      if (!decisionId) {
        throw new ConflictException(this.messages.invalidTransition);
      }
      await this.audit.record(manager, {
        action: 'application.decided',
        auditable: ['merchant_application', id],
        actorId: actor.id,
        metadata: {
          decision,
          fromStatus: ApplicationStatus.InReview,
          note: note ?? null,
        },
      });
      return decisionId;
    });
    await this.jobs.decided(id, decisionId);
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
  }

  // the trail outlives a deleted draft, so this doesn't require the application to exist
  async auditTrail(id: string, query: AuditLogsQueryDto) {
    const { items, total } = await this.auditLogsRepository.pageFor(
      'merchant_application',
      id,
      query,
    );
    const meta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
    return { items, meta };
  }

  // The list and detail routes are open to every signed-in user; this decides what they see.
  // Same policy as the routes, so applications.manage covers every handle here.
  private async scopeFor(
    actor: AuthUser,
    seeAllHandle: PermissionHandle,
  ): Promise<ApplicationScope> {
    if (await this.can(actor, seeAllHandle)) return 'all';
    const createdById = (await this.can(actor, 'applications.request'))
      ? actor.id
      : null;
    const assignedReviewerId = (await this.can(actor, 'applications.review'))
      ? actor.id
      : null;
    if (!createdById && !assignedReviewerId) {
      throw new ForbiddenException(this.messages.noReadPermission);
    }
    return { createdById, assignedReviewerId };
  }

  private can(actor: AuthUser, handle: PermissionHandle) {
    return this.authorization.can(PermissionPolicy, 'has', actor, handle);
  }
}
