import type { MigrationInterface, QueryRunner } from 'typeorm';

// The lists are copied here on purpose: a migration must insert the same rows
// forever, even after src/permissions/permissionHandles.ts changes.
export class CreatePermissions1796540060000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "permissions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying(100) NOT NULL,
        "handle" character varying(100) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_permissions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_permissions_handle" UNIQUE ("handle")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "role_permissions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "role_id" uuid NOT NULL,
        "permission_id" uuid NOT NULL,
        CONSTRAINT "PK_role_permissions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_role_permissions_role_permission" UNIQUE ("role_id", "permission_id"),
        CONSTRAINT "FK_role_permissions_role" FOREIGN KEY ("role_id")
          REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_role_permissions_permission" FOREIGN KEY ("permission_id")
          REFERENCES "permissions" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_role_permissions_permission" ON "role_permissions" ("permission_id")
    `);

    await queryRunner.query(`
      INSERT INTO "permissions" ("handle", "name") VALUES
        ('applications.create', 'Create application'),
        ('applications.read', 'View applications'),
        ('applications.update', 'Edit application'),
        ('applications.submit', 'Submit for review'),
        ('applications.assign', 'Assign reviewer'),
        ('applications.decide', 'Record risk decision'),
        ('audit_logs.read', 'View audit trail'),
        ('users.manage', 'Manage users')
    `);

    // ADMIN gets everything except applications.decide: only the assigned reviewer may decide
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
        ('ADMIN', 'users.manage'),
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

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "role_permissions"`);
    await queryRunner.query(`DROP TABLE "permissions"`);
  }
}
