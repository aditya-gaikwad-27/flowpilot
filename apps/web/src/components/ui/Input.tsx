import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  helperText?: string;
}

export function Input({
  label,
  error,
  helperText,
  id,
  className = '',
  ...rest
}: InputProps) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-[11px] font-semibold uppercase tracking-wider text-navy"
      >
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full rounded-brand border bg-white/95 px-3.5 py-2.5 text-sm text-ink-primary shadow-xs transition placeholder:text-ink-muted/70 focus:border-teal focus:outline-none focus:ring-4 focus:ring-teal/15 ${
          error ? 'border-status-danger' : 'border-surface-border hover:border-navy/30'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-xs font-medium text-status-danger">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-ink-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
