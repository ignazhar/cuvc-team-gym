import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent } from 'react';
import { api, type ActivityDay } from '../api.ts';
import { addDays, dayParts, formatDay, formatMonth, formatWeek, weekStart } from '../lib/dates.ts';

// The last few weeks of the whole team's workouts, GitHub-style but zoomed in:
// one column per week (Monday at the top), one dated square per day, shaded by
// how many workouts the team logged. Tapping a week opens it in the rankings.
const WEEKS = 8;
// Blank first slot sits beside the month row.
const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', '', ''];

type Week = { monday: string; dates: string[]; month: string | null };

/** 0 for a rest day, else 1–4 by share of the busiest day. */
function level(n: number, max: number): number {
  return n === 0 || max === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Heatmap({
  today,
  refreshKey,
  selectedWeek,
  onWeek,
}: {
  today: string;
  refreshKey: number;
  /** Monday of the week the rankings are showing, outlined in the grid. */
  selectedWeek: string | null;
  onWeek: (monday: string) => void;
}) {
  const start = addDays(weekStart(today), -7 * (WEEKS - 1));
  const [days, setDays] = useState<Map<string, ActivityDay> | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError('');
    api.activity({ from: start, to: today }).then(
      (r) => {
        if (cancelled) return;
        setDays(new Map(r.days.map((d) => [d.date, d])));
        setFirst(r.first);
      },
      (e) => !cancelled && setError((e as Error).message),
    );
    return () => {
      cancelled = true;
    };
  }, [start, today, refreshKey]);

  const weeks = useMemo(() => {
    const out: Week[] = [];
    for (let w = 0; w < WEEKS; w++) {
      const monday = addDays(start, w * 7);
      const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
      // Label the first column, and any week that holds the 1st of a month.
      const firstOfMonth = dates.find((d) => d.endsWith('-01'));
      out.push({ monday, dates, month: firstOfMonth ? formatMonth(firstOfMonth) : w === 0 ? formatMonth(monday) : null });
    }
    return out;
  }, [start]);

  const count = (date: string) => days?.get(date)?.workouts ?? 0;
  const max = days ? Math.max(0, ...[...days.values()].map((d) => d.workouts)) : 0;
  const total = days ? [...days.values()].reduce((n, d) => n + d.workouts, 0) : 0;
  // Before the team's first workout the app wasn't in use, so those days are blank, not rest days.
  const before = (date: string) => days != null && (first == null || date < first);

  const describe = (date: string) => {
    if (before(date)) return `${formatDay(date)}: before the first workout`;
    const d = days?.get(date);
    if (!d) return `${formatDay(date)}: no workouts`;
    return `${formatDay(date)}: ${plural(d.workouts, 'workout')} by ${d.people} ${d.people === 1 ? 'person' : 'people'}`;
  };

  const pick = (e: PointerEvent<HTMLElement>) => {
    const date = (e.target as HTMLElement).dataset.date;
    if (date) setActive(date);
  };

  const readout = error
    ? "Couldn't load team activity."
    : active
      ? describe(active)
      : days
        ? `${plural(total, 'workout')} in the last ${WEEKS} weeks`
        : 'Loading…';

  return (
    <figure className="heat" aria-label="Team activity">
      <figcaption className="heat-head">
        <span className="label">Team activity</span>
        <span className={`heat-readout ${error ? 'error' : ''}`}>{readout}</span>
      </figcaption>

      <div
        className="heat-grid"
        style={{ '--weeks': WEEKS } as CSSProperties}
        onPointerOver={pick}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
      >
        {DAY_LABELS.map((d, i) => (
          <span key={i} className="heat-day-label" style={{ gridRow: i + 1 }} aria-hidden>
            {d}
          </span>
        ))}
        {weeks.map((w, col) => (
          <span key={`m${w.monday}`} className="heat-month" style={{ gridColumn: col + 2 }} aria-hidden>
            {w.month}
          </span>
        ))}
        {weeks.map((w, col) => {
          const workouts = w.dates.reduce((n, d) => n + count(d), 0);
          return (
            <button
              key={w.monday}
              type="button"
              className="heat-week"
              style={{ gridColumn: col + 2 }}
              aria-pressed={w.monday === selectedWeek}
              aria-label={`Week of ${formatWeek(w.monday)}: ${plural(workouts, 'workout')}`}
              onClick={() => onWeek(w.monday)}
            >
              {w.dates.map((date) => {
                const state = date > today ? 'future' : before(date) ? 'before' : null;
                return (
                  <span
                    key={date}
                    className={`heat-cell ${date === active ? 'is-active' : ''}`}
                    data-date={state === 'future' ? undefined : date}
                    data-state={state ?? undefined}
                    data-level={state ? undefined : level(count(date), max)}
                  >
                    {state ? '' : dayParts(date).day}
                  </span>
                );
              })}
            </button>
          );
        })}
      </div>

      <div className="heat-legend" aria-hidden>
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className="heat-swatch" data-level={l} />
        ))}
        <span>More</span>
      </div>
    </figure>
  );
}
