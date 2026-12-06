import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuditLogPageResponseDto,
  type AuditLogsQueryDto,
  auditLogsQuerySchema,
} from '../audit-logs/dto/AuditLog.dto.js';
import { RequirePermission } from '../auth/RequirePermission.decorator.js';
import type { AuthUser } from '../users/Users.repository.js';
import { ApiErrors } from '../utils/ApiErrors.decorator.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { ApiResponseDto } from '../utils/dto/ApiResponse.dto.js';
import {
  type AssignReviewerDto,
  assignReviewerSchema,
  type CreateApplicationDto,
  createApplicationSchema,
  type DecideApplicationDto,
  decideApplicationSchema,
  type ListApplicationsQueryDto,
  listApplicationsQuerySchema,
  MerchantApplicationDetailResponseDto,
  MerchantApplicationPageResponseDto,
  MerchantApplicationResponseDto,
  toApplicationDetailDto,
  toApplicationDto,
  type UpdateApplicationDto,
  updateApplicationSchema,
} from './dto/MerchantApplication.dto.js';
import { MerchantApplicationsService } from './MerchantApplications.service.js';

const { merchantApplications: messages } = ConstantMessageService.messages;

@ApiTags(messages.tag)
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('merchant-applications')
export class MerchantApplicationsController {
  constructor(
    private readonly applicationsService: MerchantApplicationsService,
  ) {}

  // several permissions share this route; the service picks the scope
  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: messages.listSummary })
  @ApiOkResponse({ type: MerchantApplicationPageResponseDto })
  @ApiErrors([400, 'limit: Too big: expected number to be <=100'])
  async list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: listApplicationsQuerySchema })
    query: ListApplicationsQueryDto,
  ): Promise<MerchantApplicationPageResponseDto> {
    const { items, meta } = await this.applicationsService.page(actor, query);
    return {
      status: true,
      message: messages.listed,
      data: items.map(toApplicationDto),
      meta,
    };
  }

  @Get(':id')
  @Can.Anyone()
  @ApiOperation({ summary: messages.viewSummary })
  @ApiOkResponse({ type: MerchantApplicationDetailResponseDto })
  @ApiErrors(
    [400, 'Validation failed (uuid is expected)'],
    [404, messages.notFound],
  )
  async findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MerchantApplicationDetailResponseDto> {
    const application = await this.applicationsService.findOne(actor, id);
    return {
      status: true,
      message: messages.fetched,
      data: toApplicationDetailDto(application),
    };
  }

  @Post()
  @RequirePermission('applications.request')
  @ApiOperation({ summary: messages.createSummary })
  @ApiCreatedResponse({ type: MerchantApplicationResponseDto })
  @ApiErrors([400, 'currency: Use an ISO 4217 code such as USD'])
  async create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createApplicationSchema }) body: CreateApplicationDto,
  ): Promise<MerchantApplicationResponseDto> {
    const application = await this.applicationsService.create(actor, body);
    return {
      status: true,
      message: messages.created,
      data: toApplicationDto(application),
    };
  }

  @Patch(':id')
  @RequirePermission('applications.request')
  @ApiOperation({ summary: messages.updateSummary })
  @ApiOkResponse({ type: MerchantApplicationResponseDto })
  @ApiErrors([404, messages.notFound], [409, messages.notEditable])
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateApplicationSchema }) body: UpdateApplicationDto,
  ): Promise<MerchantApplicationResponseDto> {
    const application = await this.applicationsService.update(actor, id, body);
    return {
      status: true,
      message: messages.updated,
      data: toApplicationDto(application),
    };
  }

  @Post(':id/submissions')
  @RequirePermission('applications.request')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: messages.submitSummary })
  @ApiAcceptedResponse({ type: MerchantApplicationResponseDto })
  @ApiErrors(
    [404, messages.notFound],
    [409, messages.notSubmittable],
    [503, messages.queueUnavailable],
  )
  async submit(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MerchantApplicationResponseDto> {
    const application = await this.applicationsService.submit(actor, id);
    return {
      status: true,
      message: messages.submitted,
      data: toApplicationDto(application),
    };
  }

  @Put(':id/reviewer')
  @RequirePermission('applications.assign.reviewer')
  @ApiOperation({ summary: messages.assignSummary })
  @ApiOkResponse({ type: MerchantApplicationResponseDto })
  @ApiErrors(
    [400, messages.creatorCannotReview],
    [404, messages.notFound],
    [409, messages.notAssignable],
  )
  async assignReviewer(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: assignReviewerSchema }) body: AssignReviewerDto,
  ): Promise<MerchantApplicationResponseDto> {
    const application = await this.applicationsService.assignReviewer(
      actor,
      id,
      body,
    );
    return {
      status: true,
      message: messages.reviewerAssigned,
      data: toApplicationDto(application),
    };
  }

  @Post(':id/decisions')
  @RequirePermission('applications.review')
  @ApiOperation({ summary: messages.decideSummary })
  @ApiCreatedResponse({ type: MerchantApplicationResponseDto })
  @ApiErrors(
    [400, `note: ${messages.noteRequired}`],
    [403, messages.notAssignedReviewer],
    [404, messages.notFound],
    [409, messages.invalidTransition],
  )
  async decide(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: decideApplicationSchema }) body: DecideApplicationDto,
  ): Promise<MerchantApplicationResponseDto> {
    const application = await this.applicationsService.decide(actor, id, body);
    return {
      status: true,
      message: messages.decided,
      data: toApplicationDto(application),
    };
  }

  @Get(':id/audit-logs')
  @RequirePermission('audit_logs.view_all')
  @ApiOperation({ summary: messages.auditSummary })
  @ApiOkResponse({ type: AuditLogPageResponseDto })
  async auditTrail(
    @Param('id', ParseUUIDPipe) id: string,
    @Query({ schema: auditLogsQuerySchema }) query: AuditLogsQueryDto,
  ): Promise<AuditLogPageResponseDto> {
    const { items, meta } = await this.applicationsService.auditTrail(
      id,
      query,
    );
    return {
      status: true,
      message: messages.auditListed,
      data: items.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorType: row.actorType,
        action: row.action,
        auditableType: row.auditableType,
        auditableId: row.auditableId,
        metadata: row.metadata,
        createdAt: row.createdAt,
      })),
      meta,
    };
  }

  @Delete(':id')
  @RequirePermission('applications.request')
  @ApiOperation({ summary: messages.deleteSummary })
  @ApiOkResponse({ type: ApiResponseDto })
  @ApiErrors([404, messages.notFound], [409, messages.notDeletable])
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiResponseDto> {
    await this.applicationsService.remove(actor, id);
    return { status: true, message: messages.deleted };
  }
}
