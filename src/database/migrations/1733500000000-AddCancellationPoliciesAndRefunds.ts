import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCancellationPoliciesAndRefunds1733500000000 implements MigrationInterface {
  name = 'AddCancellationPoliciesAndRefunds1733500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ---------------------------------------------------------------------
    // Cancellation policies and their rules
    // ---------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cancellation_policies" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" varchar(150) NOT NULL,
        "description" text,
        "is_active" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_cancellation_policies" PRIMARY KEY ("id")
      )
    `);

    // A partial unique index is the database-level guarantee that only one
    // policy can be active, even under concurrent administrator requests.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_cancellation_policies_one_active"
        ON "cancellation_policies" ("is_active")
        WHERE "is_active" = true
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cancellation_policy_rules" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "policy_id" uuid NOT NULL,
        "hours_before_checkin" int NOT NULL,
        "refund_percentage" decimal(5,2) NOT NULL,
        "display_order" int NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_cancellation_policy_rules" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_cancellation_policy_rules_policy_hours"
        ON "cancellation_policy_rules" ("policy_id", "hours_before_checkin")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_cancellation_policy_rules_policy_order"
        ON "cancellation_policy_rules" ("policy_id", "display_order")
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_cancellation_policy_rules_policy'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            ADD CONSTRAINT "FK_cancellation_policy_rules_policy"
            FOREIGN KEY ("policy_id") REFERENCES "cancellation_policies"("id")
            ON DELETE CASCADE;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'CHK_cancellation_policy_rules_hours'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            ADD CONSTRAINT "CHK_cancellation_policy_rules_hours"
            CHECK ("hours_before_checkin" >= 0);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'CHK_cancellation_policy_rules_percentage'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            ADD CONSTRAINT "CHK_cancellation_policy_rules_percentage"
            CHECK ("refund_percentage" >= 0 AND "refund_percentage" <= 100);
        END IF;
      END
      $$;
    `);

    // ---------------------------------------------------------------------
    // Booking snapshot and cancellation audit
    // ---------------------------------------------------------------------
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "cancellation_policy_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "cancellation_policy_snapshot" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "cancellation_reason" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "cancellation_fee" decimal(12,2) NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "refundable_amount" decimal(12,2) NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_bookings_cancellation_policy_id" ON "bookings" ("cancellation_policy_id")`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_bookings_cancellation_policy'
        ) THEN
          ALTER TABLE "bookings"
            ADD CONSTRAINT "FK_bookings_cancellation_policy"
            FOREIGN KEY ("cancellation_policy_id")
            REFERENCES "cancellation_policies"("id")
            ON DELETE SET NULL;
        END IF;
      END
      $$;
    `);

    // ---------------------------------------------------------------------
    // Refunds
    // ---------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "refunds" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "payment_id" uuid NOT NULL,
        "amount" decimal(12,2) NOT NULL,
        "currency" char(3) NOT NULL,
        "status" varchar(30) NOT NULL,
        "reason" varchar(500),
        "provider_refund_id" varchar(255),
        "idempotency_key" varchar(255) NOT NULL,
        "failure_reason" text,
        "requested_at" timestamptz,
        "processed_at" timestamptz,
        "failed_at" timestamptz,
        "processed_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_refunds" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_refunds_idempotency_key"
        ON "refunds" ("idempotency_key")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_refunds_payment_id" ON "refunds" ("payment_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_refunds_payment_status"
        ON "refunds" ("payment_id", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_refunds_status" ON "refunds" ("status")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_refunds_provider_refund_id"
        ON "refunds" ("provider_refund_id")
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_refunds_payment'
        ) THEN
          ALTER TABLE "refunds"
            ADD CONSTRAINT "FK_refunds_payment"
            FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
            ON DELETE RESTRICT;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_refunds_processed_by'
        ) THEN
          ALTER TABLE "refunds"
            ADD CONSTRAINT "FK_refunds_processed_by"
            FOREIGN KEY ("processed_by_id") REFERENCES "users"("id")
            ON DELETE SET NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'CHK_refunds_amount_positive'
        ) THEN
          ALTER TABLE "refunds"
            ADD CONSTRAINT "CHK_refunds_amount_positive" CHECK ("amount" > 0);
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'CHK_refunds_amount_positive'
        ) THEN
          ALTER TABLE "refunds" DROP CONSTRAINT "CHK_refunds_amount_positive";
        END IF;

        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_refunds_processed_by'
        ) THEN
          ALTER TABLE "refunds" DROP CONSTRAINT "FK_refunds_processed_by";
        END IF;

        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_refunds_payment'
        ) THEN
          ALTER TABLE "refunds" DROP CONSTRAINT "FK_refunds_payment";
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_refunds_provider_refund_id"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_refunds_status"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_refunds_payment_status"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_refunds_payment_id"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_refunds_idempotency_key"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "refunds"`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_bookings_cancellation_policy'
        ) THEN
          ALTER TABLE "bookings"
            DROP CONSTRAINT "FK_bookings_cancellation_policy";
        END IF;
      END
      $$;
    `);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_bookings_cancellation_policy_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "refundable_amount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "cancellation_fee"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "cancellation_reason"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "cancellation_policy_snapshot"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "cancellation_policy_id"`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'CHK_cancellation_policy_rules_percentage'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            DROP CONSTRAINT "CHK_cancellation_policy_rules_percentage";
        END IF;

        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'CHK_cancellation_policy_rules_hours'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            DROP CONSTRAINT "CHK_cancellation_policy_rules_hours";
        END IF;

        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_cancellation_policy_rules_policy'
        ) THEN
          ALTER TABLE "cancellation_policy_rules"
            DROP CONSTRAINT "FK_cancellation_policy_rules_policy";
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_cancellation_policy_rules_policy_order"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_cancellation_policy_rules_policy_hours"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "cancellation_policy_rules"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_cancellation_policies_one_active"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "cancellation_policies"`);
  }
}
