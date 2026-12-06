import type { INestApplication } from '@nestjs/common';
import {
  AuthenticationModule,
  PasswordHasher,
  TokenService,
} from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AuthModule } from '../../src/auth/Auth.module.js';
import { NotificationsModule } from '../../src/notifications/Notifications.module.js';
import { PermissionsModule } from '../../src/permissions/Permissions.module.js';
import { RolesModule } from '../../src/roles/Roles.module.js';
import { UsersModule } from '../../src/users/Users.module.js';
import { MerchantApplicationsModule } from '../../src/merchant-applications/MerchantApplications.module.js';
import { configureApp } from '../../src/config/configureApp.js';
import { testDatabaseUrl } from './testDatabase.js';
import { TestGlobalsModule } from './TestGlobals.module.js';
import {
  FakeNotificationsModule,
  RecordingUserNotifications,
} from './FakeNotifications.module.js';
import { ApplicationJobsModule } from '../../src/merchant-applications/ApplicationJobs.module.js';
import {
  FakeApplicationJobsModule,
  RecordingApplicationJobs,
} from './FakeApplicationJobs.module.js';

export const TEST_PASSWORD = 'test-only-password';
export const testHasher = new PasswordHasher({ logN: 10 });

// The real modules against the test database; only the JWT key and hash cost differ
export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [
      TestGlobalsModule,
      TypeOrmModule.forRoot({
        type: 'postgres',
        url: testDatabaseUrl(),
        uuidExtension: 'pgcrypto',
        autoLoadEntities: true,
      }),
      AuthenticationModule.forRoot({
        accessToken: {
          key: 'e2e-secret-that-is-at-least-32-bytes-long',
          ttl: '1h',
        },
        refreshToken: false,
      }),
      AuthorizationModule.forRoot(),
      PermissionsModule,
      RolesModule,
      UsersModule,
      AuthModule,
      MerchantApplicationsModule,
    ],
  })
    .overrideModule(NotificationsModule)
    .useModule(FakeNotificationsModule)
    .overrideModule(ApplicationJobsModule)
    .useModule(FakeApplicationJobsModule)
    .overrideProvider(PasswordHasher)
    .useValue(testHasher)
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>({
    logger: false,
  });
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  const passwordHash = await testHasher.hash(TEST_PASSWORD);

  // inserts a user straight into the database and returns a token for them
  const signIn = async (email: string, role: string) => {
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "users" ("first_name", "last_name", "email", "password", "role_id")
       SELECT 'Test', $3::varchar, $1, $2, r."id" FROM "roles" r WHERE r."name" = $3::varchar
       RETURNING "id"`,
      [email, passwordHash, role],
    );
    const { accessToken } = await app.get(TokenService).issue(id);
    return { id, token: accessToken };
  };

  const notifications = app.get(RecordingUserNotifications);
  const jobs = app.get(RecordingApplicationJobs);
  return { app, dataSource, signIn, notifications, jobs };
}
