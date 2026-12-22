import { createApp } from './app';
import { loadConfig } from './config';
import { createKnexInstance, waitForDatabaseAndMigrate } from './db/knex';
import { logger } from './logger';
import { KnexResultRepository } from './repositories/resultRepository';
import { AwsService } from './services/awsService';
import { ResultInternalHttpClient } from './services/internalClient';
import { ScoringJob } from './services/scoringJob';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createKnexInstance(config);
  await waitForDatabaseAndMigrate(db);

  const resultRepo = new KnexResultRepository(db);
  const internalClient = new ResultInternalHttpClient(config);
  const awsNotifier = new AwsService(config);

  const scoringJob = new ScoringJob(resultRepo, internalClient, 10_000);
  scoringJob.start();

  const app = createApp({
    config,
    resultRepo,
    internalClient,
    awsNotifier,
    checkReadiness: async () => {
      await db.raw('SELECT 1');
      return true;
    }
  });

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'result-service listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    scoringJob.stop();
    server.close(async () => {
      await db.destroy();
      logger.info('result-service shut down cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'result-service failed to start');
  process.exit(1);
});
