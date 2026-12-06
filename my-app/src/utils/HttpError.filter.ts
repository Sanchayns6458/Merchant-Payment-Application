import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConstantMessageService } from './ConstantMessage.service.js';
import type { ApiResponseDto } from './dto/ApiResponse.dto.js';

// Turns every error into the app's { status: false, message } body
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : [
              (body as { message?: string | string[] }).message ??
                exception.message,
            ]
              .flat()
              .join('; ');
      res
        .status(exception.getStatus())
        .json({ status: false, message } satisfies ApiResponseDto);
      return;
    }

    // Unexpected errors are logged but never leaked to the client. Only the message
    // and stack: a failed query carries its parameters, which can be personal data.
    if (exception instanceof Error) {
      this.logger.error(
        `${exception.name}: ${exception.message}`,
        exception.stack,
      );
    } else {
      this.logger.error(String(exception));
    }
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      status: false,
      message: ConstantMessageService.messages.common.internalServerError,
    } satisfies ApiResponseDto);
  }
}
