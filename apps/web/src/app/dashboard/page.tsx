'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { Activity, CreditCard, Globe, TrendingUp } from 'lucide-react';
import {
  PLANS,
  type SubscriptionDto,
  type WebsiteDto,
} from '@flowpilot/shared';
import { AppShell } from '../../components/AppShell';
import { Card } from '../../components/ui/Card';
import { WebsitesManager } from '../../components/WebsitesManager';
import { useAuth } from '../../context/AuthContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const [websites, setWebsites] = useState<WebsiteDto[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionDto | null>(null);

  const handleLoaded = useCallback(
    (sites: WebsiteDto[], sub: SubscriptionDto | null) => {
      setWebsites(sites);
      setSubscription(sub);
    },
    []
  );

  const scoredSites = websites.filter((w) => w.lastScore !== null);
  const avgScore =
    scoredSites.length > 0
      ? Math.round(
          scoredSites.reduce((s, w) => s + (w.lastScore ?? 0), 0) /
            scoredSites.length
        )
      : null;

  const activeCount = websites.filter((w) => w.status === 'active').length;
  const planId = subscription?.planId ?? user?.planId ?? 'free';
  const plan = PLANS[planId];

  return (
    <AppShell eyebrow="Telemetry Overview" title="Dashboard">
      <div className="space-y-6">
        {/* KPI Stat Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-t-2 border-t-teal p-5 transition duration-200 hover:shadow-card-hover">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Active Websites
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-light text-teal">
                <Globe className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-navy">
              {activeCount}
              <span className="text-sm font-medium text-ink-muted">
                {' '}
                / {websites.length} total
              </span>
            </p>
          </Card>

          <Card className="border-t-2 border-t-teal-bright p-5 transition duration-200 hover:shadow-card-hover">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Average Score
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-light text-teal">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-navy">
              {avgScore !== null ? `${avgScore}/100` : '—'}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {scoredSites.length > 0
                ? `Across ${scoredSites.length} audited site(s)`
                : 'Run an audit to measure'}
            </p>
          </Card>

          <Card className="border-t-2 border-t-navy p-5 transition duration-200 hover:shadow-card-hover">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Audited Sites
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-navy">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-navy">
              {websites.filter((w) => w.lastRunAt !== null).length}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {websites.filter((w) => w.lastRunStatus === 'failed').length}{' '}
              failed latest run
            </p>
          </Card>

          <Card className="border-t-2 border-t-amber-accent p-5 transition duration-200 hover:shadow-card-hover">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Current Plan
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-bg text-status-warning">
                <CreditCard className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-navy">
              {plan.name}
            </p>
            <Link
              href="/billing"
              className="mt-1 inline-block text-xs font-semibold text-teal hover:underline"
            >
              Manage billing &rarr;
            </Link>
          </Card>
        </div>

        <WebsitesManager onWebsitesLoaded={handleLoaded} />
      </div>
    </AppShell>
  );
}
