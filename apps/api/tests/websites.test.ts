import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AISuggestionModel } from '../src/models/AISuggestion.model';
import { AuditReportModel } from '../src/models/AuditReport.model';
import { AuditRunModel } from '../src/models/AuditRun.model';
import { setReachabilityVerifierForTest } from '../src/services/website.service';
import { isPublicIp, normalizeWebsiteUrl } from '../src/utils/urlValidator';
import { clearTestDb, startTestDb, stopTestDb } from './helpers/testDb';

describe('Phase 4: URL normalisation, SSRF guard, websites CRUD, ownership, and plan limits', () => {
  const app = createApp();

  beforeAll(async () => {
    await startTestDb();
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
    await stopTestDb();
  });

  it('normalizes URLs accurately without merging www and non-www', () => {
    const root = normalizeWebsiteUrl('  HTTPS://Example.COM:443/#top  ');
    expect(root.normalizedUrl).toBe('https://example.com');
    expect(root.originalUrl).toBe('HTTPS://Example.COM:443/#top');

    const withWww = normalizeWebsiteUrl('https://www.example.com/');
    expect(withWww.normalizedUrl).toBe('https://www.example.com');
    expect(withWww.normalizedUrl).not.toBe(root.normalizedUrl);

    const withPath = normalizeWebsiteUrl('http://example.com:80/blog/post/?q=1#sec');
    expect(withPath.normalizedUrl).toBe('http://example.com/blog/post/?q=1');
  });

  it('blocks private, loopback, link-local, and non-http SSRF targets', () => {
    expect(isPublicIp('93.184.216.34')).toBe(true);
    expect(isPublicIp('127.0.0.1')).toBe(false);
    expect(isPublicIp('10.0.0.5')).toBe(false);
    expect(isPublicIp('172.16.5.4')).toBe(false);
    expect(isPublicIp('192.168.1.10')).toBe(false);
    expect(isPublicIp('169.254.169.254')).toBe(false);
    expect(isPublicIp('::1')).toBe(false);
    expect(isPublicIp('::ffff:127.0.0.1')).toBe(false);

    expect(() => normalizeWebsiteUrl('http://localhost:3000')).toThrow();
    expect(() => normalizeWebsiteUrl('http://127.0.0.1:4000')).toThrow();
    expect(() => normalizeWebsiteUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => normalizeWebsiteUrl('file:///etc/passwd')).toThrow();
    expect(() => normalizeWebsiteUrl('https://user:pass@example.com')).toThrow();
  });

  async function signup(email: string) {
    const res = await request(app).post('/api/v1/auth/signup').send({
      name: `User ${email.split('@')[0]}`,
      email,
      password: 'Password123!',
    });
    return {
      token: res.body.data.accessToken as string,
      userId: res.body.data.user.id as string,
    };
  }

  it('enforces Free plan limits, duplicate URL rejection per user, and cross-user independence', async () => {
    const userA = await signup('a@example.com');
    const userB = await signup('b@example.com');

    // Free user blocked from hourly (60m) schedule
    const hourlyRes = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Example',
        url: 'https://example.com',
        scheduleIntervalMinutes: 60,
      });
    expect(hourlyRes.status).toBe(422);

    // Free user creates 1 daily site
    const createA = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Example',
        url: 'https://EXAMPLE.com/',
        scheduleIntervalMinutes: 1440,
      });
    expect(createA.status).toBe(201);
    expect(createA.body.data.website.normalizedUrl).toBe('https://example.com');
    const siteAId = createA.body.data.website.id as string;

    // Free user blocked from adding a 2nd website
    const secondSiteRes = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Second',
        url: 'https://iana.org',
        scheduleIntervalMinutes: 1440,
      });
    expect(secondSiteRes.status).toBe(403);

    // Upgrade user A to Pro so we can test duplicate URL check
    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ planId: 'pro' });
    await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        orderId: checkout.body.data.checkout.orderId,
        planId: 'pro',
        outcome: 'success',
      });

    // Duplicate normalized URL rejected for user A
    const dupRes = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Example Dup',
        url: 'https://example.com/#section',
        scheduleIntervalMinutes: 60,
      });
    expect(dupRes.status).toBe(409);

    // User B CAN track the same URL independently
    const createB = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        name: 'Example B',
        url: 'https://example.com',
        scheduleIntervalMinutes: 1440,
      });
    expect(createB.status).toBe(201);

    // Ownership: User B cannot access or mutate User A's website
    const getForbidden = await request(app)
      .get(`/api/v1/websites/${siteAId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(getForbidden.status).toBe(403);

    const delForbidden = await request(app)
      .delete(`/api/v1/websites/${siteAId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(delForbidden.status).toBe(403);
  });

  it('pauses, resumes, and deletes a website without leaving orphan runs/reports/suggestions', async () => {
    const user = await signup('cleanup@example.com');

    const createRes = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        name: 'Example Site',
        url: 'https://example.com',
        scheduleIntervalMinutes: 1440,
      });
    const websiteId = createRes.body.data.website.id as string;

    // Seed dependent run, report, and AI suggestion
    const run = await AuditRunModel.create({
      websiteId,
      userId: user.userId,
      trigger: 'scheduled',
      status: 'queued',
      priority: 0,
      runKey: `queued_${websiteId}`,
      scheduledFor: new Date(),
    });

    await AuditReportModel.create({
      runId: run._id,
      websiteId,
      userId: user.userId,
      targetUrl: 'https://example.com',
      finalUrl: 'https://example.com',
      fetchedAt: new Date(),
      overallScore: 85,
      categoryScores: {
        seo: 85,
        performance: 85,
        accessibility: 85,
        content: 85,
        technical: 85,
      },
      pagesCrawled: [],
      checks: [],
      issues: [],
    });

    await AISuggestionModel.create({
      runId: run._id,
      websiteId,
      userId: user.userId,
      provider: 'rule-based-fallback',
      modelName: 'deterministic-v1',
      isRuleBasedFallback: true,
      summary: 'Test summary',
      suggestions: [],
    });

    // Pause cancels queued scheduled runs and clears nextRunAt
    const pauseRes = await request(app)
      .post(`/api/v1/websites/${websiteId}/pause`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.website.status).toBe('paused');
    expect(pauseRes.body.data.website.nextRunAt).toBeNull();
    expect(await AuditRunModel.countDocuments({ websiteId, status: 'queued' })).toBe(0);

    // Resume sets nextRunAt in the future (no burst)
    const resumeRes = await request(app)
      .post(`/api/v1/websites/${websiteId}/resume`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data.website.status).toBe('active');
    expect(new Date(resumeRes.body.data.website.nextRunAt).getTime()).toBeGreaterThan(
      Date.now()
    );

    // Delete removes website and all dependents
    const delRes = await request(app)
      .delete(`/api/v1/websites/${websiteId}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(delRes.status).toBe(200);

    expect(await AuditRunModel.countDocuments({ websiteId })).toBe(0);
    expect(await AuditReportModel.countDocuments({ websiteId })).toBe(0);
    expect(await AISuggestionModel.countDocuments({ websiteId })).toBe(0);
  });
});
