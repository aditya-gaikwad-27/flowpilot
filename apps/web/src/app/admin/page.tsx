'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldAlert, Users, Globe, Activity } from 'lucide-react';
import type { AuditRunDto, PublicUser, WebsiteDto } from '@flowpilot/shared';
import { AppShell } from '../../components/AppShell';
import { Button } from '../../components/ui/Button';
import { Badge, Card } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { ApiClientError, apiRequest } from '../../lib/apiClient';

interface AdminOverview {
  stats: {
    totalUsers: number;
    disabledUsers: number;
    totalWebsites: number;
    activeWebsites: number;
    totalRuns: number;
    queuedRuns: number;
    runningRuns: number;
    failedRuns: number;
  };
  recentWebsites: WebsiteDto[];
  recentRuns: AuditRunDto[];
}

export default function AdminPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [users, setUsers] = useState<PublicUser[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, overviewRes] = await Promise.all([
        apiRequest<{ users: PublicUser[] }>('/admin/users?limit=50'),
        apiRequest<AdminOverview>('/admin/overview'),
      ]);
      setUsers(usersRes.users);
      setOverview(overviewRes);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load admin overview'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAdminData();
    } else if (user) {
      setLoading(false);
    }
  }, [user, loadAdminData]);

  const toggleUserDisabled = async (target: PublicUser) => {
    setTogglingId(target.id);
    try {
      const res = await apiRequest<{ user: PublicUser }>(
        `/admin/users/${target.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isDisabled: !target.isDisabled }),
        }
      );
      setUsers(users.map((u) => (u.id === target.id ? res.user : u)));
      pushToast(
        res.user.isDisabled
          ? `Disabled ${res.user.email} and revoked all sessions`
          : `Re-enabled ${res.user.email}`,
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Action failed',
        'error'
      );
    } finally {
      setTogglingId(null);
    }
  };

  if (user && user.role !== 'admin') {
    return (
      <AppShell eyebrow="Administration" title="Admin Panel">
        <Card className="border-red-200 bg-red-50 p-6 text-sm text-status-danger">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4" />
            Access Denied
          </div>
          <p className="mt-1">
            Administrator privileges are required to view this page.
          </p>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell eyebrow="Platform Operations" title="Admin Panel">
      {loading ? (
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-brand bg-surface-muted" />
          <div className="h-64 animate-pulse rounded-brand bg-surface-muted" />
        </div>
      ) : error ? (
        <Card className="border-red-200 bg-red-50 p-6 text-sm text-status-danger">
          {error}
        </Card>
      ) : (
        <div className="space-y-6">
          {overview && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="border-t-2 border-t-navy p-5 transition hover:shadow-card-hover">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <span>Users</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-light text-teal">
                    <Users className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-2.5 text-3xl font-bold tracking-tight text-navy">
                  {overview.stats.totalUsers}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {overview.stats.disabledUsers} disabled
                </p>
              </Card>
              <Card className="border-t-2 border-t-teal p-5 transition hover:shadow-card-hover">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <span>Websites</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-light text-teal">
                    <Globe className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-2.5 text-3xl font-bold tracking-tight text-navy">
                  {overview.stats.totalWebsites}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {overview.stats.activeWebsites} active
                </p>
              </Card>
              <Card className="border-t-2 border-t-teal-bright p-5 transition hover:shadow-card-hover">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <span>Audit Runs</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-light text-teal">
                    <Activity className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-2.5 text-3xl font-bold tracking-tight text-navy">
                  {overview.stats.totalRuns}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {overview.stats.queuedRuns} queued ·{' '}
                  {overview.stats.failedRuns} failed
                </p>
              </Card>
            </div>
          )}

          {/* Users Cards (Mobile) + Table (Desktop) */}
          <Card className="overflow-hidden">
            <div className="border-b border-surface-border px-5 py-4">
              <h2 className="text-base font-semibold text-navy">
                User Accounts ({users.length})
              </h2>
            </div>
            <div className="divide-y divide-surface-border md:hidden">
              {users.map((u) => (
                <div key={u.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy">{u.name}</p>
                      <p className="text-ink-secondary">{u.email}</p>
                    </div>
                    <Badge tone={u.isDisabled ? 'danger' : 'success'}>
                      {u.isDisabled ? 'Disabled' : 'Active'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2">
                      <Badge tone={u.role === 'admin' ? 'navy' : 'neutral'}>
                        {u.role}
                      </Badge>
                      <span className="capitalize text-ink-secondary">
                        {u.planId}
                      </span>
                    </div>
                    {u.id !== user?.id && (
                      <Button
                        size="sm"
                        variant={u.isDisabled ? 'teal' : 'danger'}
                        loading={togglingId === u.id}
                        onClick={() => void toggleUserDisabled(u)}
                      >
                        {u.isDisabled ? 'Enable' : 'Disable'}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="bg-gradient-to-r from-navy-dark to-navy text-white">
                    <th className="px-4 py-2.5">User</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Plan</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u, idx) => (
                    <tr
                      key={u.id}
                      className={`border-t border-surface-border ${
                        idx % 2 === 1 ? 'bg-surface-muted' : 'bg-white'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-navy">{u.name}</p>
                        <p className="text-ink-secondary">{u.email}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={u.role === 'admin' ? 'navy' : 'neutral'}>
                          {u.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 capitalize">{u.planId}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={u.isDisabled ? 'danger' : 'success'}>
                          {u.isDisabled ? 'Disabled' : 'Active'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {u.id !== user?.id && (
                          <Button
                            size="sm"
                            variant={u.isDisabled ? 'teal' : 'danger'}
                            loading={togglingId === u.id}
                            onClick={() => void toggleUserDisabled(u)}
                          >
                            {u.isDisabled ? 'Enable' : 'Disable'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Platform Websites */}
          {overview && (
            <Card className="overflow-hidden">
              <div className="border-b border-surface-border px-5 py-4">
                <h2 className="text-base font-semibold text-navy">
                  Platform Websites ({overview.recentWebsites.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="bg-gradient-to-r from-navy-dark to-navy text-white">
                      <th className="px-4 py-2.5">Website</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Schedule</th>
                      <th className="px-4 py-2.5">Last Score</th>
                      <th className="px-4 py-2.5">Last Run</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentWebsites.map((w, idx) => (
                      <tr
                        key={w.id}
                        className={`border-t border-surface-border ${
                          idx % 2 === 1 ? 'bg-surface-muted' : 'bg-white'
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/websites/${w.id}`}
                            className="font-semibold text-navy hover:text-teal hover:underline"
                          >
                            {w.name}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-mono-text">
                            {w.normalizedUrl}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            tone={
                              w.status === 'active'
                                ? 'success'
                                : w.status === 'paused_by_plan'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {w.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          Every {w.scheduleIntervalMinutes}m
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-navy">
                          {w.lastScore !== null ? `${w.lastScore}/100` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary">
                          {w.lastRunStatus ?? 'Never run'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Recent Runs Across Platform */}
          {overview && (
            <Card className="overflow-hidden">
              <div className="border-b border-surface-border px-5 py-4">
                <h2 className="text-base font-semibold text-navy">
                  Recent Platform Audit Runs
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="bg-gradient-to-r from-navy-dark to-navy text-white">
                      <th className="px-4 py-2.5">Run ID</th>
                      <th className="px-4 py-2.5">Trigger</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Score</th>
                      <th className="px-4 py-2.5">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentRuns.map((r, idx) => (
                      <tr
                        key={r.id}
                        className={`border-t border-surface-border ${
                          idx % 2 === 1 ? 'bg-surface-muted' : 'bg-white'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-mono-text">
                          {r.id.slice(-8)}
                        </td>
                        <td className="px-4 py-2.5 capitalize">{r.trigger}</td>
                        <td className="px-4 py-2.5">{r.status}</td>
                        <td className="px-4 py-2.5 font-semibold text-navy">
                          {r.overallScore !== null
                            ? `${r.overallScore}/100`
                            : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary">
                          {new Date(r.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}
