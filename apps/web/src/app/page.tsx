import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Cpu,
  Globe,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { PLAN_LIST } from '@flowpilot/shared';
import { LogoMark } from '../components/ui/LogoMark';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-page text-ink-primary">
      {/* Frosted Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-navy-dark/90 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark size={32} />
            <span className="text-lg font-semibold tracking-tight">
              FlowPilot
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-brand px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:text-white"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-brand bg-gradient-to-r from-teal to-[#0C95A6] px-4 py-2 text-sm font-medium text-white shadow-glow-teal transition hover:brightness-110"
            >
              Get Started
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-dark via-navy to-[#0D5B6B] text-white">
        <div className="pointer-events-none absolute inset-0 bg-tech-grid opacity-35" />
        <div className="pointer-events-none absolute -left-24 top-12 h-80 w-80 rounded-full bg-teal-bright/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-cyan-400/15 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-bright/30 bg-white/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-widest text-teal-light backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5 text-teal-bright" />
                Automated Website Telemetry &amp; AI SaaS
              </div>
              <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
                Scheduled Website Audits &amp;{' '}
                <span className="bg-gradient-to-r from-white via-teal-light to-teal-bright bg-clip-text text-transparent">
                  AI Optimization
                </span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">
                Connect any live public website, run automated SEO, speed,
                accessibility, and technical crawls on a schedule, and turn
                measured findings into prioritized engineering steps.
              </p>
              <div className="mt-8 flex flex-wrap gap-3.5">
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-2 rounded-brand bg-gradient-to-r from-teal to-[#12A3B4] px-6 py-3 text-sm font-semibold text-white shadow-glow-teal transition hover:brightness-110"
                >
                  Start Free Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="rounded-brand border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
                >
                  Sign in to Dashboard
                </Link>
              </div>
            </div>

            {/* Futuristic Telemetry Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-teal-bright" />
                    <span className="font-mono text-xs text-teal-light">
                      Audit Pipeline Architecture
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Live Crawler
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-navy-dark/60 p-3">
                    <p className="text-slate-400">Crawl Scope</p>
                    <p className="mt-1 text-base font-semibold text-white">
                      Home + 5 pages
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-navy-dark/60 p-3">
                    <p className="text-slate-400">Checks Run</p>
                    <p className="mt-1 text-base font-semibold text-teal-bright">
                      14 Live Signals
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-navy-dark/60 p-3">
                    <p className="text-slate-400">Job Queue</p>
                    <p className="mt-1 text-base font-semibold text-white">
                      Atomic Mongo
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-navy-dark/60 p-3">
                    <p className="text-slate-400">AI Layer</p>
                    <p className="mt-1 text-base font-semibold text-teal-bright">
                      Gemini + Fallback
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Feature Bento */}
          <div className="mt-14 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition hover:bg-white/15">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-bright/20 text-teal-bright">
                <Timer className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-sm font-semibold">
                Priority Job Scheduler
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Minute cron ticks, atomic lock claiming, stale-lock recovery,
                and Business-first priority ordering.
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition hover:bg-white/15">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-bright/20 text-teal-bright">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-sm font-semibold">
                SSRF-Guarded Genuine Metrics
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                DNS &amp; private-IP blocking, strict <code className="font-mono">robots.txt</code> compliance, and deterministic scoring from measured evidence.
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition hover:bg-white/15">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-bright/20 text-teal-bright">
                <Cpu className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-sm font-semibold">
                AI Consultant + Fallback
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Gemini, Groq, or OpenRouter insights paired with a deterministic
                rule-based fallback that never breaks.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal">
            Subscription Tiers
          </p>
          <h2 className="mt-1.5 text-3xl font-bold tracking-tight text-navy">
            Pick a plan and test checkout in seconds
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Every paid checkout runs in test mode (Razorpay test or zero-setup
            Mock Checkout).
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => {
            const isPopular = plan.id === 'pro';
            return (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-2xl border bg-surface-card p-6 transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover ${
                  isPopular
                    ? 'border-amber-accent shadow-card ring-2 ring-amber-accent/25'
                    : 'border-surface-border shadow-card'
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 right-5 rounded-full border border-amber-accent bg-amber-bg px-3 py-0.5 text-xs font-semibold text-status-warning shadow-sm">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-bold text-navy">{plan.name}</h3>
                <p className="mt-1 text-sm text-ink-secondary">{plan.tagline}</p>
                <p className="mt-5 text-3xl font-bold tracking-tight text-navy">
                  {plan.priceInr === 0 ? '₹0' : `₹${plan.priceInr}`}
                  <span className="text-sm font-normal text-ink-muted">
                    /month
                  </span>
                </p>

                <ul className="mt-6 flex-1 space-y-2.5 text-sm text-ink-secondary">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-light text-teal">
                        <Check className="h-3 w-3" />
                      </span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href="/signup"
                  className={`mt-7 block rounded-brand px-4 py-2.5 text-center text-sm font-semibold transition ${
                    isPopular
                      ? 'bg-gradient-to-r from-teal to-[#0C95A6] text-white shadow-glow-teal hover:brightness-110'
                      : 'bg-gradient-to-r from-navy to-navy-mid text-white hover:from-navy-dark hover:to-navy'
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
