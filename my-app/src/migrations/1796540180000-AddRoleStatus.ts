import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRoleStatus1796540180000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "role_status" AS ENUM ('ACTIVE', 'INACTIVE')`,
    );
    // existing roles stay usable: the default fills every current row
    await queryRunner.query(
      `ALTER TABLE "roles" ADD "status" "role_status" NOT NULL DEFAULT 'ACTIVE'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TYPE "role_status"`);
  }
}
