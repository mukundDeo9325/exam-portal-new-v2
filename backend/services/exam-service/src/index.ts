import { createApp } from './app';
import { loadConfig } from './config';
import { createKnexInstance, waitForDatabaseAndMigrate } from './db/knex';
import { logger } from './logger';
import { KnexExamRepository } from './repositories/examRepository';
import { KnexQuestionRepository } from './repositories/questionRepository';
import { AttemptServiceClient } from './services/internalClient';
import { S3Service } from './services/s3Service';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createKnexInstance(config);
  await waitForDatabaseAndMigrate(db);

  const app = createApp({
    config,
    questionRepo: new KnexQuestionRepository(db),
    examRepo: new KnexExamRepository(db),
    attemptChecker: new AttemptServiceClient(config),
    s3Uploader: new S3Service(config),
    checkReadiness: async () => {
      await db.raw('SELECT 1');
      return true;
    }
  });

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'exam-service listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      await db.destroy();
      logger.info('exam-service shut down cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'exam-service failed to start');
  process.exit(1);
});
