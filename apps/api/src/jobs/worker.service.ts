import { PLANS } from '@flowpilot/shared';
import { env } from '../config/env';
import { AuditReportModel } from '../models/AuditReport.model';
import { AuditRunModel, type AuditRunDocument } from '../models/AuditRun.model';
import { UserModel } from '../models/User.model';
import { WebsiteModel } from '../models/Website.model';
import {
  runWebsiteAudit,
  type AuditEngineOptions,
  type AuditEngineOutput,
} from '../services/audit/auditEngine.service';
import { aiSuggestionService } from '../services/ai/aiSuggestion.service';
import { billingService } from '../services/billing/billing.service';
import { logger } from '../utils/logger';
import { computeBackoffMs } from './scheduler.service';

export type PostReportHook = (input: {
  run: AuditRunDocument;
  report: AuditEngineOutput;
  aiEnabled: boolean;
}) => Promise<void>;

let postReportHook: PostReportHook | null = null;

export function registerPostReportHook(hook: PostReportHook | null): void {
  postReportHook = hook;
}

export function isNonTransientAuditError(message: string): boolean {
  return message.includes('blocked by robots.txt');
}

/**
 * Atomically claims the highest-priority due job from the MongoDB queue.
 */
export async function claimNextAuditJob(
  now = new Date()
): Promise<AuditRunDocument | null> {
  const lockExpiresAt = new Date(now.getTime() + env.JOB_LOCK_TTL_MS);
  return AuditRunModel.findOneAndUpdate(
    {
      status: 'queued',
      runAfter: { $lte: now },
    },
    {
      $set: {
        status: 'running',
        lockedAt: now,
        lockExpiresAt,
        startedAt: now,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { priority: -1, runAfter: 1, createdAt: 1 },
      new: true,
    }
  );
}

export interface ProcessJobOptions {
  auditOptions?: AuditEngineOptions;
  backoffBaseMs?: number;
  auditExecutor?: (
    url: string,
    opts?: AuditEngineOptions
  ) => Promise<AuditEngineOutput>;
}

/**
 * Processes a claimed job, saves the audit report, optionally runs AI suggestions,
 * and handles retries with exponential backoff on transient errors.
 */
export async function processClaimedJob(
  job: AuditRunDocument,
  options: ProcessJobOptions = {}
): Promise<'succeeded' | 'requeued' | 'failed'> {
  const startedMs = job.startedAt?.getTime() ?? Date.now();
  const executor = options.auditExecutor ?? runWebsiteAudit;
  const backoffBaseMs = options.backoffBaseMs ?? 15_000;

  try {
    const [site, owner] = await Promise.all([
      WebsiteModel.findById(job.websiteId),
      UserModel.findById(job.userId),
    ]);

    if (!site || !owner || owner.isDisabled) {
      const now = new Date();
      await AuditRunModel.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'failed',
            finishedAt: now,
            durationMs: now.getTime() - startedMs,
            lockedAt: null,
            lockExpiresAt: null,
            error: 'Website removed or owner account disabled',
          },
        }
      );
      return 'failed';
    }

    if (job.trigger === 'scheduled' && site.status !== 'active') {
      const now = new Date();
      await AuditRunModel.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'failed',
            finishedAt: now,
            durationMs: now.getTime() - startedMs,
            lockedAt: null,
            lockExpiresAt: null,
            error: `Skipped scheduled audit because website is ${site.status}`,
          },
        }
      );
      return 'failed';
    }

    await WebsiteModel.updateOne(
      { _id: site._id },
      { $set: { lastRunStatus: 'running' } }
    );

    const report = await executor(site.normalizedUrl, options.auditOptions);

    // Idempotent save keyed by unique runId
    await AuditReportModel.findOneAndUpdate(
      { runId: job._id },
      {
        $setOnInsert: {
          runId: job._id,
          websiteId: site._id,
          userId: job.userId,
          targetUrl: report.targetUrl,
          finalUrl: report.finalUrl,
          fetchedAt: report.fetchedAt,
          overallScore: report.overallScore,
          categoryScores: report.categoryScores,
          pagesCrawled: report.pagesCrawled,
          checks: report.checks,
          issues: report.issues,
        },
      },
      { upsert: true, new: true }
    );

    const { subscription } = await billingService.getMySubscription(
      owner._id.toString()
    );
    const aiEnabled = PLANS[subscription.planId].aiEnabled;

    const hook =
      postReportHook ??
      (async (args) => {
        await aiSuggestionService.generateAndSaveForRun(args);
      });

    try {
      await hook({ run: job, report, aiEnabled });
    } catch (aiErr) {
      // AI generation errors should never fail an already-saved audit report
      logger.warn('Post-report AI hook failed', {
        runId: job._id.toString(),
        error: aiErr instanceof Error ? aiErr.message : String(aiErr),
      });
    }

    const finishedAt = new Date();
    const durationMs = Math.max(1, finishedAt.getTime() - startedMs);

    await AuditRunModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'succeeded',
          finishedAt,
          durationMs,
          overallScore: report.overallScore,
          lockedAt: null,
          lockExpiresAt: null,
          error: null,
        },
      }
    );

    await WebsiteModel.updateOne(
      { _id: site._id },
      {
        $set: {
          lastRunAt: finishedAt,
          lastRunStatus: 'succeeded',
          lastScore: report.overallScore,
        },
      }
    );

    return 'succeeded';
  } catch (err) {
    const now = new Date();
    const message = err instanceof Error ? err.message : String(err);
    const canRetry =
      !isNonTransientAuditError(message) && job.attempts < job.maxAttempts;

    if (canRetry) {
      const backoff = computeBackoffMs(job.attempts, backoffBaseMs);
      await AuditRunModel.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'queued',
            runAfter: new Date(now.getTime() + backoff),
            lockedAt: null,
            lockExpiresAt: null,
            error: `Attempt ${job.attempts} failed: ${message}`,
          },
        }
      );
      return 'requeued';
    }

    await AuditRunModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'failed',
          finishedAt: now,
          durationMs: Math.max(1, now.getTime() - startedMs),
          lockedAt: null,
          lockExpiresAt: null,
          error: message,
        },
      }
    );

    await WebsiteModel.updateOne(
      { _id: job.websiteId },
      {
        $set: {
          lastRunAt: now,
          lastRunStatus: 'failed',
        },
      }
    );

    return 'failed';
  }
}

export async function processNextAvailableJob(
  now = new Date(),
  options: ProcessJobOptions = {}
): Promise<'idle' | 'succeeded' | 'requeued' | 'failed'> {
  const claimed = await claimNextAuditJob(now);
  if (!claimed) {
    return 'idle';
  }
  return processClaimedJob(claimed, options);
}
