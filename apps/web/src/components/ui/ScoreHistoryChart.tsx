import React from 'react';
import type { AuditRunDto } from '@flowpilot/shared';
import { LineChart } from 'lucide-react';

export function ScoreHistoryChart({ runs }: { runs: AuditRunDto[] }) {
  const completed = runs
    .filter((r) => r.status === 'succeeded' && r.overallScore !== null)
    .slice(0, 12)
    .reverse();

  if (completed.length < 2) {
    return (
      <div className="flex h-44 flex-col items-center justify-center rounded-brand border border-dashed border-surface-border bg-surface-page/60 px-4 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-light text-teal">
          <LineChart className="h-5 w-5" />
        </div>
        <p className="mt-2 text-sm font-medium text-navy">
          Run at least 2 completed audits to see score history
        </p>
        <p className="mt-0.5 text-xs text-ink-muted">
          {completed.length === 1
            ? '1 completed audit recorded so far.'
            : 'No completed audits yet.'}
        </p>
      </div>
    );
  }

  const width = 520;
  const height = 160;
  const padX = 36;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = completed.map((run, idx) => {
    const x =
      padX + (idx / Math.max(1, completed.length - 1)) * innerW;
    const score = run.overallScore ?? 0;
    const y = padY + innerH - (score / 100) * innerH;
    return { x, y, score, date: new Date(run.finishedAt ?? run.createdAt) };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath = `M ${points[0]!.x},${padY + innerH} L ${points
    .map((p) => `${p.x},${p.y}`)
    .join(' L ')} L ${points[points.length - 1]!.x},${padY + innerH} Z`;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full min-w-[320px]"
        role="img"
        aria-label="Audit score trend chart"
      >
        {[0, 50, 100].map((tick) => {
          const y = padY + innerH - (tick / 100) * innerH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#D9E2EC"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#1F3864"
              >
                {tick}
              </text>
            </g>
          );
        })}
        <path d={areaPath} fill="#E6F2F4" opacity="0.7" />
        <polyline
          fill="none"
          stroke="#0F7A8A"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />
        {points.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r="4" fill="#1F3864" stroke="#FFFFFF" strokeWidth="1.5" />
            <title>{`${p.score}/100 on ${p.date.toLocaleString()}`}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}
