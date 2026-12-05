// All dates are local calendar days as "YYYY-MM-DD" strings.

const pad = (n: number) => String(n).padStart(2, '0');

export function todayISO(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return todayISO(d);
}

/** Monday of the week containing `iso`. */
export function weekStart(iso: string): string {
  const day = parse(iso).getDay(); // 0 = Sunday
  return addDays(iso, -((day + 6) % 7));
}

const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const weekdayMonthDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function formatWeek(start: string): string {
  return `${monthDay.format(parse(start))} – ${monthDay.format(parse(addDays(start, 6)))}`;
}

export function formatDay(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === addDays(today, -1)) return 'Yesterday';
  return weekdayMonthDay.format(parse(iso));
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatPace(durationMin: number, km: number): string {
  const secPerKm = Math.round((durationMin * 60) / km);
  return `${Math.floor(secPerKm / 60)}:${pad(secPerKm % 60)}`;
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short' });

/** "Dec", for heatmap column labels. */
export function formatMonth(iso: string): string {
  return monthShort.format(parse(iso));
}

const weekdayShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

/** "Thu" and 4, for date gutters. */
export function dayParts(iso: string): { weekday: string; day: number } {
  const d = parse(iso);
  return { weekday: weekdayShort.format(d), day: d.getDate() };
}
