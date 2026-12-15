import React from 'react';

export function getScoreLabel(score: number): {
  label: string;
  stroke: string;
  strokeEnd: string;
  textColor: string;
  bgTint: string;
} {
  if (score >= 80) {
    return {
      label: 'Good',
      stroke: '#0F7A8A',
      strokeEnd: '#14B8C4',
      textColor: 'text-teal',
      bgTint: 'bg-teal-light text-teal border border-teal/25',
    };
  }
  if (score >= 50) {
    return {
      label: 'Needs work',
      stroke: '#D97706',
      strokeEnd: '#F59E0B',
      textColor: 'text-status-warning',
      bgTint: 'bg-amber-bg text-status-warning border border-amber-accent/40',
    };
  }
  return {
    label: 'Poor',
    stroke: '#B91C1C',
    strokeEnd: '#EF4444',
    textColor: 'text-status-danger',
    bgTint: 'bg-red-50 text-status-danger border border-red-200',
  };
}

export function ScoreGauge({
  score,
  size = 144,
}: {
  score: number | null;
  size?: number;
}) {
  if (score === null) {
    return (
      <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-2 border-dashed border-surface-border bg-surface-page/70 p-4 text-center">
        <span className="text-2xl font-semibold text-ink-muted">—</span>
        <span className="mt-1 text-xs text-ink-secondary">No score yet</span>
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = (size - 20) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const meta = getScoreLabel(clamped);
  const gradId = `gaugeGrad_${clamped}_${size}`;

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={meta.stroke} />
              <stop offset="100%" stopColor={meta.strokeEnd} />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius + 4}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={1}
            strokeDasharray="2 4"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EEF3F9"
            strokeWidth={11}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={11}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-3xl font-bold tracking-tight ${meta.textColor}`}>
            {clamped}
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            / 100
          </span>
        </div>
      </div>
      <span
        className={`mt-3 rounded-full px-3 py-0.5 text-xs font-semibold ${meta.bgTint}`}
      >
        {meta.label}
      </span>
    </div>
  );
}
