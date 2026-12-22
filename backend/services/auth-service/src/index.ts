import { createApp } from './app';
import { loadConfig } from './config';
import { createKnexInstance, waitForDatabaseAndMigrate } from './db/knex';
import { logger } from './logger';
import { KnexUserRepository } from './repositories/userRepository';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createKnexInstance(config);
  await waitForDatabaseAndMigrate(db);

  const userRepo = new KnexUserRepository(db);
  const { app, authService } = createApp({
    config,
    userRepo,
    checkReadiness: async () => {
      await db.raw('SELECT 1');
      return true;
    }
  });

  await authService.bootstrapAdmin();

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'auth-service listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      await db.destroy();
      logger.info('auth-service shut down cleanly');
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'auth-service failed to start');
  process.exit(1);
});
