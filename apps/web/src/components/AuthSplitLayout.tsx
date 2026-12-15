import React from 'react';
import Link from 'next/link';
import { CheckCircle2, Info, Sparkles } from 'lucide-react';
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
      {/* Left Futuristic Brand Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-dark via-navy to-teal p-8 text-white md:p-10 lg:p-12">
        <div className="pointer-events-none absolute inset-0 bg-tech-grid opacity-40" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-bright/20 blur-3xl" />

        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center gap-3">
            <LogoMark size={38} />
            <span className="text-xl font-semibold tracking-tight">
              FlowPilot
            </span>
          </Link>

          <div className="mt-10 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-teal-light backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-teal-bright" />
            Continuous Site Telemetry &amp; AI Diagnostics
          </div>

          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight lg:text-4xl">
            Audit live websites on autopilot and turn issues into action plans.
          </h1>

          <div className="mt-8 space-y-3.5 text-sm text-slate-200">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-bright" />
              <span>
                Genuine multi-page crawls respecting <code className="font-mono text-xs text-teal-light">robots.txt</code>, HTTPS, headings, alt coverage, and broken links.
              </span>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-bright" />
              <span>
                MongoDB-backed job queue with Business priority ordering, exponential retries, and lock recovery.
              </span>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-bright" />
              <span>
                Gemini / Groq / OpenRouter insights paired with a deterministic rule-based fallback.
              </span>
            </div>
          </div>
        </div>

        <p className="relative z-10 mt-10 text-xs text-slate-300">
          FlowPilot SaaS Platform · Zero-Cost Assessment Build
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center bg-surface-page p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-surface-border bg-surface-card p-7 shadow-card sm:p-8">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-navy">
              {title}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-accent/50 bg-amber-bg px-3.5 py-2.5 text-xs text-ink-primary">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
            <span>
              <strong>Test Mode Active:</strong> Subscriptions use Razorpay test
              mode or local mock checkout. No real charges occur.
            </span>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
