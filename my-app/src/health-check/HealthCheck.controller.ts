import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { ApiResponseDto } from '../utils/dto/ApiResponse.dto.js';
import { ErrorResponseDto } from '../utils/dto/ErrorResponse.dto.js';
import { HealthCheckService } from './HealthCheck.service.js';

const { healthCheck, common } = ConstantMessageService.messages;

// No endpoint here takes input, so a 400 can't happen; a dependency that is down is a 503
@ApiTags(healthCheck.tag)
@Public()
@ApiInternalServerErrorResponse({
  description: common.internalServerErrorResponse,
  type: ErrorResponseDto,
  example: { status: false, message: common.internalServerError },
})
// outside /api/v1: the Docker healthcheck calls these paths directly
@Controller({ path: 'healthchecks', version: VERSION_NEUTRAL })
export class HealthCheckController {
  constructor(private readonly healthCheckService: HealthCheckService) {}

  @Get()
  @ApiOperation({ summary: healthCheck.appSummary })
  @ApiOkResponse({
    description: healthCheck.appOkResponse,
    type: ApiResponseDto,
    example: { status: true, message: healthCheck.success },
  })
  check(): ApiResponseDto {
    return this.healthCheckService.check();
  }

  @Get('database')
  @ApiOperation({ summary: healthCheck.databaseSummary })
  @ApiOkResponse({
    description: healthCheck.databaseOkResponse,
    type: ApiResponseDto,
    example: { status: true, message: healthCheck.success },
  })
  @ApiServiceUnavailableResponse({
    description: healthCheck.databaseDownResponse,
    type: ErrorResponseDto,
    example: { status: false, message: healthCheck.databaseDown },
  })
  checkDatabase(): Promise<ApiResponseDto> {
    return this.healthCheckService.checkDatabase();
  }

  @Get('redis')
  @ApiOperation({ summary: healthCheck.redisSummary })
  @ApiOkResponse({
    description: healthCheck.redisOkResponse,
    type: ApiResponseDto,
    example: { status: true, message: healthCheck.success },
  })
  @ApiServiceUnavailableResponse({
    description: healthCheck.redisDownResponse,
    type: ErrorResponseDto,
    example: { status: false, message: healthCheck.redisDown },
  })
  checkRedis(): Promise<ApiResponseDto> {
    return this.healthCheckService.checkRedis();
  }
}
