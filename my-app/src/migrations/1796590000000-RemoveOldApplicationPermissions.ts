import type { MigrationInterface, QueryRunner } from 'typeorm';

const OLD_HANDLES = [
  'applications.create',
  'applications.read',
  'applications.update',
  'applications.submit',
  'applications.assign',
  'applications.decide',
  'audit_logs.read',
];

// Replaced by applications.request, .review, .view and friends, which the seeder adds.
// Their role_permissions rows go with them (ON DELETE CASCADE).
export class RemoveOldApplicationPermissions1796590000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "handle" = ANY($1)`,
      [OLD_HANDLES],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "permissions" ("handle", "name") VALUES
        ('applications.create', 'Create application'),
        ('applications.read', 'View applications'),
        ('applications.update', 'Edit application'),
        ('applications.submit', 'Submit for review'),
        ('applications.assign', 'Assign reviewer'),
        ('applications.decide', 'Record risk decision'),
        ('audit_logs.read', 'View audit trail')
    `);
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r."id", p."id"
      FROM (VALUES
        ('ADMIN', 'applications.create'),
        ('ADMIN', 'applications.read'),
        ('ADMIN', 'applications.update'),
        ('ADMIN', 'applications.submit'),
        ('ADMIN', 'applications.assign'),
        ('ADMIN', 'audit_logs.read'),
        ('REVIEWER', 'applications.read'),
        ('REVIEWER', 'applications.decide'),
        ('SALES', 'applications.create'),
        ('SALES', 'applications.read'),
        ('SALES', 'applications.update'),
        ('SALES', 'applications.submit')
      ) AS grants (role_name, handle)
      JOIN "roles" r ON r."name" = grants.role_name
      JOIN "permissions" p ON p."handle" = grants.handle
    `);
  }
}
