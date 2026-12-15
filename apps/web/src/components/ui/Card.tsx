import React from 'react';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-brand border border-surface-border bg-surface-card shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

type BadgeTone = 'success' | 'teal' | 'neutral' | 'danger' | 'warning' | 'navy';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-emerald-50 text-status-success border-emerald-200',
  teal: 'bg-teal-light text-teal border-teal/20',
  neutral: 'bg-surface-muted text-ink-secondary border-surface-border',
  danger: 'bg-red-50 text-status-danger border-red-200',
  warning: 'bg-amber-bg text-status-warning border-amber-accent/40',
  navy: 'bg-navy text-white border-navy',
};

export function Badge({
  tone = 'neutral',
  pulse = false,
  children,
  className = '',
}: {
  tone?: BadgeTone;
  pulse?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {pulse && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      )}
      {children}
    </span>
  );
}
