import Link from 'next/link';
import { PLAN_LIST } from '@flowpilot/shared';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-page text-ink-primary">
      <div className="bg-gradient-to-br from-navy to-teal text-white">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-light">
            FlowPilot SaaS Platform
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">
            Automated Website Audits &amp; AI Optimization
          </h1>
          <p className="mt-4 max-w-2xl text-base text-surface-muted">
            Monitor live websites on a schedule, inspect genuine technical and SEO
            metrics, and receive structured optimization guidance.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/login"
              className="rounded-brand bg-teal px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:opacity-95"
            >
              Sign in to Dashboard
            </Link>
            <Link
              href="/signup"
              className="rounded-brand border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/20"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => (
            <div
              key={plan.id}
              className="rounded-brand border border-surface-border bg-surface-card p-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-navy">{plan.name}</h2>
              <p className="mt-1 text-sm text-ink-secondary">{plan.tagline}</p>
              <p className="mt-4 text-2xl font-semibold text-navy">
                {plan.priceInr === 0 ? 'Free' : `₹${plan.priceInr}/mo`}
              </p>
              <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
                {plan.features.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
