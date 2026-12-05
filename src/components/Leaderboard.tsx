import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { api, type Leaderboard as Board, type LeaderboardRow } from '../api.ts';
import { addDays, dayParts, formatMinutes, formatWeek, todayISO, weekStart } from '../lib/dates.ts';
import { Heatmap } from './Heatmap.tsx';
import { initials, Segmented, State } from './ui.tsx';

type Period = 'week' | 'all';
type Metric = 'workouts' | 'minutes' | 'km';

const METRICS: { value: Metric; label: string }[] = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'minutes', label: 'Time' },
  { value: 'km', label: 'Run km' },
];

function metricValue(r: LeaderboardRow, m: Metric): string {
  if (m === 'minutes') return formatMinutes(r.minutes);
  if (m === 'km') return `${r.km} km`;
  return String(r.workouts);
}

// Ties on the chosen metric fall back to the others so ordering is stable.
function compare(m: Metric) {
  const order: Metric[] = [m, ...(['workouts', 'minutes', 'km'] as const).filter((x) => x !== m)];
  return (a: LeaderboardRow, b: LeaderboardRow) => {
    for (const k of order) if (b[k] !== a[k]) return b[k] - a[k];
    return a.name.localeCompare(b.name);
  };
}

const MEDALS = ['Gold', 'Silver', 'Bronze'] as const;

/** A medal on a ribbon for the top three. Fixed metal colours, so it reads the same in every look. */
function Medal({ place }: { place: number }) {
  const name = MEDALS[place - 1];
  return (
    <svg className={`medal medal-${name.toLowerCase()}`} viewBox="0 0 20 24" role="img" aria-label={`${name} medal`}>
      <path className="medal-strap medal-strap-back" d="M16.5 0h-5l-4 10h5z" />
      <path className="medal-strap" d="M3.5 0h5l4 10h-5z" />
      <circle className="medal-disc" cx="10" cy="15.5" r="7.25" />
      <circle className="medal-ring" cx="10" cy="15.5" r="4.6" />
    </svg>
  );
}

/** Seven dots, Monday to Sunday: which days of the week this person trained. */
function DayDots({ week, days, today }: { week: string; days: string[]; today: string }) {
  const trained = new Set(days);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const names = dates.filter((d) => trained.has(d)).map((d) => dayParts(d).weekday);
  return (
    <span className="board-days" role="img" aria-label={`Trained ${names.join(', ')}`}>
      {dates.map((d) => (
        <span
          key={d}
          className="board-day"
          data-on={trained.has(d) || undefined}
          data-today={d === today || undefined}
          data-future={d > today || undefined}
        />
      ))}
    </span>
  );
}

export function Leaderboard({
  refreshKey,
  onPerson,
}: {
  refreshKey: number;
  onPerson: (p: { key: string; name: string }) => void;
}) {
  const today = todayISO();
  const thisWeek = weekStart(today);
  const [period, setPeriod] = useState<Period>('week');
  const [week, setWeek] = useState(thisWeek);
  const [metric, setMetric] = useState<Metric>('workouts');
  const [board, setBoard] = useState<Board | null>(null);
  // The week the loaded board is for, so day dots never pair one week's days with another's dates.
  const [boardWeek, setBoardWeek] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError('');
    const range = period === 'week' ? { from: week, to: addDays(week, 6) } : {};
    api.leaderboard({ ...range, today }).then(
      (b) => {
        if (cancelled) return;
        setBoard(b);
        setBoardWeek(period === 'week' ? week : null);
      },
      (e) => !cancelled && setError((e as Error).message),
    );
    return () => {
      cancelled = true;
    };
  }, [period, week, today, refreshKey, attempt]);

  const rows = useMemo(() => (board ? [...board.rows].sort(compare(metric)) : []), [board, metric]);
  const visible = metric === 'km' ? rows.filter((r) => r.km > 0) : rows;
  // Each row's value as a share of the leader's, for looks that draw bars.
  const top = Math.max(0, ...visible.map((r) => r[metric]));
  const share = (r: LeaderboardRow) => (top > 0 ? r[metric] / top : 0);

  const emptyTitle =
    metric === 'km'
      ? 'No runs with a distance yet.'
      : period === 'all'
        ? 'No workouts logged yet.'
        : week === thisWeek
          ? 'Nobody has logged a workout this week.'
          : 'No workouts that week.';

  return (
    <section className="mt-4 space-y-4" aria-label="Rankings">
      <Heatmap
        today={today}
        refreshKey={refreshKey}
        selectedWeek={period === 'week' ? week : null}
        onWeek={(monday) => {
          setPeriod('week');
          setWeek(monday);
        }}
      />

      <Segmented
        label="Period"
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: 'Weekly' },
          { value: 'all', label: 'All time' },
        ]}
      />

      {period === 'week' && (
        <div className="week-nav">
          <button type="button" className="btn btn-ghost" onClick={() => setWeek(addDays(week, -7))}>
            ← Prev
          </button>
          <div className="week-label">
            <div className="num font-semibold">{formatWeek(week)}</div>
            <div className="label">
              {week === thisWeek ? 'This week' : week === addDays(thisWeek, -7) ? 'Last week' : ' '}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost disabled:invisible"
            onClick={() => setWeek(addDays(week, 7))}
            disabled={week >= thisWeek}
          >
            Next →
          </button>
        </div>
      )}

      {board && (
        <div className="totals">
          <div className="totals-item">
            <div className="totals-value">{board.totals.workouts}</div>
            <div className="label">Workouts</div>
          </div>
          <div className="totals-item">
            <div className="totals-value">{formatMinutes(board.totals.minutes)}</div>
            <div className="label">Time</div>
          </div>
          <div className="totals-item">
            <div className="totals-value">{board.totals.km}</div>
            <div className="label">Run km</div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <span className="label mr-1">Rank by</span>
        {METRICS.map((m) => (
          <button
            key={m.value}
            type="button"
            className="chip"
            aria-pressed={metric === m.value}
            onClick={() => setMetric(m.value)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {error && (
        <State kind="error" title="Couldn't load the rankings." onRetry={() => setAttempt((n) => n + 1)}>
          {error}
        </State>
      )}
      {!board && !error && <State kind="loading" title="Adding it all up…" />}

      <ol className="board" data-metric={metric}>
        {visible.length > 0 && (
          <li className="board-head" aria-hidden>
            <span className="col col-workouts">Workouts</span>
            <span className="col col-minutes">Time</span>
            <span className="col col-km">Km</span>
          </li>
        )}
        {visible.map((r, i) => (
          <li key={r.nameKey}>
            <button
              type="button"
              onClick={() => onPerson({ key: r.nameKey, name: r.name })}
              className={`board-row ${i === 0 ? 'first' : ''}`}
              style={{ '--share': share(r), '--i': i } as CSSProperties}
            >
              <span className="pos">{i + 1}</span>
              <span className="avatar" aria-hidden>
                {initials(r.name)}
              </span>
              <span className="board-main">
                <span className="board-name">
                  <span className="board-name-text">{r.name}</span>
                  {i < 3 && <Medal place={i + 1} />}
                </span>
                <span className="board-sub">
                  {r.workouts} workout{r.workouts === 1 ? '' : 's'} · {formatMinutes(r.minutes)}
                  {r.km > 0 && ` · ${r.km} km`}
                </span>
                {boardWeek === week && r.days && <DayDots week={week} days={r.days} today={today} />}
              </span>
              <span className="leader" aria-hidden />
              {r.streak > 1 && (
                <span className="streak">{r.streak}-day streak</span>
              )}
              <span className="board-value">{metricValue(r, metric)}</span>
              <span className="board-cols">
                <span className="col col-workouts">{r.workouts}</span>
                <span className="col col-minutes">{formatMinutes(r.minutes)}</span>
                <span className="col col-km">{r.km || '–'}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {board && !error && visible.length === 0 && <State kind="empty" title={emptyTitle} />}
    </section>
  );
}
