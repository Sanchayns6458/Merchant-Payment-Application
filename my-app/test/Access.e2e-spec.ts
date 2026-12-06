import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import { createTestApp } from './support/testApp.js';
import { resetTestDatabase } from './support/testDatabase.js';

const { roles, permissions } = ConstantMessageService.messages;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('Roles, permissions and users (e2e, real database)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let admin: { id: string; token: string };
  let sales: { id: string; token: string };
  let reviewer: { id: string; token: string };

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
  const roleId = async (name: string) => {
    const [row] = await dataSource.query(
      `SELECT "id" FROM "roles" WHERE "name" = $1`,
      [name],
    );
    return row.id as string;
  };
  const permissionsOf = async (name: string) => {
    const res = await as(admin.token)
      .get(`/api/v1/roles/${await roleId(name)}`)
      .expect(200);
    return (res.body.data.permissions as { handle: string }[]).map(
      (p) => p.handle,
    );
  };

  const permissionId = async (handle: string) => {
    const [row] = await dataSource.query(
      `SELECT "id" FROM "permissions" WHERE "handle" = $1`,
      [handle],
    );
    return row.id as string;
  };

  let signIn: Awaited<ReturnType<typeof createTestApp>>['signIn'];

  beforeAll(async () => {
    await resetTestDatabase();
    ({ app, dataSource, signIn } = await createTestApp());
    admin = await signIn('admin@test.test', 'ADMIN');
    sales = await signIn('sales@test.test', 'SALES');
    reviewer = await signIn('reviewer@test.test', 'REVIEWER');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('roles', () => {
    it('lists roles with permission and user counts for ADMIN, and forbids SALES', async () => {
      const res = await as(admin.token).get('/api/v1/roles').expect(200);
      const adminRole = res.body.data.find(
        (r: { name: string }) => r.name === 'ADMIN',
      );
      expect(adminRole).toMatchObject({ permissionCount: 9, userCount: 1 });

      await as(sales.token).get('/api/v1/roles').expect(403);
      await as(reviewer.token).get('/api/v1/roles').expect(403);
    });

    it('creates a role with permissions and refuses a duplicate name', async () => {
      const res = await as(admin.token)
        .post('/api/v1/roles')
        .send({
          name: 'COMPLIANCE',
          permissions: ['applications.read', 'audit_logs.read'],
        })
        .expect(201);
      expect(res.body.message).toBe(roles.created);
      expect(
        res.body.data.permissions.map((p: { handle: string }) => p.handle),
      ).toEqual(['applications.read', 'audit_logs.read']);

      const duplicate = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'COMPLIANCE' })
        .expect(409);
      expect(duplicate.body).toEqual({
        status: false,
        message: roles.nameTaken,
      });
    });

    it('refuses an unknown permission and names it', async () => {
      const res = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'TYPO', permissions: ['applications.raed'] })
        .expect(400);
      expect(res.body.message).toContain('applications.raed');
    });

    it('rejects a badly formed role name', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'lower case' })
        .expect(400);
    });

    it('renames a custom role but never a built-in one', async () => {
      const created = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'TEMP_ROLE' })
        .expect(201);
      await as(admin.token)
        .patch(`/api/v1/roles/${created.body.data.id}`)
        .send({ name: 'RENAMED_ROLE' })
        .expect(200);

      const res = await as(admin.token)
        .patch(`/api/v1/roles/${await roleId('SALES')}`)
        .send({ name: 'SELLERS' })
        .expect(400);
      expect(res.body.message).toBe(roles.builtInRename);
    });

    it('answers 404 for a missing role and 400 for a malformed id', async () => {
      await as(admin.token).get(`/api/v1/roles/${MISSING_ID}`).expect(404);
      await as(admin.token).get('/api/v1/roles/not-a-uuid').expect(400);
    });

    it('assigns and removes a permission, and members feel it on their next request', async () => {
      const salesRoleId = await roleId('SALES');
      const viewAll = await permissionId('roles.view_all');
      const before = await permissionsOf('SALES');

      await as(sales.token).get('/api/v1/roles').expect(403);
      const assigned = await as(admin.token)
        .patch(`/api/v1/roles/${salesRoleId}/permissions`)
        .send({ permissionIds: [viewAll] })
        .expect(200);
      expect(
        assigned.body.data.permissions.map((p: { handle: string }) => p.handle),
      ).toEqual([...before, 'roles.view_all'].sort());
      await as(sales.token).get('/api/v1/roles').expect(200);

      // ids the role already has are skipped, the rest are assigned
      const viewOne = await permissionId('roles.view');
      const mixed = await as(admin.token)
        .patch(`/api/v1/roles/${salesRoleId}/permissions`)
        .send({ permissionIds: [viewAll, viewOne] })
        .expect(200);
      expect(
        mixed.body.data.permissions.map((p: { handle: string }) => p.handle),
      ).toEqual([...before, 'roles.view', 'roles.view_all'].sort());
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${salesRoleId}/permissions/${viewOne}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      const removed = await request(app.getHttpServer())
        .delete(`/api/v1/roles/${salesRoleId}/permissions/${viewAll}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect(removed.body.message).toBe(roles.permissionRemoved);
      expect(await permissionsOf('SALES')).toEqual(before);
      await as(sales.token).get('/api/v1/roles').expect(403);
    });

    it('assigns nothing when any permission id doesn’t exist', async () => {
      const before = await permissionsOf('SALES');
      const res = await as(admin.token)
        .patch(`/api/v1/roles/${await roleId('SALES')}/permissions`)
        .send({
          permissionIds: [await permissionId('roles.view_all'), MISSING_ID],
        })
        .expect(400);
      expect(res.body.message).toBe(
        `${roles.unknownPermissions}: ${MISSING_ID}`,
      );
      expect(await permissionsOf('SALES')).toEqual(before);

      await as(admin.token)
        .patch(`/api/v1/roles/${await roleId('SALES')}/permissions`)
        .send({ permissionIds: ['roles.view_all'] })
        .expect(400);
      await as(admin.token)
        .patch(`/api/v1/roles/${await roleId('SALES')}/permissions`)
        .send({ permissionIds: [] })
        .expect(400);
    });

    it('removes a permission only when the role has it', async () => {
      const salesRoleId = await roleId('SALES');
      const remove = (permission: string) =>
        request(app.getHttpServer())
          .delete(`/api/v1/roles/${salesRoleId}/permissions/${permission}`)
          .set('Authorization', `Bearer ${admin.token}`);

      const notAssigned = await remove(
        await permissionId('roles.view_all'),
      ).expect(404);
      expect(notAssigned.body.message).toBe(roles.permissionNotAssigned);
      const missing = await remove(MISSING_ID).expect(404);
      expect(missing.body.message).toBe(permissions.notFound);
      await remove('not-a-uuid').expect(400);
    });

    it('never lets anyone change their own role, whatever permissions they have', async () => {
      const adminRoleId = await roleId('ADMIN');
      const own = await as(admin.token)
        .patch(`/api/v1/roles/${adminRoleId}/permissions`)
        .send({ permissionIds: [await permissionId('roles.view_all')] })
        .expect(400);
      expect(own.body.message).toBe(roles.ownRole);
      await request(app.getHttpServer())
        .delete(
          `/api/v1/roles/${adminRoleId}/permissions/${await permissionId('roles.manage')}`,
        )
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(400);
      await as(admin.token)
        .patch(`/api/v1/roles/${adminRoleId}`)
        .send({ name: 'ADMIN' })
        .expect(400);
    });

    it('assigns and removes permissions only with roles.manage', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'ROLE_EDITOR', permissions: ['roles.update'] })
        .expect(201);
      const editor = await signIn('role-editor@test.test', 'ROLE_EDITOR');
      const salesRoleId = await roleId('SALES');
      const viewAll = await permissionId('roles.view_all');

      await as(editor.token)
        .patch(`/api/v1/roles/${salesRoleId}/permissions`)
        .send({ permissionIds: [viewAll] })
        .expect(403);
      await as(admin.token)
        .patch(`/api/v1/roles/${salesRoleId}/permissions`)
        .send({ permissionIds: [viewAll] })
        .expect(200);
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${salesRoleId}/permissions/${viewAll}`)
        .set('Authorization', `Bearer ${editor.token}`)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${salesRoleId}/permissions/${viewAll}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    });
  });

  describe('the manage rule', () => {
    it('lets a role with only roles.view_all list roles and nothing more', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'ROLE_VIEWER', permissions: ['roles.view_all'] })
        .expect(201);
      const { token: accessToken } = await signIn(
        'viewer@test.test',
        'ROLE_VIEWER',
      );

      await as(accessToken).get('/api/v1/roles').expect(200);
      await as(accessToken)
        .get(`/api/v1/roles/${await roleId('SALES')}`)
        .expect(403);
      await as(accessToken)
        .post('/api/v1/roles')
        .send({ name: 'NOPE' })
        .expect(403);
    });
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

  describe('role status and delete', () => {
    it('stops an inactive role granting anything, and restores it when reactivated', async () => {
      const created = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'LISTERS', permissions: ['roles.view_all'] })
        .expect(201);
      const lister = await signIn('lister@test.test', 'LISTERS');
      await as(lister.token).get('/api/v1/roles').expect(200);

      const off = await as(admin.token)
        .patch(`/api/v1/roles/${created.body.data.id}`)
        .send({ status: 'INACTIVE' })
        .expect(200);
      expect(off.body.data.status).toBe('INACTIVE');
      await as(lister.token).get('/api/v1/roles').expect(403);

      await as(admin.token)
        .patch(`/api/v1/roles/${created.body.data.id}`)
        .send({ status: 'ACTIVE' })
        .expect(200);
      await as(lister.token).get('/api/v1/roles').expect(200);
    });

    it('never deactivates or deletes a built-in role', async () => {
      const deactivate = await as(admin.token)
        .patch(`/api/v1/roles/${await roleId('REVIEWER')}`)
        .send({ status: 'INACTIVE' })
        .expect(400);
      expect(deactivate.body.message).toBe(roles.builtInDeactivate);

      const remove = await request(app.getHttpServer())
        .delete(`/api/v1/roles/${await roleId('REVIEWER')}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(400);
      expect(remove.body.message).toBe(roles.builtInDelete);
    });

    it('lets roles.delete delete roles without the rest of roles.manage', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'ROLE_REMOVER', permissions: ['roles.delete'] })
        .expect(201);
      const remover = await signIn('remover@test.test', 'ROLE_REMOVER');
      const target = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'DOOMED' })
        .expect(201);

      await as(remover.token)
        .post('/api/v1/roles')
        .send({ name: 'NOT_ALLOWED' })
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${target.body.data.id}`)
        .set('Authorization', `Bearer ${remover.token}`)
        .expect(200);
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${target.body.data.id}`)
        .set('Authorization', `Bearer ${sales.token}`)
        .expect(403);
    });

    it('keeps an active role with roles.manage: no deactivating or deleting the last one', async () => {
      const keeper = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'KEEPER', permissions: ['roles.manage'] })
        .expect(201);
      await as(admin.token)
        .post('/api/v1/roles')
        .send({
          name: 'KEEPER_EDITOR',
          permissions: ['roles.update', 'roles.delete'],
        })
        .expect(201);
      const adminRoleId = await roleId('ADMIN');
      const rolesManageId = await permissionId('roles.manage');
      const keeperUser = await signIn('keeper@test.test', 'KEEPER');
      const editor = await signIn('keeper-editor@test.test', 'KEEPER_EDITOR');

      // KEEPER can take roles.manage away from ADMIN, because KEEPER still has it
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${adminRoleId}/permissions/${rolesManageId}`)
        .set('Authorization', `Bearer ${keeperUser.token}`)
        .expect(200);

      // now KEEPER is the only active role with roles.manage
      const deactivate = await as(editor.token)
        .patch(`/api/v1/roles/${keeper.body.data.id}`)
        .send({ status: 'INACTIVE' })
        .expect(409);
      expect(deactivate.body.message).toBe(roles.lastManage);
      await request(app.getHttpServer())
        .delete(`/api/v1/roles/${keeper.body.data.id}`)
        .set('Authorization', `Bearer ${editor.token}`)
        .expect(409);
      // and its own members can't switch it off either
      await as(keeperUser.token)
        .patch(`/api/v1/roles/${keeper.body.data.id}`)
        .send({ status: 'INACTIVE' })
        .expect(400);

      await as(keeperUser.token)
        .patch(`/api/v1/roles/${adminRoleId}/permissions`)
        .send({ permissionIds: [rolesManageId] })
        .expect(200);
    });
  });
});
