import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { api, type ActivityDay } from '../api.ts';
import { addDays, formatDay, formatMonth, weekStart } from '../lib/dates.ts';

// A year of weeks, like GitHub's contribution graph: one column per week
// (Monday at the top), one cell per day, shaded by how many workouts the
// whole team logged that day.
const WEEKS = 53;
// First slot sits beside the month row.
const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', '', ''];

type Cell = { date: string; col: number; row: number };

/** 0 for a rest day, else 1–4 by share of the busiest day. */
function level(n: number, max: number): number {
  return n === 0 || max === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
}

function describe(date: string, d: ActivityDay | undefined): string {
  if (!d) return `${formatDay(date)}: no workouts`;
  const w = `${d.workouts} workout${d.workouts === 1 ? '' : 's'}`;
  return `${formatDay(date)}: ${w} by ${d.people} ${d.people === 1 ? 'person' : 'people'}`;
}

export function Heatmap({
  today,
  refreshKey,
  selectedWeek,
}: {
  today: string;
  refreshKey: number;
  /** Monday of the week the rankings are showing, outlined in the grid. */
  selectedWeek: string | null;
}) {
  const start = addDays(weekStart(today), -7 * (WEEKS - 1));
  const [days, setDays] = useState<Map<string, ActivityDay> | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    setError('');
    api.activity({ from: start, to: today }).then(
      (r) => !cancelled && setDays(new Map(r.days.map((d) => [d.date, d]))),
      (e) => !cancelled && setError((e as Error).message),
    );
    return () => {
      cancelled = true;
    };
  }, [start, today, refreshKey]);

  const { cells, months } = useMemo(() => {
    const cells: Cell[] = [];
    const months: { col: number; label: string }[] = [];
    for (let col = 0; col < WEEKS; col++) {
      const monday = addDays(start, col * 7);
      const prev = col > 0 ? addDays(monday, -7) : null;
      if (!prev || monday.slice(0, 7) !== prev.slice(0, 7)) months.push({ col, label: formatMonth(monday) });
      for (let row = 0; row < 7; row++) {
        const date = addDays(monday, row);
        if (date > today) break;
        cells.push({ date, col, row });
      }
    }
    // The first column's month only gets a label if there's room before the next one.
    if (months.length > 1 && months[1].col - months[0].col < 3) months.shift();
    return { cells, months };
  }, [start, today]);

  const max = days ? Math.max(0, ...[...days.values()].map((d) => d.workouts)) : 0;
  const total = days ? [...days.values()].reduce((n, d) => n + d.workouts, 0) : 0;
  const activeDays = days?.size ?? 0;
  const selectedCol =
    selectedWeek && selectedWeek >= start && selectedWeek <= today
      ? Math.round((Date.parse(selectedWeek) - Date.parse(start)) / 864e5 / 7)
      : null;

  // Open on the most recent weeks, the way GitHub does on a narrow screen.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);

  // Keep the outlined week in view as the rankings step back through the weeks.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const mark = weekRef.current;
    if (!el || !mark) return;
    const left = mark.offsetLeft - 8;
    const right = mark.offsetLeft + mark.offsetWidth + 8;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
  }, [selectedCol]);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const date = (e.target as HTMLElement).dataset.date;
    if (date) setActive(date);
  };

  const readout = error
    ? "Couldn't load team activity."
    : active
      ? describe(active, days?.get(active))
      : days
        ? `${total} workout${total === 1 ? '' : 's'} in the last year`
        : 'Loading…';

  return (
    <figure className="heat" aria-label="Team activity">
      <figcaption className="heat-head">
        <span className="label">Team activity</span>
        <span className={`heat-readout ${error ? 'error' : ''}`}>{readout}</span>
      </figcaption>

      <div className="heat-body">
        <div className="heat-days" aria-hidden>
          {DAY_LABELS.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="heat-scroll" ref={scrollRef}>
          <div
            className="heat-grid"
            style={{ '--weeks': WEEKS } as CSSProperties}
            role="img"
            aria-label={`Team workouts per day over the last year: ${total} workouts on ${activeDays} days.`}
            onPointerOver={pick}
            onClick={pick}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          >
            {months.map((m) => (
              <span key={m.col} className="heat-month" style={{ gridColumn: m.col + 1 }}>
                {m.label}
              </span>
            ))}
            {cells.map((c) => {
              const d = days?.get(c.date);
              return (
                <span
                  key={c.date}
                  className={`heat-cell ${c.date === active ? 'is-active' : ''}`}
                  data-date={c.date}
                  data-level={level(d?.workouts ?? 0, max)}
                  style={{ gridColumn: c.col + 1, gridRow: c.row + 2 }}
                />
              );
            })}
            {selectedCol != null && (
              <span ref={weekRef} className="heat-week" style={{ gridColumn: selectedCol + 1 }} />
            )}
          </div>
        </div>
      </div>

      <div className="heat-legend" aria-hidden>
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className="heat-cell" data-level={l} />
        ))}
        <span>More</span>
      </div>
    </figure>
  );
}
