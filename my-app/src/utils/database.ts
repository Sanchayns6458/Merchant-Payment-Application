import { QueryFailedError } from 'typeorm';

// Postgres 23505: a unique constraint or unique index rejected the row
export const isUniqueViolation = (error: unknown) =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string } | undefined)?.code === '23505';

// Postgres 23503: a foreign key still points at the row being deleted
export const isForeignKeyViolation = (error: unknown) =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string } | undefined)?.code === '23503';
