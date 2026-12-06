import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import {
  HealthCheckService,
  REDIS_HEALTH_CLIENT,
} from './HealthCheck.service.js';

const { healthCheck } = ConstantMessageService.messages;

describe('HealthCheckService', () => {
  const dataSource = { query: vi.fn() };
  const redis = { ping: vi.fn(), disconnect: vi.fn() };
  let service: HealthCheckService;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthCheckService,
        ConstantMessageService,
        { provide: DataSource, useValue: dataSource },
        { provide: REDIS_HEALTH_CLIENT, useValue: redis },
      ],
    }).compile();
    service = moduleRef.get(HealthCheckService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports the app as up without touching dependencies', () => {
    expect(service.check()).toEqual({ status: true, message: 'success' });
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(redis.ping).not.toHaveBeenCalled();
  });

  it('pings PostgreSQL with SELECT 1', async () => {
    dataSource.query.mockResolvedValue([{ '?column?': 1 }]);

    await expect(service.checkDatabase()).resolves.toEqual({
      status: true,
      message: 'success',
    });
    expect(dataSource.query).toHaveBeenCalledWith('SELECT 1');
  });

  it('answers 503 when PostgreSQL fails', async () => {
    dataSource.query.mockRejectedValue(new Error('ECONNREFUSED'));

    const error = await service.checkDatabase().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      status: false,
      message: healthCheck.databaseDown,
    });
  });

  it('answers 503 when PostgreSQL hangs', async () => {
    vi.useFakeTimers();
    dataSource.query.mockReturnValue(new Promise(() => {}));

    const result = service.checkDatabase().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toBeInstanceOf(ServiceUnavailableException);
  });

  it('pings Redis', async () => {
    redis.ping.mockResolvedValue('PONG');

    await expect(service.checkRedis()).resolves.toEqual({
      status: true,
      message: 'success',
    });
  });

  it('answers 503 when Redis fails', async () => {
    redis.ping.mockRejectedValue(new Error("Stream isn't writeable"));

    const error = await service.checkRedis().catch((e: unknown) => e);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      status: false,
      message: healthCheck.redisDown,
    });
  });
});
