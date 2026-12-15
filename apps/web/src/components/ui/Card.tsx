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
      className={`rounded-xl border border-surface-border/90 bg-surface-card/95 shadow-card backdrop-blur-xs ${className}`}
    >
      {children}
    </div>
  );
}

type BadgeTone = 'success' | 'teal' | 'neutral' | 'danger' | 'warning' | 'navy';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-emerald-50/90 text-status-success border-emerald-200/90',
  teal: 'bg-teal-light text-teal border-teal/25',
  neutral: 'bg-surface-muted text-ink-secondary border-surface-border',
  danger: 'bg-red-50/90 text-status-danger border-red-200/90',
  warning: 'bg-amber-bg text-status-warning border-amber-accent/45',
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
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${TONE_CLASSES[tone]} ${className}`}
    >
      {pulse && (
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
