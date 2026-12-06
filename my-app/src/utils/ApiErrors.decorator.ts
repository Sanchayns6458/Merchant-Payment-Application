import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ErrorResponseDto } from './dto/ErrorResponse.dto.js';

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;

// What each status means, and a body the API really sends for it
const ERRORS: Record<ErrorStatus, { description: string; message: string }> = {
  400: {
    description: 'The request failed validation or broke a rule',
    message:
      'name: Use 2 to 32 uppercase letters or underscores, like COMPLIANCE',
  },
  401: {
    description: 'Missing, invalid or expired token',
    message: 'Unauthorized',
  },
  403: {
    description: 'Signed in, but the role lacks the permission',
    message: 'Forbidden',
  },
  404: { description: 'No record with this id', message: 'Not found' },
  409: {
    description: 'Conflicts with an existing record',
    message: 'Already exists',
  },
  429: {
    description: 'Too many requests; retry after the seconds in Retry-After',
    message: 'Too many sign-in attempts. Try again in a minute.',
  },
  503: {
    description: 'A service the request needs is down; nothing was changed',
    message: 'Service unavailable',
  },
};

/**
 * Documents the { status: false, message } bodies a route can answer with.
 * Pass a status, or [status, message] when the route sends a specific message.
 */
export const ApiErrors = (...errors: (ErrorStatus | [ErrorStatus, string])[]) =>
  applyDecorators(
    ...errors.map((error) => {
      const [status, message] = Array.isArray(error)
        ? error
        : [error, ERRORS[error].message];
      return ApiResponse({
        status,
        description: ERRORS[status].description,
        type: ErrorResponseDto,
        example: { status: false, message },
      });
    }),
  );
