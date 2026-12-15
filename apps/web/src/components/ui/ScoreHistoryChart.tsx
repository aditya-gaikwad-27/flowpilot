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
      <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-surface-border bg-subtle-grid px-4 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-light text-teal shadow-xs">
          <LineChart className="h-5 w-5" />
        </div>
        <p className="mt-2.5 text-sm font-semibold text-navy">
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

  const width = 540;
  const height = 170;
  const padX = 38;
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
        <defs>
          <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14B8C4" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0F7A8A" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 50, 100].map((tick) => {
          const y = padY + innerH - (tick / 100) * innerH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#DCE5F0"
                strokeDasharray="4 4"
              />
              <text
                x={padX - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fontWeight="600"
                fill="#64748B"
              >
                {tick}
              </text>
            </g>
          );
        })}
        <path d={areaPath} fill="url(#scoreAreaGrad)" />
        <polyline
          fill="none"
          stroke="#0F7A8A"
          strokeWidth="2.75"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />
        {points.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r="6" fill="#14B8C4" opacity="0.2" />
            <circle
              cx={p.x}
              cy={p.y}
              r="3.75"
              fill="#183059"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <title>{`${p.score}/100 on ${p.date.toLocaleString()}`}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}
