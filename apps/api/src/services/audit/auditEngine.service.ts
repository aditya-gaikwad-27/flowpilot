import * as cheerio from 'cheerio';
import type {
  AuditCategoryScores,
  AuditCheckResult,
  AuditIssue,
  CrawledPageSummary,
} from '@flowpilot/shared';
import { env } from '../../config/env';
import { assertPublicHostname, normalizeWebsiteUrl } from '../../utils/urlValidator';
import { computeAuditScores } from './auditScoring';
import { parseRobotsTxt, type RobotsRules } from './robotsParser';

export interface AuditEngineOptions {
  allowPrivateIpsForTest?: boolean;
  timeoutMs?: number;
  maxInternalPages?: number;
  maxSampleLinks?: number;
}

export interface AuditEngineOutput {
  targetUrl: string;
  finalUrl: string;
  fetchedAt: Date;
  overallScore: number;
  categoryScores: AuditCategoryScores;
  pagesCrawled: CrawledPageSummary[];
  checks: AuditCheckResult[];
  issues: AuditIssue[];
}

interface FetchResult {
  url: string;
  finalUrl: string;
  statusCode: number;
  responseTimeMs: number;
  contentType: string;
  body: string;
  sizeBytes: number;
}

async function safeFetchWithRedirects(
  inputUrl: string,
  method: 'GET' | 'HEAD',
  options: { allowPrivateIpsForTest: boolean; timeoutMs: number }
): Promise<FetchResult> {
  let currentUrl = inputUrl;
  const startedAt = Date.now();

  for (let hop = 0; hop <= 5; hop += 1) {
    const parsed = new URL(currentUrl);
    if (!options.allowPrivateIpsForTest) {
      await assertPublicHostname(parsed.hostname);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const res = await fetch(currentUrl, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': env.AUDIT_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw new Error(`Redirect (${res.status}) missing Location header`);
        }
        const nextUrl = new URL(location, currentUrl);
        if (!options.allowPrivateIpsForTest) {
          normalizeWebsiteUrl(nextUrl.toString());
        }
        currentUrl = nextUrl.toString();
        continue;
      }

      const body = method === 'GET' ? await res.text() : '';
      const responseTimeMs = Date.now() - startedAt;
      const contentLengthHeader = res.headers.get('content-length');
      const sizeBytes =
        method === 'GET'
          ? Buffer.byteLength(body, 'utf8')
          : contentLengthHeader
            ? Number(contentLengthHeader) || 0
            : 0;

      return {
        url: inputUrl,
        finalUrl: currentUrl,
        statusCode: res.status,
        responseTimeMs,
        contentType: res.headers.get('content-type') ?? '',
        body,
        sizeBytes,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Exceeded maximum HTTP redirects (5)');
}

interface ParsedPageMetrics {
  summary: CrawledPageSummary;
  title: string;
  metaDescription: string;
  h1Count: number;
  headingCounts: Record<string, number>;
  totalImages: number;
  imagesWithAlt: number;
  jsonLdCount: number;
  htmlLang: string;
  internalLinks: string[];
}

function extractPageMetrics(fetchRes: FetchResult): ParsedPageMetrics {
  const $ = cheerio.load(fetchRes.body);
  const title = $('title').first().text().trim();
  const metaDescription =
    $('meta[name="description"]').attr('content')?.trim() ?? '';

  const h1Count = $('h1').length;
  const headingCounts: Record<string, number> = {
    h1: h1Count,
    h2: $('h2').length,
    h3: $('h3').length,
    h4: $('h4').length,
  };

  let totalImages = 0;
  let imagesWithAlt = 0;
  $('img').each((_idx, el) => {
    totalImages += 1;
    const altAttr = $(el).attr('alt');
    if (altAttr !== undefined) {
      imagesWithAlt += 1;
    }
  });

  let jsonLdCount = 0;
  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      JSON.parse(raw);
      jsonLdCount += 1;
    } catch {
      // Invalid JSON-LD block ignored
    }
  });

  const htmlLang = ($('html').attr('lang') ?? '').trim();

  const base = new URL(fetchRes.finalUrl);
  const linkSet = new Set<string>();
  $('a[href]').each((_idx, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return;
    }
    try {
      const resolved = new URL(href, base);
      resolved.hash = '';
      if (
        (resolved.protocol === 'http:' || resolved.protocol === 'https:') &&
        resolved.hostname.toLowerCase() === base.hostname.toLowerCase()
      ) {
        linkSet.add(resolved.toString());
      }
    } catch {
      // Ignore malformed href
    }
  });

  return {
    summary: {
      url: fetchRes.url,
      finalUrl: fetchRes.finalUrl,
      statusCode: fetchRes.statusCode,
      responseTimeMs: fetchRes.responseTimeMs,
      sizeBytes: fetchRes.sizeBytes,
      blockedByRobots: false,
    },
    title,
    metaDescription,
    h1Count,
    headingCounts,
    totalImages,
    imagesWithAlt,
    jsonLdCount,
    htmlLang,
    internalLinks: Array.from(linkSet),
  };
}

export async function runWebsiteAudit(
  targetUrl: string,
  opts: AuditEngineOptions = {}
): Promise<AuditEngineOutput> {
  const allowPrivateIpsForTest = opts.allowPrivateIpsForTest ?? false;
  const timeoutMs = opts.timeoutMs ?? env.AUDIT_TIMEOUT_MS;
  const maxInternalPages = opts.maxInternalPages ?? 5;
  const maxSampleLinks = opts.maxSampleLinks ?? 10;

  const targetParsed = new URL(targetUrl);
  const origin = `${targetParsed.protocol}//${targetParsed.host}`;
  const fetchedAt = new Date();

  // 1. Fetch & parse robots.txt
  let robotsRules: RobotsRules | null = null;
  let robotsFetchStatus: number | null = null;
  try {
    const robotsRes = await safeFetchWithRedirects(`${origin}/robots.txt`, 'GET', {
      allowPrivateIpsForTest,
      timeoutMs,
    });
    robotsFetchStatus = robotsRes.statusCode;
    if (robotsRes.statusCode >= 200 && robotsRes.statusCode < 300) {
      robotsRules = parseRobotsTxt(
        robotsRes.body,
        env.AUDIT_USER_AGENT,
        robotsRes.statusCode
      );
    }
  } catch {
    robotsFetchStatus = null;
  }

  // Respect robots.txt for homepage
  const targetPath = `${targetParsed.pathname}${targetParsed.search}` || '/';
  if (robotsRules && !robotsRules.allowsPath(targetPath)) {
    throw new Error(
      `Crawler blocked by robots.txt for ${targetUrl} (User-Agent: ${env.AUDIT_USER_AGENT})`
    );
  }

  // 2. Fetch homepage (must succeed at network layer, else run fails)
  const homeFetch = await safeFetchWithRedirects(targetUrl, 'GET', {
    allowPrivateIpsForTest,
    timeoutMs,
  });
  const homeMetrics = extractPageMetrics(homeFetch);

  const pagesCrawled: CrawledPageSummary[] = [homeMetrics.summary];
  const parsedPages: ParsedPageMetrics[] = [homeMetrics];
  const blockedInternalUrls: string[] = [];

  // 3. Crawl up to 5 internal pages on same domain
  const homeNormalized = homeFetch.finalUrl.replace(/\/$/, '');
  const candidateUrls = homeMetrics.internalLinks.filter(
    (u) => u.replace(/\/$/, '') !== homeNormalized
  );

  let crawledInternalCount = 0;
  for (const linkUrl of candidateUrls) {
    if (crawledInternalCount >= maxInternalPages) break;

    const uParsed = new URL(linkUrl);
    const relPath = `${uParsed.pathname}${uParsed.search}` || '/';
    if (robotsRules && !robotsRules.allowsPath(relPath)) {
      blockedInternalUrls.push(linkUrl);
      pagesCrawled.push({
        url: linkUrl,
        finalUrl: linkUrl,
        statusCode: null,
        responseTimeMs: null,
        sizeBytes: null,
        blockedByRobots: true,
      });
      continue;
    }

    try {
      const pageRes = await safeFetchWithRedirects(linkUrl, 'GET', {
        allowPrivateIpsForTest,
        timeoutMs,
      });
      crawledInternalCount += 1;
      if (pageRes.contentType.includes('text/html') || !pageRes.contentType) {
        const metrics = extractPageMetrics(pageRes);
        parsedPages.push(metrics);
        pagesCrawled.push(metrics.summary);
      } else {
        pagesCrawled.push({
          url: linkUrl,
          finalUrl: pageRes.finalUrl,
          statusCode: pageRes.statusCode,
          responseTimeMs: pageRes.responseTimeMs,
          sizeBytes: pageRes.sizeBytes,
          blockedByRobots: false,
        });
      }
    } catch (err) {
      pagesCrawled.push({
        url: linkUrl,
        finalUrl: linkUrl,
        statusCode: null,
        responseTimeMs: null,
        sizeBytes: null,
        blockedByRobots: false,
        error: err instanceof Error ? err.message : 'Fetch error',
      });
    }
  }

  // 4. Sample up to 10 internal links for broken link check (skipping robots-blocked URLs)
  const allLinks = Array.from(
    new Set(parsedPages.flatMap((p) => p.internalLinks))
  )
    .filter((linkUrl) => {
      if (!robotsRules) return true;
      const u = new URL(linkUrl);
      const relPath = `${u.pathname}${u.search}` || '/';
      return robotsRules.allowsPath(relPath);
    })
    .slice(0, maxSampleLinks);

  const linkResults: Array<{ url: string; statusCode: number | null; ok: boolean }> = [];
  for (const linkUrl of allLinks) {
    const existing = pagesCrawled.find((p) => p.url === linkUrl && p.statusCode !== null);
    if (existing && existing.statusCode !== null) {
      linkResults.push({
        url: linkUrl,
        statusCode: existing.statusCode,
        ok: existing.statusCode < 400,
      });
      continue;
    }

    try {
      let res = await safeFetchWithRedirects(linkUrl, 'HEAD', {
        allowPrivateIpsForTest,
        timeoutMs,
      });
      if (res.statusCode === 405 || res.statusCode === 501) {
        res = await safeFetchWithRedirects(linkUrl, 'GET', {
          allowPrivateIpsForTest,
          timeoutMs,
        });
      }
      linkResults.push({
        url: linkUrl,
        statusCode: res.statusCode,
        ok: res.statusCode < 400,
      });
    } catch {
      linkResults.push({ url: linkUrl, statusCode: null, ok: false });
    }
  }

  // 5. Check sitemap.xml (prefer Sitemap directive from robots.txt if same origin)
  const sitemapUrl =
    robotsRules?.sitemaps.find((s) => s.startsWith(origin)) ??
    `${origin}/sitemap.xml`;
  let sitemapValid = false;
  let sitemapStatusCode: number | null = null;
  try {
    const smRes = await safeFetchWithRedirects(sitemapUrl, 'GET', {
      allowPrivateIpsForTest,
      timeoutMs,
    });
    sitemapStatusCode = smRes.statusCode;
    sitemapValid =
      smRes.statusCode >= 200 &&
      smRes.statusCode < 300 &&
      (smRes.body.includes('<urlset') || smRes.body.includes('<sitemapindex'));
  } catch {
    sitemapStatusCode = null;
  }

  // 6. Build structured checks with measured evidence & timestamps
  const checks: AuditCheckResult[] = [];
  const issues: AuditIssue[] = [];
  const nowIso = fetchedAt.toISOString();

  // Check 1: HTTPS enabled
  const finalIsHttps = new URL(homeFetch.finalUrl).protocol === 'https:';
  checks.push({
    id: 'https_enabled',
    category: 'technical',
    name: 'HTTPS & Secure Redirect',
    status: finalIsHttps ? 'pass' : 'fail',
    score: finalIsHttps ? 100 : 0,
    evidence: {
      targetProtocol: targetParsed.protocol,
      finalUrl: homeFetch.finalUrl,
      finalIsHttps,
    },
    message: finalIsHttps
      ? 'Site is served over HTTPS'
      : 'Final URL is served over unencrypted HTTP',
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (!finalIsHttps) {
    issues.push({
      category: 'technical',
      severity: 'critical',
      title: 'HTTPS is not enforced',
      description: `The audited page resolved to ${homeFetch.finalUrl} over plain HTTP.`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Install a valid TLS certificate and redirect all HTTP requests to HTTPS with a 301 redirect.',
    });
  }

  // Check 2: HTTP status
  const statusOk = homeFetch.statusCode >= 200 && homeFetch.statusCode < 400;
  checks.push({
    id: 'http_status',
    category: 'technical',
    name: 'Homepage HTTP Status',
    status: statusOk ? 'pass' : 'fail',
    score: statusOk ? 100 : 0,
    evidence: { statusCode: homeFetch.statusCode, finalUrl: homeFetch.finalUrl },
    message: `Homepage responded with HTTP ${homeFetch.statusCode}`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (!statusOk) {
    issues.push({
      category: 'technical',
      severity: 'critical',
      title: `Homepage returned HTTP ${homeFetch.statusCode}`,
      description: `Expected a 2xx/3xx response but measured HTTP ${homeFetch.statusCode}.`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Investigate server errors or access restrictions on the primary landing URL.',
    });
  }

  // Check 3: Response time
  const rt = homeFetch.responseTimeMs;
  const rtScore = rt <= 800 ? 100 : rt <= 1800 ? 70 : 40;
  const rtStatus = rt <= 800 ? 'pass' : rt <= 1800 ? 'warning' : 'fail';
  checks.push({
    id: 'response_time',
    category: 'performance',
    name: 'Initial HTML Response Time',
    status: rtStatus,
    score: rtScore,
    evidence: { responseTimeMs: rt },
    message: `Measured homepage response time of ${rt} ms`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (rtStatus !== 'pass') {
    issues.push({
      category: 'performance',
      severity: rtStatus === 'fail' ? 'critical' : 'warning',
      title: `Slow server response time (${rt} ms)`,
      description: `Homepage took ${rt} ms to respond (recommended <= 800 ms).`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Enable page/CDN caching, optimize server-side queries, and reduce TTFB.',
    });
  }

  // Check 4: Page size
  const bytes = homeFetch.sizeBytes;
  const kb = Math.round((bytes / 1024) * 10) / 10;
  const sizeScore = bytes <= 512_000 ? 100 : bytes <= 1_536_000 ? 70 : 40;
  const sizeStatus = bytes <= 512_000 ? 'pass' : bytes <= 1_536_000 ? 'warning' : 'fail';
  checks.push({
    id: 'page_size',
    category: 'performance',
    name: 'HTML Document Size',
    status: sizeStatus,
    score: sizeScore,
    evidence: { sizeBytes: bytes, sizeKb: kb },
    message: `Homepage HTML size is ${kb} KB`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (sizeStatus !== 'pass') {
    issues.push({
      category: 'performance',
      severity: sizeStatus === 'fail' ? 'critical' : 'warning',
      title: `Large HTML payload (${kb} KB)`,
      description: `HTML document size is ${kb} KB (recommended <= 500 KB).`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Enable Brotli/gzip compression and move inline scripts or data blobs to external bundles.',
    });
  }

  // Check 5: Title tag
  const titleLen = homeMetrics.title.length;
  const titleScore =
    titleLen === 0 ? 0 : titleLen >= 15 && titleLen <= 65 ? 100 : 60;
  const titleStatus =
    titleLen === 0 ? 'fail' : titleScore === 100 ? 'pass' : 'warning';
  checks.push({
    id: 'title_tag',
    category: 'seo',
    name: 'Title Tag Presence & Length',
    status: titleStatus,
    score: titleScore,
    evidence: { title: homeMetrics.title, length: titleLen },
    message:
      titleLen === 0
        ? 'Missing <title> tag on homepage'
        : `Title length is ${titleLen} characters`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (titleStatus !== 'pass') {
    issues.push({
      category: 'seo',
      severity: titleStatus === 'fail' ? 'critical' : 'warning',
      title:
        titleLen === 0
          ? 'Missing <title> tag'
          : `Suboptimal <title> length (${titleLen} chars)`,
      description:
        titleLen === 0
          ? 'The homepage does not define a <title> element.'
          : `Title "${homeMetrics.title}" is ${titleLen} chars (ideal 15-65 chars).`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Write a concise, unique <title> between 15 and 65 characters describing the page.',
    });
  }

  // Check 6: Meta description
  const metaLen = homeMetrics.metaDescription.length;
  const metaScore =
    metaLen === 0 ? 0 : metaLen >= 50 && metaLen <= 160 ? 100 : 60;
  const metaStatus =
    metaLen === 0 ? 'fail' : metaScore === 100 ? 'pass' : 'warning';
  checks.push({
    id: 'meta_description',
    category: 'seo',
    name: 'Meta Description Quality',
    status: metaStatus,
    score: metaScore,
    evidence: {
      metaDescription: homeMetrics.metaDescription,
      length: metaLen,
    },
    message:
      metaLen === 0
        ? 'Missing meta description on homepage'
        : `Meta description length is ${metaLen} characters`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (metaStatus !== 'pass') {
    issues.push({
      category: 'seo',
      severity: metaStatus === 'fail' ? 'warning' : 'info',
      title:
        metaLen === 0
          ? 'Missing meta description'
          : `Suboptimal meta description length (${metaLen} chars)`,
      description:
        metaLen === 0
          ? 'No <meta name="description"> tag was found on the homepage.'
          : `Meta description is ${metaLen} chars (ideal 50-160 chars).`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Add a compelling meta description between 50 and 160 characters for search snippets.',
    });
  }

  // Check 7: H1 and heading structure
  const h1Count = homeMetrics.h1Count;
  const h1Score = h1Count === 1 ? 100 : h1Count > 1 ? 70 : 0;
  const h1Status = h1Count === 1 ? 'pass' : h1Count > 1 ? 'warning' : 'fail';
  checks.push({
    id: 'heading_structure',
    category: 'content',
    name: 'H1 & Heading Structure',
    status: h1Status,
    score: h1Score,
    evidence: { headingCounts: homeMetrics.headingCounts },
    message: `Found ${h1Count} <h1> element(s) on homepage`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (h1Status !== 'pass') {
    issues.push({
      category: 'content',
      severity: h1Status === 'fail' ? 'critical' : 'warning',
      title:
        h1Count === 0
          ? 'Missing H1 heading'
          : `Multiple H1 headings detected (${h1Count})`,
      description: `Measured ${h1Count} <h1> elements on the homepage.`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Use a single descriptive <h1> for the main page topic and nest <h2>-<h4> sequentially.',
    });
  }

  // Check 8: Image alt text coverage across all crawled pages
  const totalImages = parsedPages.reduce((s, p) => s + p.totalImages, 0);
  const imagesWithAlt = parsedPages.reduce((s, p) => s + p.imagesWithAlt, 0);
  const altCoverage =
    totalImages === 0 ? 100 : Math.round((imagesWithAlt / totalImages) * 100);
  const altStatus =
    altCoverage >= 95 ? 'pass' : altCoverage >= 60 ? 'warning' : 'fail';
  checks.push({
    id: 'image_alt_coverage',
    category: 'accessibility',
    name: 'Image Alt Attribute Coverage',
    status: altStatus,
    score: altCoverage,
    evidence: {
      totalImages,
      imagesWithAlt,
      imagesMissingAlt: totalImages - imagesWithAlt,
      coveragePercent: altCoverage,
    },
    message:
      totalImages === 0
        ? 'No <img> elements found on crawled pages'
        : `${imagesWithAlt}/${totalImages} images (${altCoverage}%) have an alt attribute`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (altStatus !== 'pass') {
    issues.push({
      category: 'accessibility',
      severity: altStatus === 'fail' ? 'critical' : 'warning',
      title: `${totalImages - imagesWithAlt} image(s) missing alt attributes`,
      description: `Measured ${altCoverage}% alt coverage across ${totalImages} images.`,
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Provide descriptive alt text for informative images and alt="" for purely decorative images.',
    });
  }

  // Check 9: HTML lang attribute
  const hasLang = homeMetrics.htmlLang.length > 0;
  checks.push({
    id: 'html_lang',
    category: 'accessibility',
    name: 'Document Language Attribute',
    status: hasLang ? 'pass' : 'fail',
    score: hasLang ? 100 : 0,
    evidence: { htmlLang: homeMetrics.htmlLang || null },
    message: hasLang
      ? `Document declares lang="${homeMetrics.htmlLang}"`
      : 'Missing lang attribute on <html> element',
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (!hasLang) {
    issues.push({
      category: 'accessibility',
      severity: 'warning',
      title: 'Missing <html lang> attribute',
      description: 'The root <html> element does not specify a language.',
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Add a valid BCP-47 language attribute such as <html lang="en"> for screen readers.',
    });
  }

  // Check 10: Sampled internal links
  const sampledCount = linkResults.length;
  const brokenUrls = linkResults.filter((l) => !l.ok);
  const linksScore =
    sampledCount === 0
      ? 100
      : Math.round(((sampledCount - brokenUrls.length) / sampledCount) * 100);
  const linksStatus =
    brokenUrls.length === 0
      ? 'pass'
      : brokenUrls.length <= 1
        ? 'warning'
        : 'fail';
  checks.push({
    id: 'internal_links_health',
    category: 'technical',
    name: 'Sampled Internal Links Health',
    status: linksStatus,
    score: linksScore,
    evidence: {
      sampledCount,
      brokenCount: brokenUrls.length,
      brokenUrls: brokenUrls.map((b) => ({
        url: b.url,
        statusCode: b.statusCode,
      })),
    },
    message:
      sampledCount === 0
        ? 'No internal links discovered on crawled pages'
        : `${sampledCount - brokenUrls.length}/${sampledCount} sampled internal links responded cleanly`,
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (brokenUrls.length > 0) {
    issues.push({
      category: 'technical',
      severity: brokenUrls.length > 1 ? 'critical' : 'warning',
      title: `${brokenUrls.length} broken internal link(s) detected`,
      description: `Broken links in sample: ${brokenUrls.map((b) => b.url).join(', ')}`,
      affectedUrl: brokenUrls[0]!.url,
      recommendation:
        'Fix or remove broken internal links so visitors and crawlers do not hit dead ends.',
    });
  }

  // Check 11: robots.txt
  const robotsPresent = robotsRules !== null;
  checks.push({
    id: 'robots_txt',
    category: 'technical',
    name: 'robots.txt Presence & Directives',
    status: robotsPresent ? 'pass' : 'warning',
    score: robotsPresent ? 100 : 50,
    evidence: {
      found: robotsPresent,
      statusCode: robotsFetchStatus,
      sitemapsDeclared: robotsRules?.sitemaps ?? [],
      blockedInternalUrls,
    },
    message: robotsPresent
      ? `robots.txt found (${robotsRules!.rawDirectivesCount} directives, ${blockedInternalUrls.length} internal URLs skipped due to disallow)`
      : 'robots.txt not found or unreachable',
    url: `${origin}/robots.txt`,
    fetchedAt: nowIso,
  });
  if (!robotsPresent) {
    issues.push({
      category: 'technical',
      severity: 'info',
      title: 'Missing robots.txt',
      description: `No valid robots.txt was found at ${origin}/robots.txt.`,
      affectedUrl: `${origin}/robots.txt`,
      recommendation:
        'Publish a robots.txt file specifying crawl guidance and your XML sitemap URL.',
    });
  }

  // Check 12: sitemap.xml
  checks.push({
    id: 'sitemap_xml',
    category: 'seo',
    name: 'XML Sitemap Validity',
    status: sitemapValid ? 'pass' : 'warning',
    score: sitemapValid ? 100 : 40,
    evidence: {
      sitemapUrl,
      statusCode: sitemapStatusCode,
      validXmlRoot: sitemapValid,
    },
    message: sitemapValid
      ? `Valid XML sitemap found at ${sitemapUrl}`
      : `Valid XML sitemap not found at ${sitemapUrl}`,
    url: sitemapUrl,
    fetchedAt: nowIso,
  });
  if (!sitemapValid) {
    issues.push({
      category: 'seo',
      severity: 'warning',
      title: 'Missing or invalid XML sitemap',
      description: `Checked ${sitemapUrl} (HTTP ${sitemapStatusCode ?? 'unreachable'}); did not detect <urlset> or <sitemapindex>.`,
      affectedUrl: sitemapUrl,
      recommendation:
        'Generate an XML sitemap listing canonical URLs and reference it in robots.txt.',
    });
  }

  // Check 13: Structured data (JSON-LD)
  const totalJsonLd = parsedPages.reduce((s, p) => s + p.jsonLdCount, 0);
  checks.push({
    id: 'structured_data',
    category: 'content',
    name: 'Schema.org JSON-LD Structured Data',
    status: totalJsonLd > 0 ? 'pass' : 'warning',
    score: totalJsonLd > 0 ? 100 : 50,
    evidence: { jsonLdCount: totalJsonLd },
    message:
      totalJsonLd > 0
        ? `Detected ${totalJsonLd} valid JSON-LD structured data block(s)`
        : 'No valid JSON-LD structured data detected',
    url: homeFetch.finalUrl,
    fetchedAt: nowIso,
  });
  if (totalJsonLd === 0) {
    issues.push({
      category: 'content',
      severity: 'info',
      title: 'No schema.org JSON-LD structured data',
      description: 'No valid <script type="application/ld+json"> blocks were found.',
      affectedUrl: homeFetch.finalUrl,
      recommendation:
        'Add Organization, WebSite, or Product JSON-LD structured data to enable rich search results.',
    });
  }

  // Check 14: Optional PageSpeed Insights Core Web Vitals
  if (!env.PAGESPEED_API_KEY) {
    checks.push({
      id: 'pagespeed_vitals',
      category: 'performance',
      name: 'PageSpeed Insights Core Web Vitals',
      status: 'skipped',
      score: null,
      evidence: { reason: 'PAGESPEED_API_KEY not configured' },
      message: 'Skipped: PAGESPEED_API_KEY is not configured',
      url: homeFetch.finalUrl,
      fetchedAt: nowIso,
    });
  } else {
    try {
      const psiUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(
        homeFetch.finalUrl
      )}&strategy=mobile&key=${encodeURIComponent(env.PAGESPEED_API_KEY)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const psiRes = await fetch(psiUrl, { signal: controller.signal });
        if (!psiRes.ok) {
          throw new Error(`PageSpeed API returned HTTP ${psiRes.status}`);
        }
        const psiJson = (await psiRes.json()) as {
          lighthouseResult?: {
            categories?: { performance?: { score?: number } };
            audits?: {
              'largest-contentful-paint'?: { displayValue?: string };
              'cumulative-layout-shift'?: { displayValue?: string };
            };
          };
        };
        const perfRaw =
          psiJson.lighthouseResult?.categories?.performance?.score ?? null;
        if (perfRaw === null) {
          throw new Error('PageSpeed response missing performance score');
        }
        const psiScore = Math.round(perfRaw * 100);
        checks.push({
          id: 'pagespeed_vitals',
          category: 'performance',
          name: 'PageSpeed Insights Core Web Vitals',
          status: psiScore >= 80 ? 'pass' : psiScore >= 50 ? 'warning' : 'fail',
          score: psiScore,
          evidence: {
            lighthousePerformanceScore: psiScore,
            lcp:
              psiJson.lighthouseResult?.audits?.['largest-contentful-paint']
                ?.displayValue ?? null,
            cls:
              psiJson.lighthouseResult?.audits?.['cumulative-layout-shift']
                ?.displayValue ?? null,
          },
          message: `Google PageSpeed mobile performance score: ${psiScore}/100`,
          url: homeFetch.finalUrl,
          fetchedAt: nowIso,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      checks.push({
        id: 'pagespeed_vitals',
        category: 'performance',
        name: 'PageSpeed Insights Core Web Vitals',
        status: 'error',
        score: null,
        evidence: {
          reason: err instanceof Error ? err.message : 'PageSpeed API failed',
        },
        message: 'PageSpeed Insights lookup failed; excluded from score',
        url: homeFetch.finalUrl,
        fetchedAt: nowIso,
      });
    }
  }

  const { categoryScores, overallScore } = computeAuditScores(checks);

  return {
    targetUrl,
    finalUrl: homeFetch.finalUrl,
    fetchedAt,
    overallScore,
    categoryScores,
    pagesCrawled,
    checks,
    issues,
  };
}
