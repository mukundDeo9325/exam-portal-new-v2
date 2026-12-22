import path from 'path';
import knex, { Knex } from 'knex';
import { AppConfig } from '../config';
import { logger } from '../logger';

export function createKnexInstance(config: AppConfig): Knex {
  return knex({
    client: 'mysql2',
    connection: {
      host: config.dbHost,
      port: config.dbPort,
      database: config.dbName,
      user: config.dbUser,
      password: config.dbPassword,
      ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
      timezone: 'Z'
    },
    pool: {
      min: 1,
      max: 10
    },
    migrations: {
      directory: path.join(__dirname, '..', 'migrations'),
      tableName: 'knex_migrations',
      loadExtensions: [path.extname(__filename)]
    }
  });
}

export async function waitForDatabaseAndMigrate(
  db: Knex,
  maxAttempts = 30,
  delayMs = 2000
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await db.raw('SELECT 1');
      logger.info({ attempt }, 'Database connection established');
      const [batchNo, log] = await db.migrate.latest();
      logger.info({ batchNo, migrations: log }, 'Database migrations up to date');
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ attempt, error: message }, 'Database not ready yet, retrying');
      if (attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
