import http from 'http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { processNextAvailableJob } from '../src/jobs/worker.service';
import { AISuggestionModel } from '../src/models/AISuggestion.model';
import { AuditReportModel } from '../src/models/AuditReport.model';
import { WebsiteModel } from '../src/models/Website.model';
import { aiSuggestionService } from '../src/services/ai/aiSuggestion.service';
import {
  parseAndValidateAIJson,
  type AIProvider,
} from '../src/services/ai/aiProvider';
import { RuleBasedFallbackProvider } from '../src/services/ai/ruleBasedFallback';
import type { AuditEngineOutput } from '../src/services/audit/auditEngine.service';
import { clearTestDb, startTestDb, stopTestDb } from './helpers/testDb';

const SAMPLE_REPORT: AuditEngineOutput = {
  targetUrl: 'https://example.com',
  finalUrl: 'https://example.com',
  fetchedAt: new Date(),
  overallScore: 68,
  categoryScores: {
    seo: 60,
    performance: 85,
    accessibility: 50,
    content: 75,
    technical: 70,
  },
  pagesCrawled: [],
  checks: [],
  issues: [
    {
      category: 'seo',
      severity: 'critical',
      title: 'Missing meta description',
      description: 'Homepage lacks a meta description tag.',
      affectedUrl: 'https://example.com',
      recommendation: 'Add a 120-character meta description.',
    },
    {
      category: 'accessibility',
      severity: 'warning',
      title: '2 images missing alt attributes',
      description: 'Images without alt text fail screen-reader checks.',
      affectedUrl: 'https://example.com',
      recommendation: 'Add descriptive alt attributes to all informative images.',
    },
  ],
};

describe('Phase 7: AI suggestions, structured validation, fallback, and Free plan gate', () => {
  const app = createApp();
  let fixtureServer: http.Server;
  let fixtureUrl: string;
  const originalAiProvider = env.AI_PROVIDER;

  beforeAll(async () => {
    // Keep automated tests deterministic & offline even when developer .env has real API keys
    env.AI_PROVIDER = 'fallback';
    await startTestDb();
    fixtureServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>AI Fixture</title></head><body><h1>Hi</h1></body></html>');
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
  });

  afterAll(async () => {
    env.AI_PROVIDER = originalAiProvider;
    await new Promise<void>((resolve) => fixtureServer.close(() => resolve()));
    await stopTestDb();
  });

  it('generates deterministic rule-based suggestions strictly from saved issues', async () => {
    const fallback = new RuleBasedFallbackProvider();
    const out = await fallback.generateSuggestions(SAMPLE_REPORT);
    expect(out.summary).toContain('68/100');
    expect(out.suggestions).toHaveLength(2);
    expect(out.suggestions[0]?.category).toBe('SEO');
    expect(out.suggestions[0]?.impact).toBe('high');
    expect(out.suggestions[1]?.category).toBe('Accessibility');
  });

  it('parses fenced JSON responses and rejects malformed payloads', () => {
    const valid = parseAndValidateAIJson(
      '```json\n{"summary":"All checks analyzed for performance.","suggestions":[{"category":"Speed","title":"Reduce TTFB","impact":"high","effort":"medium","rationale":"Response time exceeded 800ms.","steps":["Enable CDN caching"]}]}\n```'
    );
    expect(valid.suggestions[0]?.category).toBe('Speed');

    expect(() =>
      parseAndValidateAIJson('{"summary":"short","suggestions":[]}')
    ).toThrow();
  });

  it('falls back to rule-based suggester when configured AI provider fails', async () => {
    const brokenProvider: AIProvider = {
      providerName: 'groq',
      modelName: 'test-model',
      isConfigured: () => true,
      generateSuggestions: async () => {
        throw new Error('429 rate limited');
      },
    };

    const result = await aiSuggestionService.generateSuggestions(
      SAMPLE_REPORT,
      brokenProvider
    );
    expect(result.provider).toBe('rule-based-fallback');
    expect(result.isRuleBasedFallback).toBe(true);
    expect(result.suggestions.length).toBe(2);
  });

  it('blocks AI generation on Free plan and persists AI/fallback suggestions on Pro plan without altering report', async () => {
    // 1. Free user
    const freeRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Free AI User',
      email: 'free-ai@example.com',
      password: 'Password123!',
    });
    const freeToken = freeRes.body.data.accessToken as string;
    const freeUserId = freeRes.body.data.user.id as string;

    const freeSite = await WebsiteModel.create({
      userId: freeUserId,
      name: 'Free Site',
      originalUrl: fixtureUrl,
      normalizedUrl: fixtureUrl,
      status: 'active',
      scheduleIntervalMinutes: 1440,
      nextRunAt: new Date(Date.now() + 600_000),
    });

    const freeRunRes = await request(app)
      .post(`/api/v1/websites/${freeSite._id.toString()}/run-now`)
      .set('Authorization', `Bearer ${freeToken}`);
    const freeRunId = freeRunRes.body.data.run.id as string;

    await processNextAvailableJob(new Date(), {
      auditOptions: { allowPrivateIpsForTest: true },
    });

    expect(await AISuggestionModel.countDocuments({ runId: freeRunId })).toBe(0);
    const freeDetail = await request(app)
      .get(`/api/v1/runs/${freeRunId}`)
      .set('Authorization', `Bearer ${freeToken}`);
    expect(freeDetail.body.data.aiAccessAllowed).toBe(false);
    expect(freeDetail.body.data.suggestions).toBeNull();

    // 2. Pro user
    const proRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Pro AI User',
      email: 'pro-ai@example.com',
      password: 'Password123!',
    });
    const proToken = proRes.body.data.accessToken as string;
    const proUserId = proRes.body.data.user.id as string;

    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${proToken}`)
      .send({ planId: 'pro' });
    await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${proToken}`)
      .send({
        orderId: checkout.body.data.checkout.orderId,
        planId: 'pro',
        outcome: 'success',
      });

    const proSite = await WebsiteModel.create({
      userId: proUserId,
      name: 'Pro Site',
      originalUrl: fixtureUrl,
      normalizedUrl: fixtureUrl,
      status: 'active',
      scheduleIntervalMinutes: 60,
      nextRunAt: new Date(Date.now() + 600_000),
    });

    const proRunRes = await request(app)
      .post(`/api/v1/websites/${proSite._id.toString()}/run-now`)
      .set('Authorization', `Bearer ${proToken}`);
    const proRunId = proRunRes.body.data.run.id as string;

    await processNextAvailableJob(new Date(), {
      auditOptions: { allowPrivateIpsForTest: true },
    });

    const proDetail = await request(app)
      .get(`/api/v1/runs/${proRunId}`)
      .set('Authorization', `Bearer ${proToken}`);
    expect(proDetail.body.data.aiAccessAllowed).toBe(true);
    expect(proDetail.body.data.suggestions).toBeTruthy();
    expect(proDetail.body.data.suggestions.provider).toBe('rule-based-fallback');
    expect(proDetail.body.data.suggestions.isRuleBasedFallback).toBe(true);
    expect(
      await AuditReportModel.countDocuments({ runId: proRunId })
    ).toBe(1);
  });
});
