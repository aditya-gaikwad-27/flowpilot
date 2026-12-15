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
        <div className="space-y-2 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-teal border-t-transparent" />
          <p className="text-sm text-ink-secondary">Loading FlowPilot...</p>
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
    <nav className="mt-6 flex-1 space-y-1 px-3" aria-label="Primary navigation">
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
            className={`flex items-center gap-3 rounded-brand px-3 py-2.5 text-sm font-medium transition ${
              active
                ? 'border-l-4 border-teal bg-white/10 text-white'
                : 'text-surface-muted hover:bg-white/5 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0 text-teal-light" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-surface-page text-ink-primary">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy text-white md:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <LogoMark size={32} />
          <div>
            <span className="text-base font-semibold tracking-tight text-white">
              FlowPilot
            </span>
            <p className="text-[11px] text-teal-light">Audit &amp; AI SaaS</p>
          </div>
        </div>
        {renderNavLinks()}
        <div className="border-t border-white/10 p-4 text-xs text-surface-muted">
          <p className="truncate font-medium text-white">{user.name}</p>
          <p className="truncate">{user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-teal-light hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-navy/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-navy text-white shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <LogoMark size={28} />
                <span className="text-base font-semibold">FlowPilot</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="rounded p-1 text-surface-muted hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileNavOpen(false))}
            <div className="border-t border-white/10 p-4 text-xs text-surface-muted">
              <p className="truncate font-medium text-white">{user.name}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 inline-flex items-center gap-1.5 text-teal-light"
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
        <header className="flex items-center justify-between border-b border-surface-border bg-surface-card px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-brand border border-surface-border p-2 text-navy hover:bg-surface-muted md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {eyebrow && (
                <p className="text-[11px] font-semibold uppercase tracking-widest text-teal">
                  {eyebrow}
                </p>
              )}
              <h1 className="text-lg font-semibold text-navy sm:text-xl">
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
            <span className="hidden text-xs text-ink-secondary sm:inline">
              {user.email}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
