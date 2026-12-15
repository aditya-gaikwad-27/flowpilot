import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWebsiteAudit } from '../src/services/audit/auditEngine.service';
import { computeAuditScores } from '../src/services/audit/auditScoring';
import { parseRobotsTxt } from '../src/services/audit/robotsParser';

describe('Phase 5: Audit engine, robots parser, scoring, and fixture crawl', () => {
  let server: http.Server;
  let baseUrl: string;
  let privateSecretHitCount = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const reqUrl = req.url ?? '/';
      if (reqUrl === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
          <html lang="en">
            <head>
              <title>Fixture Business Home — FlowPilot Test</title>
              <meta name="description" content="A real local fixture website with valid metadata for deterministic audit testing." />
              <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Fixture Co"}</script>
            </head>
            <body>
              <h1>Welcome to Fixture Co</h1>
              <img src="/logo.png" alt="Fixture Co logo" />
              <img src="/banner.png" />
              <nav>
                <a href="/about">About</a>
                <a href="/private-secret">Private</a>
                <a href="/broken-link">Broken</a>
              </nav>
            </body>
          </html>`);
        return;
      }

      if (reqUrl === '/about') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html lang="en"><head><title>About Fixture Co</title></head><body><h1>About Us</h1></body></html>`);
        return;
      }

      if (reqUrl === '/private-secret') {
        privateSecretHitCount += 1;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>Secret</body></html>');
        return;
      }

      if (reqUrl === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(
          `User-agent: FlowPilotAudit\nDisallow: /private-secret\nSitemap: ${baseUrl}/sitemap.xml\n`
        );
        return;
      }

      if (reqUrl === '/sitemap.xml') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${baseUrl}/</loc></url></urlset>`
        );
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('excludes skipped and error checks from the scoring denominator', () => {
    const { categoryScores, overallScore } = computeAuditScores([
      {
        id: 'c1',
        category: 'performance',
        name: 'Response time',
        status: 'pass',
        score: 100,
        evidence: {},
        message: 'ok',
        url: 'https://example.com',
        fetchedAt: new Date().toISOString(),
      },
      {
        id: 'c2',
        category: 'performance',
        name: 'PageSpeed',
        status: 'skipped',
        score: null,
        evidence: {},
        message: 'skipped',
        url: 'https://example.com',
        fetchedAt: new Date().toISOString(),
      },
      {
        id: 'c3',
        category: 'seo',
        name: 'Title',
        status: 'pass',
        score: 80,
        evidence: {},
        message: 'ok',
        url: 'https://example.com',
        fetchedAt: new Date().toISOString(),
      },
    ]);

    expect(categoryScores.performance).toBe(100);
    expect(categoryScores.seo).toBe(80);
    expect(categoryScores.accessibility).toBeNull();
    // Weighted average of seo (0.25 -> 80) and performance (0.20 -> 100): (20 + 20) / 0.45 = 89
    expect(overallScore).toBe(89);
  });

  it('parses robots.txt directives with agent precedence', () => {
    const rules = parseRobotsTxt(
      'User-agent: *\nDisallow: /all\n\nUser-agent: FlowPilotAudit\nDisallow: /admin\nAllow: /admin/public\nSitemap: https://example.com/sitemap.xml'
    );
    expect(rules.allowsPath('/all')).toBe(true);
    expect(rules.allowsPath('/admin/secret')).toBe(false);
    expect(rules.allowsPath('/admin/public')).toBe(true);
    expect(rules.sitemaps).toEqual(['https://example.com/sitemap.xml']);
  });

  it('crawls local fixture server, respects robots.txt, measures genuine metrics, and records skipped PageSpeed', async () => {
    privateSecretHitCount = 0;
    const report = await runWebsiteAudit(baseUrl, {
      allowPrivateIpsForTest: true,
    });

    // Must not crawl /private-secret
    expect(privateSecretHitCount).toBe(0);
    const blockedPage = report.pagesCrawled.find((p) =>
      p.url.endsWith('/private-secret')
    );
    expect(blockedPage?.blockedByRobots).toBe(true);

    // Must crawl / and /about
    expect(report.pagesCrawled.some((p) => p.url === baseUrl && p.statusCode === 200)).toBe(true);
    expect(report.pagesCrawled.some((p) => p.url.endsWith('/about') && p.statusCode === 200)).toBe(true);

    // Image alt coverage: 1 of 2 images has alt = 50%
    const altCheck = report.checks.find((c) => c.id === 'image_alt_coverage');
    expect(altCheck?.score).toBe(50);
    expect(altCheck?.evidence).toMatchObject({ totalImages: 2, imagesWithAlt: 1 });

    // Broken link detected (/broken-link -> 404)
    const linksCheck = report.checks.find((c) => c.id === 'internal_links_health');
    expect(linksCheck?.evidence).toMatchObject({ brokenCount: 1 });

    // PageSpeed without key is skipped, not pass/fail
    const psiCheck = report.checks.find((c) => c.id === 'pagespeed_vitals');
    expect(psiCheck?.status).toBe('skipped');
    expect(psiCheck?.score).toBeNull();

    // HTTPS check fails cleanly on http:// fixture server
    const httpsCheck = report.checks.find((c) => c.id === 'https_enabled');
    expect(httpsCheck?.status).toBe('fail');
    expect(report.issues.some((i) => i.title.includes('HTTPS'))).toBe(true);
    expect(report.overallScore).toBeGreaterThan(0);
    expect(report.overallScore).toBeLessThan(100);
  });
});
