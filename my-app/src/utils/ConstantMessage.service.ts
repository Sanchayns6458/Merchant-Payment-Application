import { Injectable } from '@nestjs/common';

// Every user-facing text in the app lives here, grouped by feature.
// Runtime code injects the service (this.constantMessage.messages.healthCheck.success);
// decorators read the static copy (ConstantMessageService.messages...) because they run before DI exists.
@Injectable()
export class ConstantMessageService {
  static readonly messages = {
    swagger: {
      title: 'Merchant Payment Application Management System API',
      description: 'Merchant payments and operations platform',
      docsTag: 'Docs',
      docsSummary: 'This OpenAPI document',
      docsResponse: 'The OpenAPI document',
    },
    common: {
      success: 'success',
      statusDescription: 'true when the request succeeded, false otherwise',
      messageDescription: 'Human-readable result of the request',
      internalServerError: 'Internal server error',
      internalServerErrorResponse: 'Unexpected server error',
    },
    healthCheck: {
      tag: 'Health Check',
      success: 'success',
      appSummary: 'Check that the service is up',
      appOkResponse: 'The service is up',
      databaseSummary: 'Check the PostgreSQL connection',
      databaseOkResponse: 'PostgreSQL answered the ping',
      databaseDown: 'Database connection failed',
      databaseDownResponse:
        'PostgreSQL is unreachable or did not answer in time',
      redisSummary: 'Check the Redis connection',
      redisOkResponse: 'Redis answered the ping',
      redisDown: 'Redis connection failed',
      redisDownResponse: 'Redis is unreachable or did not answer in time',
    },
  } as const;

  readonly messages = ConstantMessageService.messages;
}
