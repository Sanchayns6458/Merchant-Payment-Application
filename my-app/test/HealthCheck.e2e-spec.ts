import { Test, TestingModule } from '@nestjs/testing';
import { Global, INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { HealthCheckModule } from './../src/health-check/HealthCheck.module.js';
import { REDIS_HEALTH_CLIENT } from './../src/health-check/HealthCheck.service.js';
import { ConstantMessageService } from './../src/utils/ConstantMessage.service.js';
import { configureApp } from './../src/config/configureApp.js';
import { setupSwagger } from './../src/config/swagger.config.js';

const { healthCheck } = ConstantMessageService.messages;

const dataSource = { query: vi.fn() };
const redis = { ping: vi.fn(), disconnect: vi.fn() };

// Stands in for AppModule's global providers, with fake PostgreSQL and Redis clients
@Global()
@Module({
  providers: [
    ConstantMessageService,
    { provide: DataSource, useValue: dataSource },
  ],
  exports: [ConstantMessageService, DataSource],
})
class TestGlobalsModule {}

describe('HealthCheckController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        TestGlobalsModule,
        HealthCheckModule,
      ],
    })
      .overrideProvider(REDIS_HEALTH_CLIENT)
      .useValue(redis)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/healthchecks (GET)', () => {
    return request(app.getHttpServer())
      .get('/healthchecks')
      .expect(200)
      .expect({ status: true, message: 'success' });
  });

  it('/healthchecks/database (GET) when PostgreSQL is up', () => {
    dataSource.query.mockResolvedValue([]);
    return request(app.getHttpServer())
      .get('/healthchecks/database')
      .expect(200)
      .expect({ status: true, message: 'success' });
  });

  it('/healthchecks/database (GET) when PostgreSQL is down', () => {
    dataSource.query.mockRejectedValue(new Error('ECONNREFUSED'));
    return request(app.getHttpServer())
      .get('/healthchecks/database')
      .expect(503)
      .expect({ status: false, message: healthCheck.databaseDown });
  });

  it('/healthchecks/redis (GET) when Redis is up', () => {
    redis.ping.mockResolvedValue('PONG');
    return request(app.getHttpServer())
      .get('/healthchecks/redis')
      .expect(200)
      .expect({ status: true, message: 'success' });
  });

  it('/healthchecks/redis (GET) when Redis is down', () => {
    redis.ping.mockRejectedValue(new Error("Stream isn't writeable"));
    return request(app.getHttpServer())
      .get('/healthchecks/redis')
      .expect(503)
      .expect({ status: false, message: healthCheck.redisDown });
  });

  it('keeps the health checks outside the /api/v1 prefix', async () => {
    dataSource.query.mockResolvedValue([]);
    await request(app.getHttpServer())
      .get('/healthchecks/database')
      .expect(200);
    await request(app.getHttpServer()).get('/api/v1/healthchecks').expect(404);
  });

  it('answers unknown API routes with the same error body', () => {
    return request(app.getHttpServer())
      .get('/api/v1/nope')
      .expect(404)
      .expect({ status: false, message: 'Cannot GET /api/v1/nope' });
  });

  it('/docs-json (GET) documents the success and error responses', async () => {
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    const { paths, components } = res.body;

    expect(
      Object.keys(paths['/healthchecks/database'].get.responses).sort(),
    ).toEqual(['200', '500', '503']);
    expect(
      Object.keys(paths['/healthchecks/redis'].get.responses).sort(),
    ).toEqual(['200', '500', '503']);
    expect(paths['/healthchecks/database'].get.tags).toEqual([healthCheck.tag]);
    expect(
      paths['/healthchecks/redis'].get.responses['503'].content[
        'application/json'
      ].example,
    ).toEqual({ status: false, message: healthCheck.redisDown });
    expect(components.schemas.ApiResponseDto.required).toEqual([
      'status',
      'message',
    ]);
  });
});
