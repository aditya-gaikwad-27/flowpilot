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
    <AppShell eyebrow="Overview" title="Dashboard">
      <div className="space-y-6">
        {/* Stat Cards (real API metrics only) */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Active Websites
              </span>
              <Globe className="h-4 w-4 text-teal" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy">
              {activeCount}
              <span className="text-sm font-normal text-ink-muted">
                {' '}
                / {websites.length} total
              </span>
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Average Score
              </span>
              <TrendingUp className="h-4 w-4 text-teal" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy">
              {avgScore !== null ? `${avgScore}/100` : '—'}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {scoredSites.length > 0
                ? `Across ${scoredSites.length} audited site(s)`
                : 'Run an audit to measure'}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Audited Sites
              </span>
              <Activity className="h-4 w-4 text-teal" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy">
              {websites.filter((w) => w.lastRunAt !== null).length}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {websites.filter((w) => w.lastRunStatus === 'failed').length}{' '}
              failed latest run
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Current Plan
              </span>
              <CreditCard className="h-4 w-4 text-teal" />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy">{plan.name}</p>
            <Link
              href="/billing"
              className="mt-0.5 inline-block text-xs font-medium text-teal hover:underline"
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
