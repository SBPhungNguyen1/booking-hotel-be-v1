// Migration runner for this ESM project.
//
// The installed typeorm-extension version exposes no migration commands and
// ts-node is not installed, so migrations are executed from the compiled build
// output: `node dist/database/migrate.js run|revert|show`.
import 'dotenv/config';
import { DataSource } from 'typeorm';

const command = (process.argv[2] ?? 'run').toLowerCase();

const dataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/database/migrations/*.js'],
  migrationsTableName: 'typeorm_migrations',
});

async function main(): Promise<void> {
  await dataSource.initialize();

  try {
    if (command === 'show') {
      const pending = await dataSource.showMigrations();
      console.log(
        pending
          ? 'There are pending migrations.'
          : 'No pending migrations. The database is up to date.',
      );

      return;
    }

    if (command === 'revert') {
      await dataSource.undoLastMigration({ transaction: 'each' });
      console.log('Reverted the last migration.');
      return;
    }

    if (command === 'run') {
      const applied = await dataSource.runMigrations({ transaction: 'each' });
      console.log(
        applied.length === 0
          ? 'No migrations to run.'
          : `Applied ${applied.length} migration(s): ${applied
              .map((migration) => migration.name)
              .join(', ')}`,
      );

      return;
    }

    throw new Error(`Unknown migration command: ${command}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error('Migration failed:', error);
  process.exitCode = 1;
});
