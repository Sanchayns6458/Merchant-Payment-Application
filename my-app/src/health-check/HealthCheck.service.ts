import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Redis } from 'ioredis';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import type { ApiResponseDto } from '../utils/dto/ApiResponse.dto.js';

export const REDIS_HEALTH_CLIENT = Symbol('REDIS_HEALTH_CLIENT');

// A dependency that hangs counts as down; the probe must answer quickly either way
const PING_TIMEOUT_MS = 3000;

@Injectable()
export class HealthCheckService implements OnModuleDestroy {
  private readonly logger = new Logger(HealthCheckService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS_HEALTH_CLIENT) private readonly redis: Redis,
    private readonly constantMessage: ConstantMessageService,
  ) {}

  // Liveness: the process is up; touches no dependency
  check(): ApiResponseDto {
    return {
      status: true,
      message: this.constantMessage.messages.healthCheck.success,
    };
  }

  async checkDatabase(): Promise<ApiResponseDto> {
    const { healthCheck } = this.constantMessage.messages;
    await this.ping(
      'PostgreSQL',
      () => this.dataSource.query('SELECT 1'),
      healthCheck.databaseDown,
    );
    return { status: true, message: healthCheck.success };
  }

  async checkRedis(): Promise<ApiResponseDto> {
    const { healthCheck } = this.constantMessage.messages;
    await this.ping('Redis', () => this.redis.ping(), healthCheck.redisDown);
    return { status: true, message: healthCheck.success };
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }

  private async ping(
    name: string,
    run: () => Promise<unknown>,
    downMessage: string,
  ) {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${name} ping timed out`)),
        PING_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([run(), timeout]);
    } catch (error) {
      this.logger.warn(`${name} health check failed`, { error: String(error) });
      throw new ServiceUnavailableException({
        status: false,
        message: downMessage,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
