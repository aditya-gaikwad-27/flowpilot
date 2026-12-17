'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Pause,
  Play,
  Sparkles,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AISuggestionsDto,
  AuditReportDto,
  AuditRunDto,
  WebsiteDto,
} from '@flowpilot/shared';
import { AppShell } from '../../../components/AppShell';
import { Button } from '../../../components/ui/Button';
import { Badge, Card } from '../../../components/ui/Card';
import { ScoreGauge } from '../../../components/ui/ScoreGauge';
import { ScoreHistoryChart } from '../../../components/ui/ScoreHistoryChart';
import { useToast } from '../../../components/ui/Toast';
import { useAuth } from '../../../context/AuthContext';
import { ApiClientError, apiRequest } from '../../../lib/apiClient';

interface RunDetailResponse {
  run: AuditRunDto;
  report: AuditReportDto | null;
  suggestions: AISuggestionsDto | null;
  aiAccessAllowed: boolean;
}

function runStatusBadge(status: AuditRunDto['status']) {
  if (status === 'succeeded') return <Badge tone="success">Succeeded</Badge>;
  if (status === 'running') {
    return (
      <Badge tone="teal" pulse>
        Running
      </Badge>
    );
  }
  if (status === 'queued') return <Badge tone="neutral">Queued</Badge>;
  return <Badge tone="danger">Failed</Badge>;
}

function checkStatusBadge(status: string) {
  if (status === 'pass') return <Badge tone="success">Pass</Badge>;
  if (status === 'warning') return <Badge tone="warning">Warning</Badge>;
  if (status === 'fail') return <Badge tone="danger">Fail</Badge>;
  if (status === 'skipped') return <Badge tone="neutral">Skipped</Badge>;
  return <Badge tone="danger">Error</Badge>;
}

export default function WebsiteDetailPage() {
  const params = useParams<{ id: string }>();
  const websiteId = params.id;
  const { user, loading: authLoading } = useAuth();
  const { pushToast } = useToast();

  const [website, setWebsite] = useState<WebsiteDto | null>(null);
  const [runs, setRuns] = useState<AuditRunDto[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RunDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [triggering, setTriggering] = useState(false);

  const loadRunDetail = useCallback(async (runId: string) => {
    try {
      const data = await apiRequest<RunDetailResponse>(`/runs/${runId}`);
      setDetail(data);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [siteRes, runsRes] = await Promise.all([
        apiRequest<{ website: WebsiteDto }>(`/websites/${websiteId}`),
        apiRequest<{ runs: AuditRunDto[] }>(`/websites/${websiteId}/runs`),
      ]);
      setWebsite(siteRes.website);
      setRuns(runsRes.runs);

      const targetRunId =
        selectedRunId && runsRes.runs.some((r) => r.id === selectedRunId)
          ? selectedRunId
          : runsRes.runs[0]?.id ?? null;

      setSelectedRunId(targetRunId);
      if (targetRunId) {
        await loadRunDetail(targetRunId);
      } else {
        setDetail(null);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load website details'
      );
    } finally {
      setLoading(false);
    }
  }, [websiteId, selectedRunId, loadRunDetail]);

  const userId = user?.id;
  useEffect(() => {
    if (!authLoading && userId) {
      void loadAll();
    }
  }, [authLoading, userId, loadAll]);

  // Poll automatically while a run is queued or running
  const hasInFlightRun = runs.some(
    (r) => r.status === 'queued' || r.status === 'running'
  );
  useEffect(() => {
    if (!hasInFlightRun) return;
    const timer = setInterval(() => {
      void loadAll();
    }, 2500);
    return () => clearInterval(timer);
  }, [hasInFlightRun, loadAll]);

  const handleRunNow = async () => {
    if (!website) return;
    setTriggering(true);
    try {
      const res = await apiRequest<{
        run: AuditRunDto;
        alreadyInProgress: boolean;
      }>(`/websites/${website.id}/run-now`, { method: 'POST' });
      setSelectedRunId(res.run.id);
      pushToast(
        res.alreadyInProgress
          ? 'Audit already queued or running'
          : 'Audit queued — worker will process it shortly',
        'success'
      );
      await loadAll();
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not start audit',
        'error'
      );
    } finally {
      setTriggering(false);
    }
  };

  const handleTogglePause = async () => {
    if (!website) return;
    const action = website.status === 'active' ? 'pause' : 'resume';
    try {
      const res = await apiRequest<{ website: WebsiteDto }>(
        `/websites/${website.id}/${action}`,
        { method: 'POST' }
      );
      setWebsite(res.website);
      pushToast(
        action === 'pause' ? 'Website paused' : 'Website resumed',
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Action failed',
        'error'
      );
    }
  };

  const report = detail?.report ?? null;
  const suggestions = detail?.suggestions ?? null;
  const pagespeedCheck = report?.checks.find((c) => c.id === 'pagespeed_vitals');
  const pagespeedSkipped =
    Boolean(report) &&
    (!pagespeedCheck ||
      pagespeedCheck.status === 'skipped' ||
      pagespeedCheck.status === 'error');

  return (
    <AppShell
      eyebrow="Website Audit Report"
      title={website?.name ?? 'Website Detail'}
    >
      {loading ? (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-brand bg-surface-muted" />
          <div className="h-64 animate-pulse rounded-brand bg-surface-muted" />
        </div>
      ) : error || !website ? (
        <Card className="border-red-200 bg-red-50 p-6 text-sm text-status-danger">
          <p>{error || 'Website not found'}</p>
          <Link
            href="/dashboard"
            className="mt-3 inline-block font-semibold text-navy underline"
          >
            Back to Dashboard
          </Link>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Header Card */}
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to websites
                </Link>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-semibold text-navy">
                    {website.name}
                  </h2>
                  <Badge
                    tone={
                      website.status === 'active'
                        ? 'success'
                        : website.status === 'paused_by_plan'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {website.status === 'paused_by_plan'
                      ? 'Paused by plan'
                      : website.status}
                  </Badge>
                </div>
                <p className="mt-1.5 inline-block rounded bg-mono-bg px-2 py-0.5 font-mono text-xs text-mono-text">
                  {website.normalizedUrl}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-teal" />
                    Schedule: Every {website.scheduleIntervalMinutes} min
                  </span>
                  <span>
                    Next scheduled:{' '}
                    {website.nextRunAt
                      ? new Date(website.nextRunAt).toLocaleString()
                      : 'Paused'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {website.status !== 'paused_by_plan' && (
                  <Button variant="secondary" onClick={handleTogglePause}>
                    {website.status === 'active' ? (
                      <>
                        <Pause className="h-4 w-4" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" /> Resume
                      </>
                    )}
                  </Button>
                )}
                <Button
                  variant="teal"
                  loading={triggering || hasInFlightRun}
                  disabled={website.status !== 'active'}
                  onClick={handleRunNow}
                >
                  <Zap className="h-4 w-4" />
                  {hasInFlightRun ? 'Audit Running...' : 'Run audit now'}
                </Button>
              </div>
            </div>
          </Card>

          {/* Score + History Row */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="flex flex-col items-center justify-center p-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-teal">
                Selected Run Score
              </p>
              <ScoreGauge score={report?.overallScore ?? null} />
              {report && (
                <div className="mt-3 space-y-1 text-center text-xs text-ink-muted">
                  <p>Fetched {new Date(report.fetchedAt).toLocaleString()}</p>
                  {pagespeedSkipped && (
                    <p className="text-[11px] text-status-warning">
                      Excludes skipped PageSpeed Core Web Vitals
                    </p>
                  )}
                </div>
              )}
            </Card>

            <Card className="p-5 lg:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal">
                Category Breakdown &amp; Trend
              </p>
              {report ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-5">
                  {(
                    [
                      ['SEO', report.categoryScores.seo, false],
                      [
                        'Perf',
                        pagespeedSkipped ? null : report.categoryScores.performance,
                        pagespeedSkipped,
                      ],
                      ['A11y', report.categoryScores.accessibility, false],
                      ['Content', report.categoryScores.content, false],
                      ['Tech', report.categoryScores.technical, false],
                    ] as Array<[string, number | null, boolean]>
                  ).map(([label, val, isCwvSkipped]) => (
                    <div
                      key={label}
                      className="rounded-brand border border-surface-border bg-surface-page p-2.5"
                    >
                      <span className="text-[11px] font-semibold uppercase text-ink-muted">
                        {label}
                      </span>
                      <p
                        className={`mt-1 font-bold ${
                          isCwvSkipped
                            ? 'text-xs text-status-warning'
                            : 'text-lg text-navy'
                        }`}
                      >
                        {isCwvSkipped
                          ? 'Not measured'
                          : val !== null
                            ? val
                            : 'N/A'}
                      </p>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-navy to-teal-bright transition-all duration-500"
                          style={{ width: `${val ?? 0}%` }}
                        />
                      </div>
                      {isCwvSkipped && (
                        <p className="mt-1 text-[10px] leading-tight text-ink-muted">
                          PageSpeed key unset; TTFB/size in checks
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-ink-muted">
                  No completed audit report selected yet.
                </p>
              )}

              <div className="mt-4">
                <ScoreHistoryChart runs={runs} />
              </div>
            </Card>
          </div>

          {/* AI Suggestions Panel */}
          <Card className="overflow-hidden border-teal/30 bg-gradient-to-br from-teal-light/80 via-white to-teal-light/40">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal/15 bg-gradient-to-r from-navy-dark to-[#0E4A5C] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-bright/20 text-teal-bright">
                  <Sparkles className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-semibold tracking-tight">
                  AI Optimization Suggestions
                </h3>
              </div>
              {suggestions && (
                <Badge tone={suggestions.isRuleBasedFallback ? 'warning' : 'teal'}>
                  {suggestions.isRuleBasedFallback
                    ? 'Rule-based analysis (fallback)'
                    : `AI: ${suggestions.provider} (${suggestions.model})`}
                </Badge>
              )}
            </div>
            <div className="p-5">

            {detail && !detail.aiAccessAllowed ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-accent/60 bg-amber-bg p-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
                  <div>
                    <p className="font-semibold text-navy">
                      AI optimization suggestions require Pro or Business
                    </p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      Your Free plan includes full technical audit reports.
                      Upgrade in test mode to unlock AI-powered recommendations.
                    </p>
                  </div>
                </div>
                <Link
                  href="/billing"
                  className="rounded-brand bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-dark"
                >
                  Upgrade Plan
                </Link>
              </div>
            ) : suggestions ? (
              <div className="mt-4 space-y-4">
                <p className="rounded-brand bg-white/80 p-3.5 text-sm text-ink-primary">
                  {suggestions.summary}
                </p>
                <div className="grid gap-3.5 md:grid-cols-2">
                  {suggestions.suggestions.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-surface-border bg-white p-4 shadow-sm transition hover:shadow-card"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="navy">{item.category}</Badge>
                        <div className="flex gap-1.5 text-[11px]">
                          <Badge tone="teal">Impact: {item.impact}</Badge>
                          <Badge tone="neutral">Effort: {item.effort}</Badge>
                        </div>
                      </div>
                      <h4 className="mt-2.5 text-sm font-semibold text-navy">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {item.rationale}
                      </p>
                      <ul className="mt-2.5 space-y-1 text-xs text-ink-primary">
                        {item.steps.map((step, sIdx) => (
                          <li key={sIdx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-secondary">
                Run an audit on this site to generate optimization suggestions.
              </p>
            )}
            </div>
          </Card>

          {/* Issues List */}
          {report && (
            <Card className="p-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal">
                Findings
              </p>
              <h3 className="mt-0.5 text-base font-semibold text-navy">
                Detected Issues ({report.issues.length})
              </h3>
              {report.issues.length === 0 ? (
                <p className="mt-3 text-sm text-status-success">
                  No issues detected across the evaluated checks.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {report.issues.map((issue, idx) => {
                    const leftBorder =
                      issue.severity === 'critical'
                        ? 'border-l-4 border-l-status-danger'
                        : issue.severity === 'warning'
                          ? 'border-l-4 border-l-amber-accent'
                          : 'border-l-4 border-l-teal';
                    return (
                      <div
                        key={idx}
                        className={`rounded-brand border border-surface-border bg-surface-page p-4 ${leftBorder}`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            tone={
                              issue.severity === 'critical'
                                ? 'danger'
                                : issue.severity === 'warning'
                                  ? 'warning'
                                  : 'teal'
                            }
                          >
                            {issue.severity}
                          </Badge>
                          <Badge tone="neutral">{issue.category}</Badge>
                          <h4 className="text-sm font-semibold text-navy">
                            {issue.title}
                          </h4>
                        </div>
                        <p className="mt-1.5 text-xs text-ink-secondary">
                          {issue.description}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-mono-text">
                          {issue.affectedUrl}
                        </p>
                        <p className="mt-2 text-xs text-ink-primary">
                          <strong>Fix:</strong> {issue.recommendation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {/* Measured Checks Table */}
          {report && (
            <Card className="overflow-hidden">
              <div className="border-b border-surface-border px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-teal">
                  Live Audit Evidence
                </p>
                <h3 className="text-base font-semibold text-navy">
                  Measured Checks ({report.checks.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead>
                    <tr className="bg-gradient-to-r from-navy-dark to-navy text-white">
                      <th className="px-4 py-2.5">Check</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Score</th>
                      <th className="px-4 py-2.5">Measured Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.checks.map((chk, idx) => (
                      <tr
                        key={chk.id}
                        className={`border-t border-surface-border ${
                          idx % 2 === 1 ? 'bg-surface-muted' : 'bg-white'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-medium text-navy">
                          {chk.name}
                        </td>
                        <td className="px-4 py-2.5 capitalize text-ink-secondary">
                          {chk.category}
                        </td>
                        <td className="px-4 py-2.5">
                          {checkStatusBadge(chk.status)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-navy">
                          {chk.score !== null ? `${chk.score}/100` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary">
                          <p>{chk.message}</p>
                          <code className="mt-1 block max-w-md truncate font-mono text-[11px] text-mono-text">
                            {JSON.stringify(chk.evidence)}
                          </code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Run History Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-surface-border px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal">
                Execution Log
              </p>
              <h3 className="text-base font-semibold text-navy">
                Run History ({runs.length})
              </h3>
            </div>
            {runs.length === 0 ? (
              <div className="p-6 text-sm text-ink-secondary">
                No audit runs yet. Click <strong>Run audit now</strong> above to
                queue the first crawl.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="bg-gradient-to-r from-navy-dark to-navy text-white">
                      <th className="px-4 py-2.5">Run ID</th>
                      <th className="px-4 py-2.5">Trigger</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Score</th>
                      <th className="px-4 py-2.5">Duration</th>
                      <th className="px-4 py-2.5">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run, idx) => {
                      const active = run.id === selectedRunId;
                      return (
                        <tr
                          key={run.id}
                          onClick={() => {
                            setSelectedRunId(run.id);
                            void loadRunDetail(run.id);
                          }}
                          className={`cursor-pointer border-t border-surface-border transition hover:bg-teal-light/40 ${
                            active
                              ? 'bg-teal-light/60'
                              : idx % 2 === 1
                                ? 'bg-surface-muted'
                                : 'bg-white'
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono text-mono-text">
                            {run.id.slice(-8)}
                          </td>
                          <td className="px-4 py-2.5 capitalize">
                            {run.trigger}
                          </td>
                          <td className="px-4 py-2.5">
                            {runStatusBadge(run.status)}
                            {run.error && (
                              <span className="ml-2 inline-flex items-center gap-1 text-status-danger">
                                <XCircle className="h-3 w-3" />
                                {run.error}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-navy">
                            {run.overallScore !== null
                              ? `${run.overallScore}/100`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-ink-secondary">
                            {run.durationMs !== null
                              ? `${run.durationMs} ms`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-ink-secondary">
                            {new Date(run.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {report && report.pagesCrawled.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-teal" />
                <h3 className="text-sm font-semibold text-navy">
                  Crawled Pages ({report.pagesCrawled.length})
                </h3>
              </div>
              <ul className="mt-3 space-y-1.5 text-xs">
                {report.pagesCrawled.map((p, idx) => (
                  <li
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-surface-border bg-surface-page px-3 py-2"
                  >
                    <span className="font-mono text-mono-text">{p.url}</span>
                    {p.blockedByRobots ? (
                      <Badge tone="warning">Blocked by robots.txt</Badge>
                    ) : p.error ? (
                      <Badge tone="danger">{p.error}</Badge>
                    ) : (
                      <span className="text-ink-secondary">
                        HTTP {p.statusCode} · {p.responseTimeMs} ms ·{' '}
                        {Math.round(((p.sizeBytes ?? 0) / 1024) * 10) / 10} KB
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}
