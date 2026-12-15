import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { startBackgroundWorker } from './jobs/workerRunner';
import { logger } from './utils/logger';

async function main() {
  await connectDatabase(env.MONGODB_URI);
  const handle = startBackgroundWorker();

  const shutdown = async (signal: string) => {
    logger.info('Standalone worker shutting down', { signal });
    handle.stop();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Standalone worker failed to start', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
