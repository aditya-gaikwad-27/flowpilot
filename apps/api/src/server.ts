import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { startBackgroundWorker, type WorkerHandle } from './jobs/workerRunner';
import { logger } from './utils/logger';

async function bootstrap() {
  await connectDatabase(env.MONGODB_URI);

  let workerHandle: WorkerHandle | null = null;
  if (env.ENABLE_WORKER && env.NODE_ENV !== 'test') {
    workerHandle = startBackgroundWorker();
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info('FlowPilot API listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      workerEmbedded: env.ENABLE_WORKER,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down gracefully', { signal });
    workerHandle?.stop();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
