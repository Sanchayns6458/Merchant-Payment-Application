import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

// Used by the TypeORM CLI and the seeder; the app gets its connection from database.config.ts
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  uuidExtension: 'pgcrypto',
  entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
  migrations: [join(import.meta.dirname, '..', 'migrations', '*.js')],
});
