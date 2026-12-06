import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/testApp.js';
import { resetTestDatabase } from './support/testDatabase.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('Roles, permissions and users (e2e, real database)', () => {
  let app: INestApplication<App>;
  let admin: { id: string; token: string };
  let sales: { id: string; token: string };

  const as = (token: string) => ({
    get: (url: string) =>
      request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${token}`),
    post: (url: string) =>
      request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${token}`),
    patch: (url: string) =>
      request(app.getHttpServer())
        .patch(url)
        .set('Authorization', `Bearer ${token}`),
  });
  let signIn: Awaited<ReturnType<typeof createTestApp>>['signIn'];

  beforeAll(async () => {
    await resetTestDatabase();
    ({ app, signIn } = await createTestApp());
    admin = await signIn('admin@test.test', 'ADMIN');
    sales = await signIn('sales@test.test', 'SALES');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissions', () => {
    it('lists permissions and shows which roles hold one', async () => {
      const list = await as(admin.token).get('/api/v1/permissions').expect(200);
      const handles = list.body.data.map((p: { handle: string }) => p.handle);
      expect(handles).toEqual(
        expect.arrayContaining([
          'roles.manage',
          'users.status.manage',
          'applications.read',
        ]),
      );

      const manage = list.body.data.find(
        (p: { handle: string }) => p.handle === 'roles.manage',
      );
      const detail = await as(admin.token)
        .get(`/api/v1/permissions/${manage.id}`)
        .expect(200);
      expect(detail.body.data.roles).toEqual(['ADMIN']);

      await as(sales.token).get('/api/v1/permissions').expect(403);
    });

    it('has no route to create a permission: they come from the seeder', async () => {
      await as(admin.token)
        .post('/api/v1/permissions')
        .send({ handle: 'reports.export', name: 'Export reports' })
        .expect(404);
    });

    it('renames a permission but never changes its handle', async () => {
      const list = await as(admin.token).get('/api/v1/permissions').expect(200);
      const auditRead = list.body.data.find(
        (p: { handle: string }) => p.handle === 'audit_logs.read',
      );

      const renamed = await as(admin.token)
        .patch(`/api/v1/permissions/${auditRead.id}`)
        .send({ name: 'Read the audit trail' })
        .expect(200);
      expect(renamed.body.data).toMatchObject({
        handle: 'audit_logs.read',
        name: 'Read the audit trail',
      });

      await as(admin.token)
        .patch(`/api/v1/permissions/${auditRead.id}`)
        .send({ handle: 'audit_logs.other', name: 'x' })
        .expect(400);
      await as(sales.token)
        .patch(`/api/v1/permissions/${auditRead.id}`)
        .send({ name: 'Hacked' })
        .expect(403);
      await as(admin.token)
        .patch(`/api/v1/permissions/${MISSING_ID}`)
        .send({ name: 'x' })
        .expect(404);
    });
  });
});
