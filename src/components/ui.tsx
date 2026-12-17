import type { ReactNode } from 'react';
import type { WorkoutType } from '../api.ts';

export const TYPE_LABEL: Record<WorkoutType, string> = {
  gym: 'Gym',
  run: 'Run',
  volleyball: 'Volleyball',
  other: 'Other',
};

/** Tells the person that what they've typed is kept on this device, or that it couldn't be. */
export function SavedMark({ ok }: { ok: boolean }) {
  return (
    <span className="saved" role="status" data-ok={ok}>
      {ok ? 'Saved' : 'Not saved'}
    </span>
  );
}

export function initials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className="seg-item"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="tabs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className="tab"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Empty, loading and error states, styled per look. */
export function State({
  kind,
  title,
  children,
  onRetry,
}: {
  kind: 'empty' | 'loading' | 'error';
  title: string;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div className={`state state-${kind}`} role={kind === 'error' ? 'alert' : kind === 'loading' ? 'status' : undefined}>
      <p className="state-title">{title}</p>
      {children && <p className="state-text">{children}</p>}
      {onRetry && (
        <button type="button" className="btn btn-outline state-retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
