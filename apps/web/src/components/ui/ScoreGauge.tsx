import React from 'react';

export function getScoreLabel(score: number): {
  label: string;
  stroke: string;
  textColor: string;
  bgTint: string;
} {
  if (score >= 80) {
    return {
      label: 'Good',
      stroke: '#0F7A8A',
      textColor: 'text-teal',
      bgTint: 'bg-teal-light text-teal',
    };
  }
  if (score >= 50) {
    return {
      label: 'Needs work',
      stroke: '#E8A33D',
      textColor: 'text-status-warning',
      bgTint: 'bg-amber-bg text-status-warning',
    };
  }
  return {
    label: 'Poor',
    stroke: '#B42318',
    textColor: 'text-status-danger',
    bgTint: 'bg-red-50 text-status-danger',
  };
}

export function ScoreGauge({
  score,
  size = 128,
}: {
  score: number | null;
  size?: number;
}) {
  if (score === null) {
    return (
      <div className="flex flex-col items-center justify-center rounded-brand border border-dashed border-surface-border p-4 text-center">
        <span className="text-xl font-semibold text-ink-muted">—</span>
        <span className="mt-1 text-xs text-ink-secondary">No score yet</span>
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = (size - 16) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const meta = getScoreLabel(clamped);

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EEF3F8"
            strokeWidth={10}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={meta.stroke}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-2xl font-bold ${meta.textColor}`}>
            {clamped}
          </span>
          <span className="text-[11px] font-medium text-ink-muted">/ 100</span>
        </div>
      </div>
      <span
        className={`mt-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.bgTint}`}
      >
        {meta.label}
      </span>
    </div>
  );
}
