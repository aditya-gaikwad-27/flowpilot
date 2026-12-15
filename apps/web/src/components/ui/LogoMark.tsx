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
      <rect width="36" height="36" rx="8" fill="#1F3864" />
      <path d="M10 11h14l-2.5 4H14v3h7.5l-2 4H14v6h-4V11z" fill="#FFFFFF" />
      <circle cx="26" cy="24" r="4" fill="#0F7A8A" />
    </svg>
  );
}
