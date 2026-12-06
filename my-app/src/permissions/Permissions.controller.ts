import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../auth/RequirePermission.decorator.js';
import { ApiErrors } from '../utils/ApiErrors.decorator.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import {
  PermissionDetailResponseDto,
  PermissionListResponseDto,
  PermissionResponseDto,
  toPermissionDto,
  type UpdatePermissionDto,
  updatePermissionSchema,
} from './dto/Permission.dto.js';
import { PermissionsService } from './Permissions.service.js';

const { permissions } = ConstantMessageService.messages;

@ApiTags(permissions.tag)
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @RequirePermission('permissions.view_all')
  @ApiOperation({ summary: permissions.listSummary })
  @ApiOkResponse({ type: PermissionListResponseDto })
  async list(): Promise<PermissionListResponseDto> {
    const all = await this.permissionsService.list();
    return {
      status: true,
      message: permissions.listed,
      data: all.map(toPermissionDto),
    };
  }

  @Get(':id')
  @RequirePermission('permissions.view')
  @ApiOperation({ summary: permissions.viewSummary })
  @ApiOkResponse({ type: PermissionDetailResponseDto })
  @ApiErrors(
    [400, 'Validation failed (uuid is expected)'],
    [404, permissions.notFound],
  )
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PermissionDetailResponseDto> {
    const permission = await this.permissionsService.findOne(id);
    return {
      status: true,
      message: permissions.fetched,
      data: { ...toPermissionDto(permission), roles: permission.roles },
    };
  }

  @Patch(':id')
  @RequirePermission('permissions.update')
  @ApiOperation({ summary: permissions.updateSummary })
  @ApiOkResponse({ type: PermissionResponseDto })
  @ApiErrors([400, 'Unrecognized key: "handle"'], [404, permissions.notFound])
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updatePermissionSchema }) body: UpdatePermissionDto,
  ): Promise<PermissionResponseDto> {
    const permission = await this.permissionsService.update(id, body);
    return {
      status: true,
      message: permissions.updated,
      data: toPermissionDto(permission),
    };
  }
}
