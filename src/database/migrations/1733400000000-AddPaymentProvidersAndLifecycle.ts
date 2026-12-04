import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive migration for the payment-provider and booking-lifecycle work.
 *
 * The project previously created its schema through TypeORM synchronize in
 * development and has no baseline migration. Every statement is therefore
 * idempotent (IF NOT EXISTS / catalog guards) so it can be applied to an
 * existing database as well as a fresh one.
 */
export class AddPaymentProvidersAndLifecycle1733400000000
  implements MigrationInterface
{
  name = 'AddPaymentProvidersAndLifecycle1733400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "provider" varchar(50)`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "provider_reference" varchar(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "payment_url" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "failure_reason" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "collected_by_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "collected_at" timestamptz`,
    );

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_payments_provider_reference" ON "payments" ("provider_reference")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_payments_booking_status" ON "payments" ("booking_id", "status")`,
    );

    // collected_by_id references users. Guarded so re-running is safe.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_payments_collected_by'
        ) THEN
          ALTER TABLE "payments"
            ADD CONSTRAINT "FK_payments_collected_by"
            FOREIGN KEY ("collected_by_id") REFERENCES "users"("id")
            ON DELETE SET NULL;
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "completed_at" timestamptz`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_bookings_status_expires_at" ON "bookings" ("status", "expires_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_bookings_customer_created_at" ON "bookings" ("customer_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_bookings_customer_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_bookings_status_expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP COLUMN IF EXISTS "completed_at"`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_payments_collected_by'
        ) THEN
          ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_collected_by";
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_payments_booking_status"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_payments_provider_reference"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "collected_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "collected_by_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "failure_reason"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "payment_url"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "provider_reference"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN IF EXISTS "provider"`,
    );
  }
}
