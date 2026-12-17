'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
}

interface SelectProps<T extends string | number = string> {
  label?: string;
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  helperText?: string;
  id?: string;
  className?: string;
}

export function Select<T extends string | number = string>({
  label,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  helperText,
  id,
  className = '',
}: SelectProps<T>) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const enabled = options.filter((o) => !o.disabled);
      if (enabled.length === 0) return;
      const currentIdx = enabled.findIndex((o) => o.value === value);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (currentIdx + 1) % enabled.length
          : (currentIdx - 1 + enabled.length) % enabled.length;
      const next = enabled[nextIdx];
      if (next) onChange(next.value);
    }
  };

  return (
    <div ref={containerRef} className={`relative space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={controlId}
          className="block text-[11px] font-semibold uppercase tracking-wider text-navy"
        >
          {label}
        </label>
      )}

      <button
        id={controlId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-brand border bg-white px-3.5 py-2.5 text-left text-sm shadow-sm transition focus:outline-none ${
          open
            ? 'border-teal ring-4 ring-teal/15'
            : 'border-surface-border hover:border-navy/30 focus:border-teal focus:ring-4 focus:ring-teal/15'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={`truncate font-medium ${
              selectedOption ? 'text-ink-primary' : 'text-ink-muted'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.description && (
            <span className="hidden truncate text-xs text-ink-muted sm:inline">
              · {selectedOption.description}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-150 ${
            open ? 'rotate-180 text-teal' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby={controlId}
          className="absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-auto rounded-xl border border-surface-border bg-white p-1.5 pb-0.5 shadow-xl"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <li
                key={String(option.value)}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled}
              >
                <button
                  type="button"
                  disabled={option.disabled}
                  onClick={() => {
                    if (option.disabled) return;
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 mb-1 text-left text-sm transition ${
                    option.disabled
                      ? 'cursor-not-allowed bg-surface-page/60 text-ink-muted'
                      : isSelected
                        ? 'bg-teal-light font-semibold text-navy'
                        : 'bg-white text-ink-primary hover:bg-surface-muted hover:text-navy'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate">{option.label}</span>
                      {option.badge && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            option.disabled
                              ? 'border border-amber-accent/40 bg-amber-bg text-status-warning'
                              : 'border border-teal/20 bg-teal-light text-teal'
                          }`}
                        >
                          {option.disabled && <Lock className="h-2.5 w-2.5" />}
                          {option.badge}
                        </span>
                      )}
                    </div>
                    {option.description && (
                      <p className="mt-0.5 text-[11px] font-normal text-ink-muted">
                        {option.description}
                      </p>
                    )}
                  </div>
                  {isSelected && !option.disabled && (
                    <Check className="h-4 w-4 shrink-0 text-teal" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {helperText && <p className="text-xs text-ink-muted">{helperText}</p>}
    </div>
  );
}
