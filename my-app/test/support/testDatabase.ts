/// <reference types="vite/client" />
import { DataSource, type MigrationInterface } from 'typeorm';
import { seedPermissions } from '../../src/seeds/permissions.seed.js';

const migrationModules = import.meta.glob<
  Record<string, new () => MigrationInterface>
>('../../src/migrations/*.ts', { eager: true });
const migrations = Object.values(migrationModules).flatMap(
  (module: Record<string, new () => MigrationInterface>) =>
    Object.values(module),
);

// A separate database next to the dev one, so tests never touch local data
export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `${url.pathname}_test`;
  return url.toString();
}

async function ensureDatabaseExists(url: string) {
  const admin = new URL(url);
  const name = admin.pathname.slice(1);
  admin.pathname = '/postgres';
  const dataSource = await new DataSource({
    type: 'postgres',
    url: admin.toString(),
  }).initialize();
  try {
    const [row] = await dataSource.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`,
      [name],
    );
    if (!row) await dataSource.query(`CREATE DATABASE "${name}"`);
  } finally {
    await dataSource.destroy();
  }
}

// Empty schema, every migration, then the reference seed: the state a fresh deploy has
export async function resetTestDatabase() {
  const url = testDatabaseUrl();
  await ensureDatabaseExists(url);
  const dataSource = await new DataSource({
    type: 'postgres',
    url,
    migrations,
  }).initialize();
  try {
    await dataSource.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public`);
    await dataSource.runMigrations();
    await dataSource.transaction((manager) => seedPermissions(manager));
  } finally {
    await dataSource.destroy();
  }
}
