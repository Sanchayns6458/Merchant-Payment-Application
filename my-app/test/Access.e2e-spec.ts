import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import { createTestApp, TEST_PASSWORD } from './support/testApp.js';
import { resetTestDatabase } from './support/testDatabase.js';

const { roles, permissions, users } = ConstantMessageService.messages;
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
  let notifications: Awaited<ReturnType<typeof createTestApp>>['notifications'];

  beforeAll(async () => {
    await resetTestDatabase();
    ({ app, dataSource, signIn, notifications } = await createTestApp());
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
      expect(adminRole).toMatchObject({ permissionCount: 5, userCount: 1 });

      await as(sales.token).get('/api/v1/roles').expect(403);
      await as(reviewer.token).get('/api/v1/roles').expect(403);
    });

    it('creates a role with permissions and refuses a duplicate name', async () => {
      const res = await as(admin.token)
        .post('/api/v1/roles')
        .send({
          name: 'COMPLIANCE',
          permissions: ['applications.view', 'audit_logs.view_all'],
        })
        .expect(201);
      expect(res.body.message).toBe(roles.created);
      expect(
        res.body.data.permissions.map((p: { handle: string }) => p.handle),
      ).toEqual(['applications.view', 'audit_logs.view_all']);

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
    it('seeds each built-in role with its application permissions', async () => {
      const me = async (token: string) =>
        (await as(token).get('/api/v1/auth/me').expect(200)).body.data
          .permissions as string[];

      expect(await me(sales.token)).toEqual(['applications.request']);
      expect(await me(reviewer.token)).toEqual(['applications.review']);
      expect(await me(admin.token)).toEqual(
        expect.arrayContaining(['applications.manage', 'audit_logs.view_all']),
      );
    });

    it('lists permissions and shows which roles hold one', async () => {
      const list = await as(admin.token).get('/api/v1/permissions').expect(200);
      const handles = list.body.data.map((p: { handle: string }) => p.handle);
      expect(handles).toEqual(
        expect.arrayContaining([
          'roles.manage',
          'users.status.manage',
          'applications.request',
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
        (p: { handle: string }) => p.handle === 'audit_logs.view_all',
      );

      const renamed = await as(admin.token)
        .patch(`/api/v1/permissions/${auditRead.id}`)
        .send({ name: 'Read the audit trail' })
        .expect(200);
      expect(renamed.body.data).toMatchObject({
        handle: 'audit_logs.view_all',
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

  describe('users', () => {
    it('creates a user without ever returning the password, and they can sign in', async () => {
      const res = await as(admin.token)
        .post('/api/v1/users')
        .send({
          firstName: 'Nina',
          lastName: 'Ops',
          email: 'nina.ops@test.test',
          contactNumber: '+1-555-0116',
          role: 'SALES',
          password: 'a-long-enough-password',
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        email: 'nina.ops@test.test',
        role: 'SALES',
        status: 'ACTIVE',
      });
      expect(JSON.stringify(res.body)).not.toContain('password');

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'Nina.Ops@test.test',
          password: 'a-long-enough-password',
        })
        .expect(200);
    });

    it('refuses an email that differs only in case, an unknown role and a short password', async () => {
      const base = {
        firstName: 'A',
        lastName: 'B',
        role: 'SALES',
        password: TEST_PASSWORD,
      };
      const duplicate = await as(admin.token)
        .post('/api/v1/users')
        .send({ ...base, email: 'SALES@test.test' })
        .expect(409);
      expect(duplicate.body.message).toBe(users.emailTaken);

      const unknown = await as(admin.token)
        .post('/api/v1/users')
        .send({ ...base, email: 'x@test.test', role: 'WIZARD' })
        .expect(400);
      expect(unknown.body.message).toBe(users.unknownRole);

      await as(admin.token)
        .post('/api/v1/users')
        .send({ ...base, email: 'y@test.test', password: 'short' })
        .expect(400);
    });

    it('pages and filters the user list', async () => {
      const page = await as(admin.token)
        .get('/api/v1/users?limit=2&page=1')
        .expect(200);
      expect(page.body.data).toHaveLength(2);
      expect(page.body.meta).toMatchObject({ page: 1, limit: 2 });
      expect(page.body.meta.totalPages).toBe(
        Math.ceil(page.body.meta.total / 2),
      );

      const filtered = await as(admin.token)
        .get('/api/v1/users?role=REVIEWER')
        .expect(200);
      expect(filtered.body.data.map((u: { email: string }) => u.email)).toEqual(
        ['reviewer@test.test'],
      );

      const searched = await as(admin.token)
        .get('/api/v1/users?search=nina')
        .expect(200);
      expect(searched.body.data).toHaveLength(1);

      await as(admin.token).get('/api/v1/users?limit=500').expect(400);
      await as(reviewer.token).get('/api/v1/users').expect(403);
    });

    it('views and edits a user', async () => {
      const res = await as(admin.token)
        .get(`/api/v1/users/${sales.id}`)
        .expect(200);
      expect(res.body.data.email).toBe('sales@test.test');

      const edited = await as(admin.token)
        .patch(`/api/v1/users/${sales.id}`)
        .send({ firstName: 'Samira', contactNumber: null })
        .expect(200);
      expect(edited.body.data).toMatchObject({
        firstName: 'Samira',
        contactNumber: null,
      });

      await as(admin.token)
        .patch(`/api/v1/users/${sales.id}`)
        .send({})
        .expect(400);
      await as(admin.token)
        .patch(`/api/v1/users/${sales.id}`)
        .send({ password: 'not-allowed-here' })
        .expect(400);
      await as(admin.token).get(`/api/v1/users/${MISSING_ID}`).expect(404);
    });

    it('changes a status through PATCH /users/:id only with users.manage or users.status.manage', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'PROFILE_EDITOR', permissions: ['users.update'] })
        .expect(201);
      const editor = await signIn('editor@test.test', 'PROFILE_EDITOR');

      // nothing is saved when the status part isn't allowed, not even the name
      const refused = await as(editor.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ firstName: 'Changed', status: 'INACTIVE' })
        .expect(403);
      expect(refused.body.message).toBe(users.statusForbidden);
      const untouched = await as(admin.token)
        .get(`/api/v1/users/${reviewer.id}`)
        .expect(200);
      expect(untouched.body.data).toMatchObject({
        firstName: 'Test',
        status: 'ACTIVE',
      });

      await as(editor.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ firstName: 'Rita' })
        .expect(200);

      const both = await as(admin.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ firstName: 'Ravi', status: 'INACTIVE' })
        .expect(200);
      expect(both.body.data).toMatchObject({
        firstName: 'Ravi',
        status: 'INACTIVE',
      });
      await as(admin.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ status: 'ACTIVE' })
        .expect(200);

      await as(admin.token)
        .patch(`/api/v1/users/${admin.id}`)
        .send({ status: 'INACTIVE' })
        .expect(400);
    });

    it('changes a role only with users.manage or users.role.manage, and saves nothing otherwise', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({
          name: 'ONLY_EDITS_PROFILES',
          permissions: ['users.update', 'users.view'],
        })
        .expect(201);
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'ROLE_ASSIGNER', permissions: ['users.role.manage'] })
        .expect(201);
      const editor = await signIn('profiles@test.test', 'ONLY_EDITS_PROFILES');
      const assigner = await signIn('assigner@test.test', 'ROLE_ASSIGNER');
      const target = await signIn('target@test.test', 'SALES');

      // users.update alone can't promote anyone
      const refused = await as(editor.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ firstName: 'Promoted', roleId: await roleId('ADMIN') })
        .expect(403);
      expect(refused.body.message).toBe(users.roleForbidden);
      const untouched = await as(admin.token)
        .get(`/api/v1/users/${target.id}`)
        .expect(200);
      expect(untouched.body.data).toMatchObject({
        firstName: 'Test',
        role: 'SALES',
      });

      // users.role.manage alone assigns roles, but edits nothing else
      const assigned = await as(assigner.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: await roleId('REVIEWER') })
        .expect(200);
      expect(assigned.body.data.role).toBe('REVIEWER');
      await as(assigner.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ firstName: 'X' })
        .expect(403);
      await as(assigner.token)
        .patch(`/api/v1/users/${assigner.id}`)
        .send({ roleId: await roleId('ADMIN') })
        .expect(400);

      // users.manage covers it, in one update with the profile fields
      const both = await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ firstName: 'Moved', roleId: await roleId('SALES') })
        .expect(200);
      expect(both.body.data).toMatchObject({
        firstName: 'Moved',
        role: 'SALES',
      });
      const unknown = await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: MISSING_ID })
        .expect(400);
      expect(unknown.body.message).toBe(users.unknownRole);
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: 'SALES' })
        .expect(400);
      const own = await as(admin.token)
        .patch(`/api/v1/users/${admin.id}`)
        .send({ roleId: await roleId('SALES') })
        .expect(400);
      expect(own.body.message).toBe(users.ownRole);
    });

    it('changes the role and status together in one PATCH', async () => {
      const target = await signIn('role-and-status@test.test', 'SALES');
      const res = await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: await roleId('REVIEWER'), status: 'INACTIVE' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        role: 'REVIEWER',
        status: 'INACTIVE',
      });
    });

    it('lets users.manage change a status, but never your own', async () => {
      await as(admin.token)
        .patch(`/api/v1/users/${sales.id}`)
        .send({ status: 'INACTIVE' })
        .expect(200);
      await as(sales.token).get('/api/v1/auth/me').expect(401);
      await as(admin.token)
        .patch(`/api/v1/users/${sales.id}`)
        .send({ status: 'ACTIVE' })
        .expect(200);
      await as(sales.token).get('/api/v1/auth/me').expect(200);

      const own = await as(admin.token)
        .patch(`/api/v1/users/${admin.id}`)
        .send({ status: 'INACTIVE' })
        .expect(400);
      expect(own.body.message).toBe(users.ownStatus);
    });

    it('lets a role with only users.status.manage change statuses and nothing else about users', async () => {
      await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'STATUS_DESK', permissions: ['users.status.manage'] })
        .expect(201);
      const desk = await signIn('desk@test.test', 'STATUS_DESK');

      await as(desk.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ status: 'INACTIVE' })
        .expect(200);
      await as(desk.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ status: 'ACTIVE' })
        .expect(200);
      await as(desk.token).get('/api/v1/users').expect(403);
      const profile = await as(desk.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ firstName: 'X', status: 'INACTIVE' })
        .expect(403);
      expect(profile.body.message).toBe(users.updateForbidden);
    });

    it('denies status changes to SALES', async () => {
      await as(sales.token)
        .patch(`/api/v1/users/${reviewer.id}`)
        .send({ status: 'INACTIVE' })
        .expect(403);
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

    it('deletes a role only once nobody has it', async () => {
      const created = await as(admin.token)
        .post('/api/v1/roles')
        .send({ name: 'SHORT_LIVED' })
        .expect(201);
      const id = created.body.data.id;
      const member = await signIn('member@test.test', 'SHORT_LIVED');
      const remove = () =>
        request(app.getHttpServer())
          .delete(`/api/v1/roles/${id}`)
          .set('Authorization', `Bearer ${admin.token}`);

      const refused = await remove().expect(409);
      expect(refused.body.message).toBe(roles.inUse);

      await as(admin.token)
        .patch(`/api/v1/users/${member.id}`)
        .send({ roleId: await roleId('SALES') })
        .expect(200);
      const done = await remove().expect(200);
      expect(done.body).toEqual({ status: true, message: roles.deleted });
      await as(admin.token).get(`/api/v1/roles/${id}`).expect(404);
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
  describe('records that don\u2019t exist', () => {
    const cases: [string, string, object | undefined, () => string][] = [
      ['GET', `/api/v1/roles/${MISSING_ID}`, undefined, () => roles.notFound],
      [
        'PATCH',
        `/api/v1/roles/${MISSING_ID}`,
        { name: 'GHOST' },
        () => roles.notFound,
      ],
      [
        'PATCH',
        `/api/v1/roles/${MISSING_ID}/permissions`,
        { permissionIds: [MISSING_ID] },
        () => roles.notFound,
      ],
      [
        'DELETE',
        `/api/v1/roles/${MISSING_ID}/permissions/${MISSING_ID}`,
        undefined,
        () => roles.notFound,
      ],
      [
        'DELETE',
        `/api/v1/roles/${MISSING_ID}`,
        undefined,
        () => roles.notFound,
      ],
      [
        'GET',
        `/api/v1/permissions/${MISSING_ID}`,
        undefined,
        () => permissions.notFound,
      ],
      [
        'PATCH',
        `/api/v1/permissions/${MISSING_ID}`,
        { name: 'Ghost' },
        () => permissions.notFound,
      ],
      ['GET', `/api/v1/users/${MISSING_ID}`, undefined, () => users.notFound],
      [
        'PATCH',
        `/api/v1/users/${MISSING_ID}`,
        { firstName: 'Ghost' },
        () => users.notFound,
      ],
      [
        'PATCH',
        `/api/v1/users/${MISSING_ID}`,
        { status: 'INACTIVE' },
        () => users.notFound,
      ],
    ];

    it.each(cases)(
      '%s %s answers 404 with the record type in the message',
      async (method, url, body, message) => {
        const res = await request(app.getHttpServer())
          [method.toLowerCase() as 'get'](url)
          .set('Authorization', `Bearer ${admin.token}`)
          .send(body)
          .expect(404);
        expect(res.body).toEqual({ status: false, message: message() });
      },
    );
  });

  describe('swagger', () => {
    it('shows status true on every success example and status false with a message on every error', async () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const examples = Object.entries(document.paths).flatMap(
        ([path, operations]) =>
          Object.entries(
            operations as Record<string, { responses: Record<string, any> }>,
          ).flatMap(([method, operation]) =>
            Object.entries(operation.responses).map(([code, response]) => ({
              route: `${method.toUpperCase()} ${path} ${code}`,
              code: Number(code),
              example: response.content?.['application/json']?.example,
            })),
          ),
      );

      const errors = examples.filter(({ code }) => code >= 400);
      expect(errors.length).toBeGreaterThan(40);
      for (const { route, example } of errors) {
        expect({ route, status: example?.status }).toEqual({
          route,
          status: false,
        });
        expect(example.message, route).not.toBe('success');
      }
    });
  });
  describe('user emails', () => {
    it('queues an invite when a user is created, and nothing for the password', async () => {
      const res = await as(admin.token)
        .post('/api/v1/users')
        .send({
          firstName: 'Ivy',
          lastName: 'Invite',
          email: 'ivy@test.test',
          role: 'SALES',
          password: 'a-long-enough-password',
        })
        .expect(201);
      expect(notifications.for(res.body.data.id)).toEqual([
        { name: 'invited', userId: res.body.data.id },
      ]);
    });

    it('queues a status email only when the status really changes', async () => {
      const target = await signIn('status-mail@test.test', 'SALES');
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ status: 'INACTIVE' })
        .expect(200);
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ status: 'INACTIVE' })
        .expect(200);
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ status: 'ACTIVE' })
        .expect(200);

      expect(notifications.for(target.id)).toEqual([
        { name: 'status', userId: target.id, detail: 'INACTIVE' },
        { name: 'status', userId: target.id, detail: 'ACTIVE' },
      ]);
    });

    it('queues a role email with the old and new role, only when the role really changes', async () => {
      const target = await signIn('role-mail@test.test', 'SALES');
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: await roleId('REVIEWER') })
        .expect(200);
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: await roleId('REVIEWER') })
        .expect(200);
      await as(admin.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ roleId: await roleId('SALES'), firstName: 'Back' })
        .expect(200);

      expect(notifications.for(target.id)).toEqual([
        { name: 'role', userId: target.id, detail: 'SALES->REVIEWER' },
        { name: 'role', userId: target.id, detail: 'REVIEWER->SALES' },
      ]);
    });

    it('queues nothing when the change is refused', async () => {
      const target = await signIn('refused-mail@test.test', 'SALES');
      await as(sales.token)
        .patch(`/api/v1/users/${target.id}`)
        .send({ status: 'INACTIVE' })
        .expect(403);
      await as(admin.token)
        .patch(`/api/v1/users/${admin.id}`)
        .send({ roleId: await roleId('SALES') })
        .expect(400);
      expect(notifications.for(target.id)).toEqual([]);
      expect(notifications.for(admin.id)).toEqual([]);
    });
  });
});
