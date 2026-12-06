import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { Env } from './env.validation.js';

export const databaseConfig = (
  config: ConfigService<Env, true>,
): TypeOrmModuleOptions => ({
  type: 'postgres',
  url: config.get('DATABASE_URL', { infer: true }),
  uuidExtension: 'pgcrypto',
  autoLoadEntities: true,
  // Schema changes go through reviewed migrations, never synchronize
  synchronize: false,
  migrations: [join(import.meta.dirname, '..', 'migrations', '*.js')],
  migrationsRun: false,
  logging:
    config.get('APP_ENV', { infer: true }) === 'development'
      ? ['error', 'warn', 'migration']
      : ['error'],
});
