import { PasswordHasher } from '@nestjs/authentication';
import dataSource from '../config/dataSource.js';
import { type SeedCounts, seedPermissions } from './permissions.seed.js';
import { seedUsers } from './users.seed.js';

const isProduction = process.env.APP_ENV === 'production';
const report = (label: string, { created, updated, unchanged }: SeedCounts) =>
  console.log(
    `${label}: ${created} created, ${updated} updated, ${unchanged} unchanged`,
  );
const password = process.env.SEED_USER_PASSWORD;

if (!isProduction && !password) {
  console.error('Set SEED_USER_PASSWORD in .env before seeding');
  process.exit(1);
}

await dataSource.initialize();
try {
  await dataSource.transaction(async (manager) => {
    const seeded = await seedPermissions(manager);
    report('Permissions', seeded.permissions);
    report('Role grants', seeded.grants);

    // demo users are fictional and never belong in production
    if (isProduction) {
      console.log('Skipped demo users: APP_ENV is production');
      return;
    }
    // one hash for all five users: they share the password, and scrypt is slow on purpose
    const passwordHash = await new PasswordHasher().hash(password!);
    report('Users', await seedUsers(manager, passwordHash));
  });
} finally {
  await dataSource.destroy();
}
