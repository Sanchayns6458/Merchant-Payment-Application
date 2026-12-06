import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../auth/RequirePermission.decorator.js';
import { ApiErrors } from '../utils/ApiErrors.decorator.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import {
  type CreateUserDto,
  createUserSchema,
  type ListUsersQueryDto,
  listUsersQuerySchema,
  toUserDto,
  type UpdateUserDto,
  updateUserSchema,
  UserPageResponseDto,
  UserResponseDto,
} from './dto/User.dto.js';
import type { AuthUser } from './Users.repository.js';
import { UsersService } from './Users.service.js';

const { users } = ConstantMessageService.messages;

@ApiTags(users.tag)
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermission('users.view_all')
  @ApiOperation({ summary: users.listSummary })
  @ApiOkResponse({
    description: users.listOkResponse,
    type: UserPageResponseDto,
  })
  @ApiErrors([400, 'limit: Too big: expected number to be <=100'])
  async list(
    @Query({ schema: listUsersQuerySchema }) query: ListUsersQueryDto,
  ): Promise<UserPageResponseDto> {
    const { items, meta } = await this.usersService.page(query);
    return {
      status: true,
      message: users.listed,
      data: items.map(toUserDto),
      meta,
    };
  }

  @Get(':id')
  @RequirePermission('users.view')
  @ApiOperation({ summary: users.viewSummary })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiErrors(
    [400, 'Validation failed (uuid is expected)'],
    [404, users.notFound],
  )
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.findOne(id);
    return { status: true, message: users.fetched, data: toUserDto(user) };
  }

  @Post()
  @RequirePermission('users.create')
  @ApiOperation({ summary: users.createSummary })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiErrors([400, users.unknownRole], [409, users.emailTaken])
  async create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createUserSchema }) body: CreateUserDto,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.create(actor, body);
    return { status: true, message: users.created, data: toUserDto(user) };
  }

  // each part of the body needs its own permission, so the service checks them
  @Patch(':id')
  @Can.Anyone()
  @ApiOperation({ summary: users.updateSummary })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiErrors(
    [400, users.ownRole],
    [403, users.updateForbidden],
    [404, users.notFound],
  )
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserDto,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.update(actor, id, body);
    return { status: true, message: users.updated, data: toUserDto(user) };
  }
}
