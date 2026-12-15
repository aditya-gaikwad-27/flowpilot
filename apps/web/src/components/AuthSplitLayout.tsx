import React from 'react';
import Link from 'next/link';
import { CheckCircle2, Info } from 'lucide-react';
import { LogoMark } from './ui/LogoMark';

export function AuthSplitLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen md:grid-cols-2">
      {/* Left Brand Panel */}
      <div className="flex flex-col justify-between bg-gradient-to-br from-navy to-teal p-8 text-white md:p-10 lg:p-12">
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <LogoMark size={36} />
            <span className="text-xl font-semibold tracking-tight">
              FlowPilot
            </span>
          </Link>
          <p className="mt-10 text-xs font-semibold uppercase tracking-widest text-teal-light">
            Continuous Site Health &amp; AI Insights
          </p>
          <h1 className="mt-2 text-3xl font-semibold leading-tight">
            Audit live websites on autopilot and turn issues into action plans.
          </h1>
          <ul className="mt-8 space-y-4 text-sm text-surface-muted">
            <li className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-light" />
              <span>
                Genuine multi-page crawls respecting robots.txt, HTTPS, headings,
                alt coverage, and broken links.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-light" />
              <span>
                Reliable background job queue with plan-based priorities and
                automatic retry recovery.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-light" />
              <span>
                Structured AI optimization advice with deterministic rule-based
                fallback when no API key is set.
              </span>
            </li>
          </ul>
        </div>
        <p className="mt-12 text-xs text-surface-muted">
          FlowPilot Technical Assessment Build — Test Mode Enabled
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center bg-surface-page p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6 rounded-brand border border-surface-border bg-surface-card p-6 shadow-sm sm:p-8">
          <div>
            <h2 className="text-2xl font-semibold text-navy">{title}</h2>
            <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>
          </div>

          <div className="flex items-start gap-2.5 rounded-brand border border-amber-accent/60 bg-amber-bg px-3.5 py-2.5 text-xs text-ink-primary">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
            <span>
              <strong>Test Mode Environment:</strong> Subscriptions use Razorpay
              test mode or local mock checkout. No real charges occur.
            </span>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
