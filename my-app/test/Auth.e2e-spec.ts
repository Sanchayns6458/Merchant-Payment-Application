import type { INestApplication } from '@nestjs/common';
import { AuthenticationModule, PasswordHasher } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AuthModule } from '../src/auth/Auth.module.js';
import { Permission } from '../src/permissions/entities/Permission.entity.js';
import { Role } from '../src/roles/entities/Role.entity.js';
import { RolePermission } from '../src/roles/entities/RolePermission.entity.js';
import type { PermissionHandle } from '../src/permissions/permissionHandles.js';
import type { RoleName } from '../src/roles/roleNames.js';
import { User, UserStatus } from '../src/users/entities/User.entity.js';
import {
  UsersRepository,
  type AuthUser,
} from '../src/users/Users.repository.js';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import { TestGlobalsModule } from './support/TestGlobals.module.js';
import { FakeNotificationsModule } from './support/FakeNotifications.module.js';
import { NotificationsModule } from '../src/notifications/Notifications.module.js';
import { configureApp } from '../src/config/configureApp.js';

const { auth } = ConstantMessageService.messages;
const PASSWORD = 'test-only-password';
const GRANTS: Record<RoleName, PermissionHandle[]> = {
  ADMIN: ['applications.manage', 'audit_logs.view_all', 'users.manage'],
  REVIEWER: ['applications.review'],
  SALES: ['applications.request'],
};

// Stands in for Postgres; the real queries are covered by running the migrations and seeder
class InMemoryUsers {
  rows = new Map<
    string,
    { user: Omit<AuthUser, 'permissions'>; passwordHash: string }
  >();

  add(id: string, email: string, role: RoleName, passwordHash: string) {
    this.rows.set(id, {
      user: {
        id,
        email,
        role,
        firstName: 'Test',
        lastName: role,
        contactNumber: null,
        status: UserStatus.Active,
      },
      passwordHash,
    });
  }
  private toAuthUser(id: string): AuthUser {
    const { user } = this.rows.get(id)!;
    return { ...user, permissions: new Set(GRANTS[user.role as RoleName]) };
  }
  async findCredentials(email: string) {
    const row = [...this.rows.values()].find(
      (r) => r.user.email.toLowerCase() === email.toLowerCase(),
    );
    return row
      ? { user: this.toAuthUser(row.user.id), passwordHash: row.passwordHash }
      : null;
  }
  async findActiveById(id: string) {
    const row = this.rows.get(id);
    return row?.user.status === UserStatus.Active ? this.toAuthUser(id) : null;
  }
  async findById(id: string) {
    return this.rows.has(id) ? this.toAuthUser(id) : null;
  }
  async page() {
    const items = [...this.rows.keys()].map((id) => this.toAuthUser(id));
    return { items, total: items.length };
  }
  async updatePassword() {}
}

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const SALES_ID = '22222222-2222-4222-8222-222222222222';

describe('Auth (e2e)', () => {
  const hasher = new PasswordHasher({ logN: 10 });
  let passwordHash: string;
  let users: InMemoryUsers;
  let app: INestApplication<App>;

  beforeAll(async () => {
    passwordHash = await hasher.hash(PASSWORD);
  });

  beforeEach(async () => {
    users = new InMemoryUsers();
    users.add(ADMIN_ID, 'admin@merchant-demo.test', 'ADMIN', passwordHash);
    users.add(SALES_ID, 'sam.sales@merchant-demo.test', 'SALES', passwordHash);

    const moduleRef = await Test.createTestingModule({
      imports: [
        AuthenticationModule.forRoot({
          accessToken: {
            key: 'e2e-secret-that-is-at-least-32-bytes-long',
            ttl: '1h',
          },
          refreshToken: false,
        }),
        AuthorizationModule.forRoot(),
        TestGlobalsModule,
        AuthModule,
      ],
    })
      .overrideModule(NotificationsModule)
      .useModule(FakeNotificationsModule)
      .overrideProvider(UsersRepository)
      .useValue(users)
      .overrideProvider(getRepositoryToken(User))
      .useValue({})
      .overrideProvider(getRepositoryToken(Role))
      .useValue({})
      .overrideProvider(getRepositoryToken(Permission))
      .useValue({})
      .overrideProvider(getRepositoryToken(RolePermission))
      .useValue({})
      .overrideProvider(PasswordHasher)
      .useValue(hasher)
      .compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const login = (email: string, password = PASSWORD) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password });

  const tokenFor = async (email: string) => {
    const res = await login(email).expect(200);
    return res.body.data.accessToken as string;
  };

  it('signs in with the right password and returns a bearer token', async () => {
    const res = await login('admin@merchant-demo.test').expect(200);

    expect(res.body).toMatchObject({
      status: true,
      message: auth.loginSuccess,
      data: { tokenType: 'Bearer', expiresIn: 3600 },
    });
    expect(res.body.data.accessToken).toEqual(expect.any(String));
  });

  it('treats the email as case-insensitive', async () => {
    await login('Admin@Merchant-Demo.test').expect(200);
  });

  it('answers a wrong password and an unknown email with the same 401 body', async () => {
    const wrongPassword = await login(
      'admin@merchant-demo.test',
      'nope',
    ).expect(401);
    const unknownEmail = await login('ghost@merchant-demo.test', 'nope').expect(
      401,
    );

    expect(wrongPassword.body).toEqual({
      status: false,
      message: auth.invalidCredentials,
    });
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('refuses an inactive user with the same 401 body', async () => {
    users.rows.get(SALES_ID)!.user.status = UserStatus.Inactive;

    const res = await login('sam.sales@merchant-demo.test').expect(401);
    expect(res.body).toEqual({
      status: false,
      message: auth.invalidCredentials,
    });
  });

  it('rejects a login body that fails validation with a 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email' })
      .expect(400);

    expect(res.body.status).toBe(false);
    expect(res.body.message).toContain('email');
  });

  it('rejects a request with no token, and one with a forged token', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(
        'Authorization',
        'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged',
      )
      .expect(401);
  });

  it('returns the signed-in user with role and permissions, without the password', async () => {
    const token = await tokenFor('sam.sales@merchant-demo.test');

    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.data).toMatchObject({ id: SALES_ID, role: 'SALES' });
    expect(res.body.data.permissions).toEqual([...GRANTS.SALES].sort());
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('serves the API under /api/v1', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'sam.sales@merchant-demo.test', password: PASSWORD })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`)
      .expect(200);
  });

  it('no longer serves the old unprefixed paths', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'sam.sales@merchant-demo.test', password: PASSWORD })
      .expect(404);
  });

  it('cuts off a token as soon as its user is set to inactive', async () => {
    const token = await tokenFor('sam.sales@merchant-demo.test');
    users.rows.get(SALES_ID)!.user.status = UserStatus.Inactive;

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('forbids a SALES user from listing users', async () => {
    const token = await tokenFor('sam.sales@merchant-demo.test');

    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.status).toBe(false);
  });

  it('lets an ADMIN list users, without passwords', async () => {
    const token = await tokenFor('admin@merchant-demo.test');

    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.some((u: object) => 'password' in u)).toBe(false);
  });

  it('applies a role change on the next request, without signing in again', async () => {
    const token = await tokenFor('sam.sales@merchant-demo.test');
    const listUsers = () =>
      request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${token}`);

    await listUsers().expect(403);
    users.rows.get(SALES_ID)!.user.role = 'ADMIN';
    await listUsers().expect(200);
  });

  it('blocks the sixth sign-in attempt in a minute', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await login('admin@merchant-demo.test', 'nope').expect(401);
    }

    const res = await login('admin@merchant-demo.test').expect(429);
    expect(res.headers['retry-after']).toBeDefined();
    expect(res.body).toEqual({ status: false, message: auth.tooManyAttempts });
  });
});
