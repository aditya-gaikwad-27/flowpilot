'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CreditCard,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { PLANS } from '@flowpilot/shared';
import { useAuth } from '../context/AuthContext';
import { Badge } from './ui/Card';
import { LogoMark } from './ui/LogoMark';

export function AppShell({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-page">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-teal border-t-transparent" />
          <p className="text-sm font-medium text-ink-secondary">
            Initializing FlowPilot workspace...
          </p>
        </div>
      </div>
    );
  }

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/websites', label: 'Websites', icon: Globe },
    { href: '/billing', label: 'Billing & Plan', icon: CreditCard },
    ...(user.role === 'admin'
      ? [{ href: '/admin', label: 'Admin Panel', icon: ShieldCheck }]
      : []),
  ];

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const plan = PLANS[user.planId];

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav
      className="mt-6 flex-1 space-y-1.5 overflow-y-auto px-3"
      aria-label="Primary navigation"
    >
      {navItems.map((item) => {
        const active =
          pathname === item.href ||
          (item.href !== '/dashboard' && pathname.startsWith(item.href));
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-base font-medium transition-all ${
              active
                ? 'border border-teal-bright/30 bg-gradient-to-r from-teal/30 to-teal/10 text-white shadow-[0_4px_20px_-4px_rgba(20,184,196,0.35)]'
                : 'border border-transparent text-slate-300 hover:border-white/10 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 transition ${
                active
                  ? 'text-teal-bright'
                  : 'text-slate-400 group-hover:text-teal-bright'
              }`}
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-surface-page text-ink-primary">
      {/* Desktop Fixed Futuristic Navy Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col overflow-hidden bg-gradient-to-b from-navy-dark via-[#112447] to-[#142B52] text-white md:sticky md:top-0 md:flex md:h-screen">
        <div className="pointer-events-none absolute inset-0 bg-tech-grid opacity-30" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
            <LogoMark size={38} />
            <div>
              <span className="text-lg font-semibold tracking-tight text-white">
                FlowPilot
              </span>
              <p className="flex items-center gap-1 text-[12px] font-medium text-teal-bright">
                <Sparkles className="h-3 w-3" />
                Audit &amp; AI Telemetry
              </p>
            </div>
          </div>

          {renderNavLinks()}

          <div className="mx-3 mb-3 rounded-xl border border-white/10 bg-white/5 p-3 text-xs backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-300">Worker Engine</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                Online
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {plan.name} tier · {plan.aiEnabled ? 'AI enabled' : 'Reports only'}
            </p>
          </div>

          <div className="border-t border-white/10 p-4 text-sm text-slate-300">
            <p className="text-base truncate font-semibold text-white">{user.name}</p>
            <p className="truncate text-slate-400">{user.email}</p>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-sm font-medium text-teal-bright transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-navy-dark/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-gradient-to-b from-navy-dark to-[#142B52] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <LogoMark size={28} />
                <span className="text-base font-semibold">FlowPilot</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileNavOpen(false))}
            <div className="border-t border-white/10 p-4 text-xs text-slate-300">
              <p className="truncate font-semibold text-white">{user.name}</p>
              <p className="truncate text-slate-400">{user.email}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-3 inline-flex items-center gap-1.5 text-teal-bright"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-surface-border/80 bg-white/80 px-4 py-3.5 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-xl border border-surface-border bg-white p-2 text-navy shadow-sm hover:bg-surface-muted md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {eyebrow && (
                <p className="text-[11px] font-semibold uppercase tracking-widest text-teal">
                  {eyebrow}
                </p>
              )}
              <h1 className="text-lg font-bold tracking-tight text-navy sm:text-xl">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/billing">
              <Badge tone={user.planId === 'free' ? 'warning' : 'teal'}>
                {plan.name} Plan
              </Badge>
            </Link>
            <div className="hidden items-center gap-2 rounded-full border border-surface-border bg-surface-page px-3 py-1 text-xs font-medium text-ink-secondary sm:flex">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span>{user.email}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy shadow-sm transition hover:border-red-200 hover:bg-red-50 hover:text-status-danger"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
