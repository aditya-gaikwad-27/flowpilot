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
    <div className="space-y-1">
      <label
        htmlFor={inputId}
        className="block text-xs font-semibold uppercase tracking-wide text-navy"
      >
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full rounded-brand border bg-white px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/25 ${
          error ? 'border-status-danger' : 'border-surface-border'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-xs text-status-danger">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-ink-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
