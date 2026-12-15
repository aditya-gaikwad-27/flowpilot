import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { recoverStaleJobs, runSchedulerTick } from './scheduler.service';
import { processNextAvailableJob } from './worker.service';

export interface WorkerHandle {
  stop: () => void;
}

export function startBackgroundWorker(): WorkerHandle {
  let isPolling = false;
  let cronTask: ScheduledTask | null = null;
  let pollTimer: NodeJS.Timeout | null = null;

  // Recover stale locks immediately on startup
  void recoverStaleJobs(new Date()).catch((err) => {
    logger.error('Startup stale-job recovery failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // Scheduler tick every minute via node-cron
  cronTask = cron.schedule('* * * * *', () => {
    void runSchedulerTick(new Date()).catch((err) => {
      logger.error('Scheduler tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  });

  // Also run an initial scheduler tick shortly after boot
  setTimeout(() => {
    void runSchedulerTick(new Date()).catch((err) => {
      logger.error('Initial scheduler tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 2000);

  // Worker polling loop
  pollTimer = setInterval(() => {
    if (isPolling) return;
    isPolling = true;
    void (async () => {
      try {
        let outcome = await processNextAvailableJob(new Date());
        // Drain up to 5 queued jobs per cycle
        let drained = 1;
        while (outcome !== 'idle' && drained < 5) {
          outcome = await processNextAvailableJob(new Date());
          drained += 1;
        }
      } catch (err) {
        logger.error('Worker poll error', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        isPolling = false;
      }
    })();
  }, env.WORKER_POLL_INTERVAL_MS);

  logger.info('Background scheduler and worker started', {
    pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
  });

  return {
    stop: () => {
      if (cronTask) {
        cronTask.stop();
        cronTask = null;
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      logger.info('Background scheduler and worker stopped');
    },
  };
}
