import {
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
import type { AuthUser } from '../users/Users.repository.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import type {
  CreateApplicationDto,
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

@Injectable()
export class MerchantApplicationsService {
  constructor(
    private readonly applicationsRepository: MerchantApplicationsRepository,
    private readonly dataSource: DataSource,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditLogsService,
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
    await this.dataSource.transaction(async (manager) => {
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
    });
    return (await this.applicationsRepository.findInScope(id, 'all'))!;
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
