import {
  type INestApplication,
  StandardSchemaValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { HttpErrorFilter } from '../utils/HttpError.filter.js';
import { RequestLoggingInterceptor } from '../utils/RequestLogging.interceptor.js';

// Shared by main.ts and the e2e tests, so both serve the same paths
export function configureApp(app: INestApplication) {
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
  app.useGlobalFilters(new HttpErrorFilter());
  // the Docker healthcheck calls /healthchecks directly, so it stays outside the prefix
  app.setGlobalPrefix('api', {
    exclude: ['healthchecks', 'healthchecks/database', 'healthchecks/redis'],
  });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
}
