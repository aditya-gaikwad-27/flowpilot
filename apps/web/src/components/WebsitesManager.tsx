'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  PLANS,
  SCHEDULE_OPTIONS,
  isScheduleAllowedForPlan,
  type PlanId,
  type ScheduleIntervalMinutes,
  type SubscriptionDto,
  type WebsiteDto,
} from '@flowpilot/shared';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import { Badge, Card } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';
import { Select } from './ui/Select';
import { getScoreLabel } from './ui/ScoreGauge';
import { useToast } from './ui/Toast';

function statusBadge(status: WebsiteDto['status']) {
  if (status === 'active') return <Badge tone="success">Active</Badge>;
  if (status === 'paused_by_plan') {
    return <Badge tone="warning">Paused by plan</Badge>;
  }
  return <Badge tone="neutral">Paused</Badge>;
}

function runStatusBadge(status: WebsiteDto['lastRunStatus']) {
  if (!status) return <Badge tone="neutral">Never run</Badge>;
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

export function WebsitesManager({
  onWebsitesLoaded,
}: {
  onWebsitesLoaded?: (sites: WebsiteDto[], sub: SubscriptionDto | null) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const { pushToast } = useToast();

  const [websites, setWebsites] = useState<WebsiteDto[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<WebsiteDto | null>(null);
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSchedule, setFormSchedule] =
    useState<ScheduleIntervalMinutes>(1440);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<WebsiteDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const currentPlanId: PlanId = subscription?.planId ?? user?.planId ?? 'free';
  const currentPlan = PLANS[currentPlanId];

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const [sitesRes, subRes] = await Promise.all([
          apiRequest<{ websites: WebsiteDto[] }>('/websites'),
          apiRequest<{ subscription: SubscriptionDto }>('/billing/my-subscription'),
        ]);
        setWebsites(sitesRes.websites);
        setSubscription(subRes.subscription);
        onWebsitesLoaded?.(sitesRes.websites, subRes.subscription);
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'Failed to load websites'
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [onWebsitesLoaded]
  );

  const userId = user?.id;
  useEffect(() => {
    if (!authLoading && userId) {
      void loadData(false);
    }
  }, [authLoading, userId, loadData]);

  // Auto-refresh dashboard status while any website audit is queued, running, or freshly added
  const nowMs = Date.now();
  const hasActiveAudit = websites.some(
    (w) =>
      !w.id.startsWith('optimistic_') &&
      (w.lastRunStatus === 'queued' ||
        w.lastRunStatus === 'running' ||
        (w.status === 'active' &&
          w.lastRunAt === null &&
          nowMs - new Date(w.createdAt).getTime() < 90_000))
  );

  useEffect(() => {
    if (authLoading || !userId || !hasActiveAudit) return;
    const timer = setInterval(() => {
      void loadData(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [authLoading, userId, hasActiveAudit, loadData]);

  const openCreateModal = () => {
    setEditingSite(null);
    setFormName('');
    setFormUrl('https://');
    setFormSchedule(currentPlan.minScheduleMinutes);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (site: WebsiteDto) => {
    setEditingSite(site);
    setFormName(site.name);
    setFormUrl(site.originalUrl);
    setFormSchedule(site.scheduleIntervalMinutes);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    if (editingSite) {
      try {
        const res = await apiRequest<{ website: WebsiteDto }>(
          `/websites/${editingSite.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: formName,
              url: formUrl,
              scheduleIntervalMinutes: formSchedule,
            }),
          }
        );
        const updated = websites.map((w) =>
          w.id === editingSite.id ? res.website : w
        );
        setWebsites(updated);
        onWebsitesLoaded?.(updated, subscription);
        setModalOpen(false);
        pushToast('Website updated', 'success');
      } catch (err) {
        setFormError(
          err instanceof ApiClientError ? err.message : 'Update failed'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Optimistic create
    const tempId = `optimistic_${Date.now()}`;
    const optimisticSite: WebsiteDto = {
      id: tempId,
      userId: user?.id ?? '',
      name: formName.trim() || formUrl,
      originalUrl: formUrl.trim(),
      normalizedUrl: formUrl.trim(),
      status: 'active',
      scheduleIntervalMinutes: formSchedule,
      nextRunAt: new Date().toISOString(),
      lastRunAt: null,
      lastRunStatus: null,
      lastScore: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const previousList = websites;
    setWebsites([optimisticSite, ...previousList]);
    setModalOpen(false);

    try {
      const res = await apiRequest<{ website: WebsiteDto }>('/websites', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          url: formUrl,
          scheduleIntervalMinutes: formSchedule,
        }),
      });
      const finalList = [res.website, ...previousList];
      setWebsites(finalList);
      onWebsitesLoaded?.(finalList, subscription);
      pushToast('Website added and verified', 'success');
    } catch (err) {
      // Rollback optimistic insert
      setWebsites(previousList);
      const msg =
        err instanceof ApiClientError ? err.message : 'Failed to add website';
      pushToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePause = async (site: WebsiteDto) => {
    const isPaused = site.status !== 'active';
    const previous = websites;
    const optimisticStatus: WebsiteDto['status'] = isPaused ? 'active' : 'paused';

    setWebsites(
      websites.map((w) =>
        w.id === site.id ? { ...w, status: optimisticStatus } : w
      )
    );

    try {
      const res = await apiRequest<{ website: WebsiteDto }>(
        `/websites/${site.id}/${isPaused ? 'resume' : 'pause'}`,
        { method: 'POST' }
      );
      const next = previous.map((w) => (w.id === site.id ? res.website : w));
      setWebsites(next);
      onWebsitesLoaded?.(next, subscription);
      pushToast(
        isPaused ? `${site.name} resumed` : `${site.name} paused`,
        'success'
      );
    } catch (err) {
      setWebsites(previous);
      pushToast(
        err instanceof ApiClientError ? err.message : 'Action failed',
        'error'
      );
    }
  };

  const handleRunNow = async (site: WebsiteDto) => {
    try {
      const res = await apiRequest<{ alreadyInProgress: boolean }>(
        `/websites/${site.id}/run-now`,
        { method: 'POST' }
      );
      setWebsites(
        websites.map((w) =>
          w.id === site.id ? { ...w, lastRunStatus: 'queued' } : w
        )
      );
      pushToast(
        res.alreadyInProgress
          ? 'An audit is already queued or running for this site'
          : 'Audit queued in background worker',
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to queue audit',
        'error'
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/websites/${deleteTarget.id}`, { method: 'DELETE' });
      const next = websites.filter((w) => w.id !== deleteTarget.id);
      setWebsites(next);
      onWebsitesLoaded?.(next, subscription);
      setDeleteTarget(null);
      pushToast('Website and its audit history deleted', 'success');
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to delete site',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const atWebsiteLimit =
    currentPlan.maxWebsites !== null &&
    websites.length >= currentPlan.maxWebsites;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal">
            Monitored Properties
          </p>
          <h2 className="text-lg font-semibold text-navy">
            Your Websites ({websites.length}
            {currentPlan.maxWebsites === null
              ? ' / Unlimited'
              : ` / ${currentPlan.maxWebsites}`}
            )
          </h2>
        </div>

        <Button
          variant="teal"
          onClick={openCreateModal}
          disabled={atWebsiteLimit}
          title={
            atWebsiteLimit
              ? `Upgrade from ${currentPlan.name} to add more websites`
              : 'Add a live public website'
          }
        >
          <Plus className="h-4 w-4" />
          Add Website
        </Button>
      </div>

      {atWebsiteLimit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-brand border border-amber-accent/60 bg-amber-bg px-4 py-3 text-xs text-ink-primary">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-status-warning" />
            <span>
              You have reached your <strong>{currentPlan.name}</strong> plan
              limit of {currentPlan.maxWebsites} website
              {currentPlan.maxWebsites === 1 ? '' : 's'}.
            </span>
          </div>
          <Link
            href="/billing"
            className="font-semibold text-navy underline hover:text-teal"
          >
            Upgrade plan
          </Link>
        </div>
      )}

      {loading ? (
        <Card className="p-6">
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 animate-pulse rounded-brand bg-surface-muted"
              />
            ))}
          </div>
        </Card>
      ) : error ? (
        <Card className="border-red-200 bg-red-50 p-6 text-sm text-status-danger">
          <p>{error}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadData()}
            className="mt-3"
          >
            Retry
          </Button>
        </Card>
      ) : websites.length === 0 ? (
        <Card className="p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-light text-teal">
            <Globe className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-navy">
            No websites added yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
            Add any live public website (such as https://example.com) to run
            scheduled audits and inspect actionable recommendations.
          </p>
          <Button variant="primary" onClick={openCreateModal} className="mt-5">
            <Plus className="h-4 w-4" />
            Add your first website
          </Button>
        </Card>
      ) : (
        <>
          {/* Mobile Stacked Cards */}
          <div className="space-y-3 md:hidden">
            {websites.map((site) => {
              const isOptimistic = site.id.startsWith('optimistic_');
              const scoreMeta =
                site.lastScore !== null ? getScoreLabel(site.lastScore) : null;
              return (
                <Card key={site.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={isOptimistic ? '#' : `/websites/${site.id}`}
                        className="font-semibold text-navy hover:text-teal hover:underline"
                      >
                        {site.name}
                      </Link>
                      <p className="mt-1 truncate rounded bg-mono-bg px-1.5 py-0.5 font-mono text-xs text-mono-text">
                        {site.normalizedUrl}
                      </p>
                    </div>
                    {statusBadge(site.status)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                    {runStatusBadge(site.lastRunStatus)}
                    {site.lastScore !== null && scoreMeta && (
                      <span
                        className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${scoreMeta.bgTint}`}
                      >
                        {site.lastScore}/100 · {scoreMeta.label}
                      </span>
                    )}
                    <span>Every {site.scheduleIntervalMinutes}m</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Link
                      href={`/websites/${site.id}`}
                      className="rounded-brand border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy"
                    >
                      Report
                    </Link>
                    <Button
                      size="sm"
                      variant="teal"
                      disabled={isOptimistic || site.status !== 'active'}
                      onClick={() => void handleRunNow(site)}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Run
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isOptimistic || site.status === 'paused_by_plan'}
                      onClick={() => void handleTogglePause(site)}
                    >
                      {site.status === 'active' ? 'Pause' : 'Resume'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={isOptimistic}
                      onClick={() => setDeleteTarget(site)}
                    >
                      Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-gradient-to-r from-navy-dark to-navy text-[11px] font-semibold uppercase tracking-wider text-white">
                    <th className="px-3.5 py-3.5">Website</th>
                    <th className="px-3.5 py-3.5">Status</th>
                    <th className="px-3.5 py-3.5">Schedule</th>
                    <th className="px-3.5 py-3.5">Score</th>
                    <th className="px-3.5 py-3.5">Last Run</th>
                    <th className="px-3.5 py-3.5">Next Audit</th>
                    <th className="px-3.5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {websites.map((site, idx) => {
                    const isOptimistic = site.id.startsWith('optimistic_');
                    const scoreMeta =
                      site.lastScore !== null
                        ? getScoreLabel(site.lastScore)
                        : null;

                    return (
                      <tr
                        key={site.id}
                        className={`border-t border-surface-border transition hover:bg-teal-light/30 ${
                          idx % 2 === 1 ? 'bg-surface-muted' : 'bg-surface-card'
                        }`}
                      >
                        <td className="max-w-[180px] px-3 py-3">
                          <Link
                            href={isOptimistic ? '#' : `/websites/${site.id}`}
                            className="block truncate font-semibold text-navy hover:text-teal hover:underline"
                          >
                            {site.name}
                          </Link>
                          <div className="mt-1">
                            <span className="inline-block max-w-full truncate rounded bg-mono-bg px-1.5 py-0.5 font-mono text-[11px] text-mono-text">
                              {site.normalizedUrl}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">{statusBadge(site.status)}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-ink-secondary">
                          {site.scheduleIntervalMinutes}m
                        </td>
                        <td className="px-3 py-3">
                          {site.lastScore !== null && scoreMeta ? (
                            <span
                              className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${scoreMeta.bgTint}`}
                            >
                              {site.lastScore}/100 · {scoreMeta.label}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {runStatusBadge(site.lastRunStatus)}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[11px] text-ink-secondary">
                          {site.nextRunAt
                            ? new Date(site.nextRunAt).toLocaleDateString()
                            : 'Paused'}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/websites/${site.id}`}
                              aria-label={`Inspect ${site.name}`}
                              className="rounded-brand border border-surface-border bg-white px-2 py-1 text-[11px] font-medium text-navy hover:bg-surface-muted"
                            >
                              <span className="inline-flex items-center gap-1">
                                Report
                                <ExternalLink className="h-3 w-3" />
                              </span>
                            </Link>
                            <Button
                              size="sm"
                              variant="teal"
                              disabled={isOptimistic || site.status !== 'active'}
                              onClick={() => void handleRunNow(site)}
                              aria-label={`Run audit now for ${site.name}`}
                              title={
                                site.status !== 'active'
                                  ? 'Resume site before running'
                                  : 'Run audit now'
                              }
                            >
                              <Zap className="h-3 w-3" />
                              Run
                            </Button>
                            <button
                              type="button"
                              disabled={isOptimistic}
                              aria-label={`Edit ${site.name}`}
                              onClick={() => openEditModal(site)}
                              className="rounded-brand border border-surface-border p-1 text-ink-secondary hover:bg-surface-muted hover:text-navy"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                isOptimistic || site.status === 'paused_by_plan'
                              }
                              aria-label={
                                site.status === 'active'
                                  ? `Pause ${site.name}`
                                  : `Resume ${site.name}`
                              }
                              onClick={() => void handleTogglePause(site)}
                              className="rounded-brand border border-surface-border p-1 text-ink-secondary hover:bg-surface-muted hover:text-navy disabled:opacity-40"
                            >
                              {site.status === 'active' ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isOptimistic}
                              aria-label={`Delete ${site.name}`}
                              onClick={() => setDeleteTarget(site)}
                              className="rounded-brand border border-surface-border p-1 text-status-danger hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Add / Edit Website Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSite ? 'Edit Website' : 'Add Live Website'}
      >
        <form onSubmit={handleSaveWebsite} className="space-y-4">
          <Input
            label="Website Name"
            required
            placeholder="Example Business"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
          />
          <Input
            label="Public Website URL"
            required
            type="url"
            placeholder="https://example.com"
            helperText="Must be a live, publicly reachable http:// or https:// site."
            value={formUrl}
            onChange={(e) => setFormUrl(e.target.value)}
          />
          <Select<ScheduleIntervalMinutes>
            id="schedule-select"
            label={`Audit Schedule (${currentPlan.name} Plan)`}
            value={formSchedule}
            onChange={setFormSchedule}
            options={SCHEDULE_OPTIONS.map((opt) => {
              const allowed = isScheduleAllowedForPlan(
                currentPlanId,
                opt.minutes
              );
              return {
                value: opt.minutes,
                label: opt.label,
                disabled: !allowed,
                badge: !allowed
                  ? `Requires ${PLANS[opt.minPlan].name}`
                  : undefined,
              };
            })}
          />

          {formError && (
            <p className="rounded-brand border border-red-200 bg-red-50 px-3 py-2 text-xs text-status-danger">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="teal" loading={submitting}>
              {editingSite ? 'Save Changes' : 'Verify & Add Site'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Website"
      >
        <p className="text-sm text-ink-secondary">
          Are you sure you want to delete{' '}
          <strong className="text-navy">{deleteTarget?.name}</strong>? All
          queued jobs, run history, audit reports, and AI suggestions for this
          website will be permanently removed.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={handleDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>
    </div>
  );
}
