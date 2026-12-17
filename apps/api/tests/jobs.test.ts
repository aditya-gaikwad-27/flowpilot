import http from 'http';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  recoverStaleJobs,
  runSchedulerTick,
} from '../src/jobs/scheduler.service';
import {
  claimNextAuditJob,
  processClaimedJob,
  processNextAvailableJob,
} from '../src/jobs/worker.service';
import { AuditReportModel } from '../src/models/AuditReport.model';
import { AuditRunModel } from '../src/models/AuditRun.model';
import { WebsiteModel } from '../src/models/Website.model';
import { setReachabilityVerifierForTest } from '../src/services/website.service';
import { clearTestDb, startTestDb, stopTestDb } from './helpers/testDb';

describe('Phase 6: Background jobs, scheduler, locking, retries, and coalescing', () => {
  const app = createApp();
  let fixtureServer: http.Server;
  let fixtureUrl: string;

  beforeAll(async () => {
    await startTestDb();
    fixtureServer = http.createServer((req, res) => {
      if (req.url === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('User-agent: *\nAllow: /\n');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html lang="en"><head><title>Job Fixture Website</title><meta name="description" content="Valid description for testing background job execution cleanly in CI." /></head><body><h1>Job Fixture</h1></body></html>'
      );
    });
    await new Promise<void>((resolve) => {
      fixtureServer.listen(0, '127.0.0.1', () => {
        const addr = fixtureServer.address();
        if (addr && typeof addr === 'object') {
          fixtureUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await clearTestDb();
    setReachabilityVerifierForTest(async (url) => ({
      finalUrl: url,
      statusCode: 200,
    }));
  });

  afterEach(() => {
    setReachabilityVerifierForTest(null);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => fixtureServer.close(() => resolve()));
    await stopTestDb();
  });

  async function signup(email: string, plan?: 'pro' | 'business') {
    const res = await request(app).post('/api/v1/auth/signup').send({
      name: `User ${email.split('@')[0]}`,
      email,
      password: 'Password123!',
    });
    const token = res.body.data.accessToken as string;
    const userId = res.body.data.user.id as string;

    if (plan) {
      const checkout = await request(app)
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${token}`)
        .send({ planId: plan });
      await request(app)
        .post('/api/v1/billing/mock/complete')
        .set('Authorization', `Bearer ${token}`)
        .send({
          orderId: checkout.body.data.checkout.orderId,
          planId: plan,
          outcome: 'success',
        });
    }
    return { token, userId };
  }

  it('enqueues run-now asynchronously, blocks paused websites, and runs worker against fixture server', async () => {
    const user = await signup('worker@example.com');

    // Create website (insert directly with fixture URL for worker crawl)
    const site = await WebsiteModel.create({
      userId: user.userId,
      name: 'Fixture Site',
      originalUrl: fixtureUrl,
      normalizedUrl: fixtureUrl,
      status: 'active',
      scheduleIntervalMinutes: 1440,
      nextRunAt: new Date(Date.now() + 600_000),
    });

    // Run-now returns 202 queued immediately
    const runNowRes = await request(app)
      .post(`/api/v1/websites/${site._id.toString()}/run-now`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(runNowRes.status).toBe(202);
    expect(runNowRes.body.data.run.status).toBe('queued');
    expect(runNowRes.body.data.alreadyInProgress).toBe(false);
    const runId = runNowRes.body.data.run.id as string;

    // Duplicate manual run-now or scheduler tick while active must not create a 2nd job
    const dupRunNowRes = await request(app)
      .post(`/api/v1/websites/${site._id.toString()}/run-now`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(dupRunNowRes.status).toBe(202);
    expect(dupRunNowRes.body.data.alreadyInProgress).toBe(true);
    expect(dupRunNowRes.body.data.run.id).toBe(runId);

    const dupTickRes = await runSchedulerTick(new Date(Date.now() + 86400_000));
    expect(dupTickRes.enqueued).toBe(0);
    expect(
      await AuditRunModel.countDocuments({
        websiteId: site._id,
        status: { $in: ['queued', 'running'] },
      })
    ).toBe(1);

    // Process the queued job with worker
    const outcome = await processNextAvailableJob(new Date(), {
      auditOptions: { allowPrivateIpsForTest: true },
    });
    expect(outcome).toBe('succeeded');

    // Verify run detail + report saved
    const detailRes = await request(app)
      .get(`/api/v1/runs/${runId}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.run.status).toBe('succeeded');
    expect(detailRes.body.data.report.overallScore).toBeGreaterThan(0);
    expect(detailRes.body.data.aiAccessAllowed).toBe(false); // Free plan

    // Pause website -> run-now must be blocked
    await request(app)
      .post(`/api/v1/websites/${site._id.toString()}/pause`)
      .set('Authorization', `Bearer ${user.token}`);

    const pausedRunNow = await request(app)
      .post(`/api/v1/websites/${site._id.toString()}/run-now`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(pausedRunNow.status).toBe(409);

    // Paused website receives no scheduled job on tick
    const tickRes = await runSchedulerTick(new Date(Date.now() + 86400_000));
    expect(tickRes.enqueued).toBe(0);
  });

  it('coalesces overdue websites into ONE catch-up job, orders Business priority first, and prevents duplicate claims', async () => {
    const freeUser = await signup('free-prio@example.com');
    const bizUser = await signup('biz-prio@example.com', 'business');

    const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000);

    const freeSite = await WebsiteModel.create({
      userId: freeUser.userId,
      name: 'Free Site',
      originalUrl: `${fixtureUrl}/free`,
      normalizedUrl: `${fixtureUrl}/free`,
      status: 'active',
      scheduleIntervalMinutes: 1440,
      nextRunAt: fiveHoursAgo,
    });

    const bizSite = await WebsiteModel.create({
      userId: bizUser.userId,
      name: 'Business Site',
      originalUrl: `${fixtureUrl}/biz`,
      normalizedUrl: `${fixtureUrl}/biz`,
      status: 'active',
      scheduleIntervalMinutes: 15,
      nextRunAt: fiveHoursAgo,
    });

    // Scheduler tick should enqueue exactly 1 job per overdue site (no burst!)
    const now = new Date();
    const tick1 = await runSchedulerTick(now);
    expect(tick1.enqueued).toBe(2);

    // Second tick immediately after must enqueue 0 because nextRunAt advanced
    const tick2 = await runSchedulerTick(now);
    expect(tick2.enqueued).toBe(0);

    const updatedBiz = await WebsiteModel.findById(bizSite._id);
    expect(updatedBiz!.nextRunAt!.getTime()).toBeGreaterThan(now.getTime());

    // Atomic claim must return Business job first (priority 10 > 0)
    const [firstClaim, secondClaim, thirdClaim] = await Promise.all([
      claimNextAuditJob(now),
      claimNextAuditJob(now),
      claimNextAuditJob(now),
    ]);

    const claimedIds = [firstClaim, secondClaim, thirdClaim]
      .filter(Boolean)
      .map((j) => j!.websiteId.toString());
    expect(claimedIds).toHaveLength(2);
    expect(claimedIds).toContain(bizSite._id.toString());
    expect(claimedIds).toContain(freeSite._id.toString());

    // Check priority ordering deterministically on sequential claims
    await AuditRunModel.updateMany({}, { $set: { status: 'queued', lockedAt: null, lockExpiresAt: null } });
    const topClaim = await claimNextAuditJob(now);
    expect(topClaim?.websiteId.toString()).toBe(bizSite._id.toString());
  });

  it('recovers expired-lock running jobs and retries transient failures with backoff', async () => {
    const user = await signup('retry@example.com');
    const site = await WebsiteModel.create({
      userId: user.userId,
      name: 'Retry Site',
      originalUrl: fixtureUrl,
      normalizedUrl: fixtureUrl,
      status: 'active',
      scheduleIntervalMinutes: 1440,
      nextRunAt: new Date(Date.now() + 600_000),
    });

    // Create a stuck running job whose lock expired
    const stuckJob = await AuditRunModel.create({
      websiteId: site._id,
      userId: user.userId,
      trigger: 'manual',
      status: 'running',
      priority: 0,
      runKey: 'stuck_job_1',
      attempts: 1,
      maxAttempts: 3,
      scheduledFor: new Date(),
      lockedAt: new Date(Date.now() - 300_000),
      lockExpiresAt: new Date(Date.now() - 60_000),
      startedAt: new Date(Date.now() - 300_000),
    });

    const now = new Date();
    const rec = await recoverStaleJobs(now, 10);
    expect(rec.requeued).toBe(1);

    // Wait 15ms so runAfter passes, then claim and fail once transiently
    await new Promise((r) => setTimeout(r, 20));
    const claimed1 = await claimNextAuditJob(new Date());
    expect(claimed1?._id.toString()).toBe(stuckJob._id.toString());
    expect(claimed1?.attempts).toBe(2);

    const failOutcome = await processClaimedJob(claimed1!, {
      backoffBaseMs: 10,
      auditExecutor: async () => {
        throw new Error('Transient network timeout');
      },
    });
    expect(failOutcome).toBe('requeued');

    // Retry succeeds on attempt 3
    await new Promise((r) => setTimeout(r, 20));
    const finalOutcome = await processNextAvailableJob(new Date(), {
      auditOptions: { allowPrivateIpsForTest: true },
    });
    expect(finalOutcome).toBe('succeeded');

    const reportCount = await AuditReportModel.countDocuments({
      runId: stuckJob._id,
    });
    expect(reportCount).toBe(1);
  });
});
