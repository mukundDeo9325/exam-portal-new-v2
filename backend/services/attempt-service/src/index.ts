import { createApp } from './app';
import { loadConfig } from './config';
import { createKnexInstance, waitForDatabaseAndMigrate } from './db/knex';
import { logger } from './logger';
import { KnexPracticalRepository } from './practical/practicalRepository';
import { S3VideoStorage } from './practical/videoStorage';
import { KnexAttemptRepository } from './repositories/attemptRepository';
import { AutoSubmitJob } from './services/autoSubmitJob';
import { InternalHttpClient } from './services/internalClient';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createKnexInstance(config);
  await waitForDatabaseAndMigrate(db);

  const attemptRepo = new KnexAttemptRepository(db);
  const autoSubmitJob = new AutoSubmitJob(attemptRepo, 15_000);
  autoSubmitJob.start();

  const s3Bucket = (process.env.S3_BUCKET || '').trim();
  const videoStorage = s3Bucket ? new S3VideoStorage(s3Bucket, process.env.AWS_REGION || 'ap-south-1') : null;

  const app = createApp({
    config,
    attemptRepo,
    practical: { repo: new KnexPracticalRepository(db), storage: videoStorage },
    internalClient: new InternalHttpClient(config),
    checkReadiness: async () => {
      await db.raw('SELECT 1');
      return true;
    }
  });

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'attempt-service listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    autoSubmitJob.stop();
    server.close(async () => {
      await db.destroy();
      logger.info('attempt-service shut down cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'attempt-service failed to start');
  process.exit(1);
});
