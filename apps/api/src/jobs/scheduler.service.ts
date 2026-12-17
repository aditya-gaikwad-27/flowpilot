import { PLANS, type AuditRunDto } from '@flowpilot/shared';
import crypto from 'crypto';
import { env } from '../config/env';
import { AuditRunModel, type AuditRunDocument } from '../models/AuditRun.model';
import { UserModel } from '../models/User.model';
import { WebsiteModel } from '../models/Website.model';
import { billingService } from '../services/billing/billing.service';
import { AppError } from '../utils/apiResponse';
import { logger } from '../utils/logger';

export function toAuditRunDto(doc: AuditRunDocument): AuditRunDto {
  return {
    id: doc._id.toString(),
    websiteId: doc.websiteId.toString(),
    userId: doc.userId.toString(),
    trigger: doc.trigger,
    status: doc.status,
    priority: doc.priority,
    attempts: doc.attempts,
    scheduledFor: doc.scheduledFor.toISOString(),
    startedAt: doc.startedAt ? doc.startedAt.toISOString() : null,
    finishedAt: doc.finishedAt ? doc.finishedAt.toISOString() : null,
    durationMs: doc.durationMs,
    error: doc.error,
    overallScore: doc.overallScore,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function computeBackoffMs(attempts: number, baseDelayMs = 15_000): number {
  return baseDelayMs * Math.pow(2, Math.max(0, attempts - 1));
}

/**
 * Recovers running jobs whose lock has expired (e.g. worker crashed or free-tier instance slept).
 */
export async function recoverStaleJobs(
  now = new Date(),
  backoffBaseMs = 15_000
): Promise<{ requeued: number; failed: number }> {
  const staleJobs = await AuditRunModel.find({
    status: 'running',
    lockExpiresAt: { $lte: now },
  });

  let requeued = 0;
  let failed = 0;

  for (const job of staleJobs) {
    if (job.attempts < job.maxAttempts) {
      const backoff = computeBackoffMs(job.attempts, backoffBaseMs);
      await AuditRunModel.updateOne(
        { _id: job._id, status: 'running' },
        {
          $set: {
            status: 'queued',
            lockedAt: null,
            lockExpiresAt: null,
            runAfter: new Date(now.getTime() + backoff),
            error: 'Recovered from expired worker lock; scheduled for retry',
          },
        }
      );
      requeued += 1;
    } else {
      await AuditRunModel.updateOne(
        { _id: job._id, status: 'running' },
        {
          $set: {
            status: 'failed',
            finishedAt: now,
            lockedAt: null,
            lockExpiresAt: null,
            error: 'Exceeded maximum attempts after worker lock expiration',
          },
        }
      );
      await WebsiteModel.updateOne(
        { _id: job.websiteId },
        { $set: { lastRunAt: now, lastRunStatus: 'failed' } }
      );
      failed += 1;
    }
  }

  if (requeued > 0 || failed > 0) {
    logger.warn('Recovered stale audit jobs', { requeued, failed });
  }

  return { requeued, failed };
}

/**
 * Finds all active websites whose nextRunAt <= now, orders Business priority first,
 * coalesces overdue schedules into ONE catch-up job per website, and advances nextRunAt.
 */
export async function runSchedulerTick(now = new Date()): Promise<{
  enqueued: number;
  recovered: { requeued: number; failed: number };
}> {
  const recovered = await recoverStaleJobs(now);

  const dueWebsites = await WebsiteModel.find({
    status: 'active',
    nextRunAt: { $ne: null, $lte: now },
  });

  if (dueWebsites.length === 0) {
    return { enqueued: 0, recovered };
  }

  const ownerIds = Array.from(new Set(dueWebsites.map((w) => w.userId.toString())));
  const owners = await UserModel.find({ _id: { $in: ownerIds } });
  const ownerMap = new Map(owners.map((u) => [u._id.toString(), u]));

  // Enrich with effective plan priority & sort Business first
  const enriched = await Promise.all(
    dueWebsites.map(async (site) => {
      const ownerId = site.userId.toString();
      const owner = ownerMap.get(ownerId);
      if (!owner || owner.isDisabled) {
        return null;
      }
      const { subscription } = await billingService.getMySubscription(ownerId);
      const plan = PLANS[subscription.planId];
      const effectiveInterval = Math.max(
        site.scheduleIntervalMinutes,
        plan.minScheduleMinutes
      );
      return {
        site,
        priority: plan.queuePriority,
        effectiveInterval,
      };
    })
  );

  const eligible = enriched
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return (
        (a.site.nextRunAt?.getTime() ?? 0) - (b.site.nextRunAt?.getTime() ?? 0)
      );
    });

  let enqueued = 0;

  for (const item of eligible) {
    const { site, priority, effectiveInterval } = item;
    const scheduledFor = site.nextRunAt ?? now;
    const runKey = `sched:${site._id.toString()}:${scheduledFor.toISOString()}`;

    try {
      // Avoid creating duplicate audits if an active job exists or a run completed within the last 60s
      const [inFlight, recentFinished] = await Promise.all([
        AuditRunModel.findOne({
          websiteId: site._id,
          status: { $in: ['queued', 'running'] },
        }),
        AuditRunModel.findOne({
          websiteId: site._id,
          finishedAt: { $gte: new Date(now.getTime() - 60_000) },
        }),
      ]);

      if (!inFlight && !recentFinished) {
        await AuditRunModel.create({
          websiteId: site._id,
          userId: site.userId,
          trigger: 'scheduled',
          status: 'queued',
          priority,
          runKey,
          attempts: 0,
          maxAttempts: env.JOB_MAX_ATTEMPTS,
          scheduledFor,
          runAfter: now,
        });
        enqueued += 1;
      }
    } catch (err) {
      // Duplicate runKey (11000) is expected idempotency protection
      const isDup =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000;
      if (!isDup) {
        logger.error('Failed to enqueue scheduled audit', {
          websiteId: site._id.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
        continue;
      }
    }

    // Coalesce overdue schedules into one catch-up run by advancing nextRunAt from `now`
    const nextRunAt = new Date(now.getTime() + effectiveInterval * 60 * 1000);
    await WebsiteModel.updateOne(
      { _id: site._id },
      {
        $set: {
          nextRunAt,
          ...(site.scheduleIntervalMinutes !== effectiveInterval
            ? { scheduleIntervalMinutes: effectiveInterval }
            : {}),
        },
      }
    );
  }

  return { enqueued, recovered };
}

export async function enqueueManualAudit(
  websiteId: string,
  userId: string,
  role: 'user' | 'admin'
): Promise<{ run: AuditRunDto; alreadyInProgress: boolean }> {
  const site = await WebsiteModel.findById(websiteId);
  if (!site) {
    throw new AppError(404, 'WEBSITE_NOT_FOUND', 'Website not found');
  }
  if (role !== 'admin' && site.userId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this website');
  }
  if (site.status !== 'active') {
    throw new AppError(
      409,
      'WEBSITE_PAUSED',
      'Cannot run an audit on a paused website. Resume it first.'
    );
  }

  const existing = await AuditRunModel.findOne({
    websiteId: site._id,
    status: { $in: ['queued', 'running'] },
  }).sort({ createdAt: -1 });

  if (existing) {
    return {
      run: toAuditRunDto(existing),
      alreadyInProgress: true,
    };
  }

  const ownerId = site.userId.toString();
  const { subscription } = await billingService.getMySubscription(ownerId);
  const plan = PLANS[subscription.planId];
  const effectiveInterval = Math.max(
    site.scheduleIntervalMinutes,
    plan.minScheduleMinutes
  );
  const now = new Date();

  let run: AuditRunDocument;
  try {
    run = await AuditRunModel.create({
      websiteId: site._id,
      userId: site.userId,
      trigger: 'manual',
      status: 'queued',
      priority: plan.queuePriority,
      runKey: `manual:${site._id.toString()}:${crypto.randomUUID()}`,
      attempts: 0,
      maxAttempts: env.JOB_MAX_ATTEMPTS,
      scheduledFor: now,
      runAfter: now,
    });
  } catch (err) {
    const isDup =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000;
    if (isDup) {
      const active = await AuditRunModel.findOne({
        websiteId: site._id,
        status: { $in: ['queued', 'running'] },
      }).sort({ createdAt: -1 });
      if (active) {
        return {
          run: toAuditRunDto(active),
          alreadyInProgress: true,
        };
      }
    }
    throw err;
  }

  const nextRunAt =
    !site.nextRunAt || site.nextRunAt.getTime() <= now.getTime()
      ? new Date(now.getTime() + effectiveInterval * 60 * 1000)
      : site.nextRunAt;

  await WebsiteModel.updateOne(
    { _id: site._id },
    { $set: { lastRunStatus: 'queued', nextRunAt } }
  );

  return {
    run: toAuditRunDto(run),
    alreadyInProgress: false,
  };
}
