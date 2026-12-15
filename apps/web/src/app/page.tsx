import Link from 'next/link';
import { Check, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { PLAN_LIST } from '@flowpilot/shared';
import { LogoMark } from '../components/ui/LogoMark';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-page text-ink-primary">
      <header className="border-b border-white/10 bg-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark size={30} />
            <span className="text-lg font-semibold tracking-tight">
              FlowPilot
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-brand px-3.5 py-2 text-sm font-medium text-surface-muted hover:text-white"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-brand bg-teal px-4 py-2 text-sm font-medium text-white shadow-sm hover:opacity-95"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-br from-navy to-teal text-white">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-light">
            Automated Website Auditing SaaS
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Scheduled Website Audits &amp; Actionable AI Optimization
          </h1>
          <p className="mt-4 max-w-2xl text-base text-surface-muted sm:text-lg">
            Add any live public website, run background SEO, speed, and
            accessibility checks on a schedule, and review structured improvement
            plans in one clear dashboard.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/signup"
              className="rounded-brand bg-teal px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:opacity-95"
            >
              Start Free Account
            </Link>
            <Link
              href="/login"
              className="rounded-brand border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/20"
            >
              Sign in to Dashboard
            </Link>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            <div className="rounded-brand border border-white/15 bg-white/10 p-4">
              <Timer className="h-5 w-5 text-teal-light" />
              <h2 className="mt-2 text-sm font-semibold">Scheduled Queue</h2>
              <p className="mt-1 text-xs text-surface-muted">
                MongoDB-backed job worker with retries, lock recovery, and
                Business priority ordering.
              </p>
            </div>
            <div className="rounded-brand border border-white/15 bg-white/10 p-4">
              <ShieldCheck className="h-5 w-5 text-teal-light" />
              <h2 className="mt-2 text-sm font-semibold">Genuine Metrics</h2>
              <p className="mt-1 text-xs text-surface-muted">
                Every score is computed strictly from real HTTP crawls,
                robots.txt compliance, and measured evidence.
              </p>
            </div>
            <div className="rounded-brand border border-white/15 bg-white/10 p-4">
              <Sparkles className="h-5 w-5 text-teal-light" />
              <h2 className="mt-2 text-sm font-semibold">AI + Fallback</h2>
              <p className="mt-1 text-xs text-surface-muted">
                Groq, Gemini, or OpenRouter insights with a transparent
                deterministic rule-based fallback.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-14">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal">
            Transparent Plans
          </p>
          <h2 className="mt-1 text-2xl font-semibold text-navy sm:text-3xl">
            Pick a plan and test checkout immediately
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            All paid checkouts run in test mode with zero real charges.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => {
            const isPopular = plan.id === 'pro';
            return (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-brand border bg-surface-card p-6 shadow-sm ${
                  isPopular
                    ? 'border-amber-accent ring-2 ring-amber-accent/30'
                    : 'border-surface-border'
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 right-5 rounded-full border border-amber-accent bg-amber-bg px-3 py-0.5 text-xs font-semibold text-status-warning">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-semibold text-navy">{plan.name}</h3>
                <p className="mt-1 text-sm text-ink-secondary">{plan.tagline}</p>
                <p className="mt-5 text-3xl font-semibold text-navy">
                  {plan.priceInr === 0 ? '₹0' : `₹${plan.priceInr}`}
                  <span className="text-sm font-normal text-ink-muted">
                    /month
                  </span>
                </p>

                <ul className="mt-6 flex-1 space-y-2.5 text-sm text-ink-secondary">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href="/signup"
                  className={`mt-6 block rounded-brand px-4 py-2.5 text-center text-sm font-medium transition ${
                    isPopular
                      ? 'bg-teal text-white hover:opacity-95'
                      : 'bg-navy text-white hover:bg-navy-dark'
                  }`}
                >
                  {plan.id === 'free' ? 'Start Free' : `Choose ${plan.name}`}
                </Link>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
