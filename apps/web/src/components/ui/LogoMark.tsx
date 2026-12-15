import React from 'react';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="fpLogoBg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#183059" />
          <stop offset="100%" stopColor="#0F7A8A" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill="url(#fpLogoBg)" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" stroke="rgba(255,255,255,0.2)" />
      <path d="M10.5 11h13.5l-2.2 3.8H14.5v3.1h6.8l-1.9 3.6h-4.9v5.5h-4V11z" fill="#FFFFFF" />
      <circle cx="25.5" cy="23.5" r="3.5" fill="#22D3EE" />
    </svg>
  );
}
