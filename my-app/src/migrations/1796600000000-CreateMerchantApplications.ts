import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMerchantApplications1796600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "business_type" AS ENUM ('SOLE_PROPRIETOR', 'PARTNERSHIP', 'PRIVATE_COMPANY', 'PUBLIC_COMPANY', 'NON_PROFIT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "application_status" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'INFO_REQUESTED', 'APPROVED', 'REJECTED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "risk_status" AS ENUM ('NOT_STARTED', 'PENDING', 'LOW', 'MEDIUM', 'HIGH', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "risk_check_status" AS ENUM ('PENDING', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "decision_type" AS ENUM ('APPROVED', 'REJECTED', 'INFO_REQUESTED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "actor_type" AS ENUM ('USER', 'SYSTEM')`,
    );

    // amounts are minor units (cents), so no float rounding on money
    await queryRunner.query(`
      CREATE TABLE "merchant_applications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "business_name" character varying(200) NOT NULL,
        "legal_business_name" character varying(200) NOT NULL,
        "business_type" "business_type" NOT NULL,
        "owner_name" character varying(200) NOT NULL,
        "owner_email" character varying(100) NOT NULL,
        "owner_phone" character varying(32) NOT NULL,
        "currency" character(3) NOT NULL,
        "monthly_volume_minor" bigint NOT NULL,
        "average_ticket_minor" bigint NOT NULL,
        "status" "application_status" NOT NULL DEFAULT 'DRAFT',
        "risk_status" "risk_status" NOT NULL DEFAULT 'NOT_STARTED',
        "submission_number" integer NOT NULL DEFAULT 0,
        "created_by_id" uuid NOT NULL,
        "assigned_reviewer_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_merchant_applications" PRIMARY KEY ("id"),
        CONSTRAINT "FK_merchant_applications_creator" FOREIGN KEY ("created_by_id")
          REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "FK_merchant_applications_reviewer" FOREIGN KEY ("assigned_reviewer_id")
          REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "CHK_merchant_applications_monthly_volume" CHECK ("monthly_volume_minor" >= 0),
        CONSTRAINT "CHK_merchant_applications_average_ticket" CHECK ("average_ticket_minor" > 0),
        CONSTRAINT "CHK_merchant_applications_currency" CHECK ("currency" ~ '^[A-Z]{3}$')
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_merchant_applications_creator" ON "merchant_applications" ("created_by_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_merchant_applications_status" ON "merchant_applications" ("status", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_merchant_applications_reviewer" ON "merchant_applications" ("assigned_reviewer_id", "status")`,
    );

    await queryRunner.query(`
      CREATE TABLE "risk_checks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "application_id" uuid NOT NULL,
        "submission_number" integer NOT NULL,
        "status" "risk_check_status" NOT NULL DEFAULT 'PENDING',
        "provider" character varying(50) NOT NULL,
        "provider_reference" character varying(100),
        "score" smallint,
        "risk_level" "risk_status",
        "reasons" jsonb NOT NULL DEFAULT '[]',
        "attempts" smallint NOT NULL DEFAULT 0,
        "last_error" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "completed_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_risk_checks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_risk_checks_application" FOREIGN KEY ("application_id")
          REFERENCES "merchant_applications" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        -- one check per submission: a retried or duplicated job can't add a second
        CONSTRAINT "UQ_risk_checks_submission" UNIQUE ("application_id", "submission_number")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "application_decisions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "application_id" uuid NOT NULL,
        "reviewer_id" uuid NOT NULL,
        "decision" "decision_type" NOT NULL,
        "note" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_application_decisions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_application_decisions_application" FOREIGN KEY ("application_id")
          REFERENCES "merchant_applications" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_application_decisions_reviewer" FOREIGN KEY ("reviewer_id")
          REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_application_decisions_application" ON "application_decisions" ("application_id", "created_at")`,
    );

    // auditable_type + auditable_id point at a row in any table, so there is no FK;
    // the trail also outlives the record it describes
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "actor_id" uuid,
        "actor_type" "actor_type" NOT NULL,
        "action" character varying(64) NOT NULL,
        "auditable_type" character varying(32) NOT NULL,
        "auditable_id" uuid NOT NULL,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_actor" FOREIGN KEY ("actor_id")
          REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        -- keep in sync with AUDITABLE_TYPES in src/audit-logs/auditableTypes.ts
        CONSTRAINT "CHK_audit_logs_auditable_type" CHECK ("auditable_type" IN ('merchant_application'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_auditable" ON "audit_logs" ("auditable_type", "auditable_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_actor" ON "audit_logs" ("actor_id", "created_at")`,
    );

    // the app connects as the table owner in development, so grants alone wouldn't stop an edit
    await queryRunner.query(`
      CREATE FUNCTION "audit_logs_append_only"() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'audit_logs is append-only';
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`
      CREATE TRIGGER "TRG_audit_logs_append_only"
        BEFORE UPDATE OR DELETE ON "audit_logs"
        FOR EACH ROW EXECUTE FUNCTION "audit_logs_append_only"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP FUNCTION "audit_logs_append_only"()`);
    await queryRunner.query(`DROP TABLE "application_decisions"`);
    await queryRunner.query(`DROP TABLE "risk_checks"`);
    await queryRunner.query(`DROP TABLE "merchant_applications"`);
    await queryRunner.query(`DROP TYPE "actor_type"`);
    await queryRunner.query(`DROP TYPE "decision_type"`);
    await queryRunner.query(`DROP TYPE "risk_check_status"`);
    await queryRunner.query(`DROP TYPE "risk_status"`);
    await queryRunner.query(`DROP TYPE "application_status"`);
    await queryRunner.query(`DROP TYPE "business_type"`);
  }
}
