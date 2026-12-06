import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { tap } from 'rxjs';
import type { AuthUser } from '../users/Users.repository.js';

// One line per handled request. Bodies, headers and tokens are never logged.
// Requests stopped by a guard (401/403/429) never reach interceptors, so they don't show up here.
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthUser | null }>();
    const startedAt = performance.now();
    const line = (status: number) =>
      `${req.method} ${req.path} ${status} ${Math.round(performance.now() - startedAt)}ms`;
    const meta = () => ({ userId: req.user?.id ?? null });

    return next.handle().pipe(
      tap({
        next: () =>
          this.logger.log(
            line(http.getResponse<Response>().statusCode),
            meta(),
          ),
        error: (error: unknown) => {
          const status =
            error instanceof HttpException ? error.getStatus() : 500;
          this.logger.warn(line(status), meta());
        },
      }),
    );
  }
}
