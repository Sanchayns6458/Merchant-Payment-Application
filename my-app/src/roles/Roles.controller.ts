import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import { RequirePermission } from '../auth/RequirePermission.decorator.js';
import type { AuthUser } from '../users/Users.repository.js';
import { ApiErrors } from '../utils/ApiErrors.decorator.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { ApiResponseDto } from '../utils/dto/ApiResponse.dto.js';
import {
  type AssignRolePermissionsDto,
  assignRolePermissionsSchema,
  type CreateRoleDto,
  createRoleSchema,
  RoleListResponseDto,
  RoleResponseDto,
  type UpdateRoleDto,
  updateRoleSchema,
} from './dto/Role.dto.js';
import { RolesService } from './Roles.service.js';

const { roles } = ConstantMessageService.messages;

@ApiTags(roles.tag)
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermission('roles.view_all')
  @ApiOperation({ summary: roles.listSummary })
  @ApiOkResponse({ type: RoleListResponseDto })
  async list(): Promise<RoleListResponseDto> {
    return {
      status: true,
      message: roles.listed,
      data: await this.rolesService.list(),
    };
  }

  @Get(':id')
  @RequirePermission('roles.view')
  @ApiOperation({ summary: roles.viewSummary })
  @ApiOkResponse({ type: RoleResponseDto })
  @ApiErrors(
    [400, 'Validation failed (uuid is expected)'],
    [404, roles.notFound],
  )
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RoleResponseDto> {
    return {
      status: true,
      message: roles.fetched,
      data: await this.rolesService.findOne(id),
    };
  }

  @Post()
  @RequirePermission('roles.create')
  @ApiOperation({ summary: roles.createSummary })
  @ApiCreatedResponse({ type: RoleResponseDto })
  @ApiErrors(
    [400, `${roles.unknownPermissions}: applications.raed`],
    [409, roles.nameTaken],
  )
  async create(
    @Body({ schema: createRoleSchema }) body: CreateRoleDto,
  ): Promise<RoleResponseDto> {
    return {
      status: true,
      message: roles.created,
      data: await this.rolesService.create(body),
    };
  }

  @Patch(':id')
  @RequirePermission('roles.update')
  @ApiOperation({ summary: roles.updateSummary })
  @ApiOkResponse({ type: RoleResponseDto })
  @ApiErrors(
    [400, roles.ownRole],
    [404, roles.notFound],
    [409, roles.lastManage],
  )
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateRoleSchema }) body: UpdateRoleDto,
  ): Promise<RoleResponseDto> {
    return {
      status: true,
      message: roles.updated,
      data: await this.rolesService.update(actor, id, body),
    };
  }

  @Delete(':id')
  @RequirePermission('roles.delete')
  @ApiOperation({ summary: roles.deleteSummary })
  @ApiOkResponse({
    type: ApiResponseDto,
    example: { status: true, message: roles.deleted },
  })
  @ApiErrors(
    [400, roles.builtInDelete],
    [404, roles.notFound],
    [409, roles.inUse],
  )
  async delete(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiResponseDto> {
    await this.rolesService.delete(actor, id);
    return { status: true, message: roles.deleted };
  }

  @Patch(':id/permissions')
  @RequirePermission('roles.manage')
  @ApiOperation({ summary: roles.permissionsSummary })
  @ApiOkResponse({ type: RoleResponseDto })
  @ApiErrors([400, roles.unknownPermissions], [404, roles.notFound])
  async assignPermissions(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: assignRolePermissionsSchema })
    body: AssignRolePermissionsDto,
  ): Promise<RoleResponseDto> {
    return {
      status: true,
      message: roles.permissionsAssigned,
      data: await this.rolesService.assignPermissions(actor, id, body),
    };
  }

  @Delete(':id/permissions/:permissionId')
  @RequirePermission('roles.manage')
  @ApiOperation({ summary: roles.removePermissionSummary })
  @ApiOkResponse({ type: RoleResponseDto })
  @ApiErrors(
    [400, roles.ownRole],
    [404, roles.permissionNotAssigned],
    [409, roles.lastManage],
  )
  async removePermission(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
  ): Promise<RoleResponseDto> {
    return {
      status: true,
      message: roles.permissionRemoved,
      data: await this.rolesService.removePermission(actor, id, permissionId),
    };
  }
}
