import { UNITS, type Exercise, type SetLine, type Unit } from '../api.ts';
import { KEYS, load, save } from './storage.ts';

export type Suggestion = { name: string; unit: Unit | null };

/**
 * A starter list for volleyball strength and conditioning, each with the unit it's
 * usually measured in. The team's own exercises are suggested ahead of these.
 */
const COMMON: [name: string, unit?: Unit][] = [
  ['Back squat', 'kg'],
  ['Squat', 'kg'],
  ['Deadlift', 'kg'],
  ['Bench press', 'kg'],
  ['DB bench press', 'kg'],
  ['Power clean', 'kg'],
  ['Box jumps', 'cm'],
  ['Plank', 's'],
  ['Plank with 20kg', 'min'],
  ['Front squat', 'kg'],
  ['Romanian deadlift', 'kg'],
  ['Trap bar deadlift', 'kg'],
  ['Hang clean', 'kg'],
  ['Clean and jerk', 'kg'],
  ['Snatch', 'kg'],
  ['Overhead press', 'kg'],
  ['Shoulder press', 'kg'],
  ['Seated shoulder press', 'kg'],
  ['Arnold shoulder press', 'kg'],
  ['Lateral raises', 'kg'],
  ['Seated lateral raise', 'kg'],
  ['Push press', 'kg'],
  ['Bulgarian split squat', 'kg'],
  ['Heel elevated goblet squat', 'kg'],
  ['Lunges', 'kg'],
  ['Step-ups', 'kg'],
  ['Patrick step down', 'kg'],
  ['Hip thrust', 'kg'],
  ['Leg press', 'kg'],
  ['Linear leg press', 'kg'],
  ['Leg extension', 'kg'],
  ['Single isometric leg extensions', 's'],
  ['Seated leg curl', 'kg'],
  ['Calf raises', 'kg'],
  ['Seated calf raise', 'kg'],
  ['Lever seated single leg calf raises', 'kg'],
  ['Barbell row', 'kg'],
  ['Lat pulldown', 'kg'],
  ['Seated cable row', 'kg'],
  ['Seated row', 'kg'],
  ['Dumbbell pullover', 'kg'],
  ['Bicep curls', 'kg'],
  ['Bicep curl', 'kg'],
  ['Cable curl', 'kg'],
  ['Cable one arm bicep curl', 'kg'],
  ['Cable triceps extension', 'kg'],
  ['Cable single arm tricep push down', 'kg'],
  ['Face pulls', 'kg'],
  ['Med ball slams', 'kg'],
  ['Med ball throws', 'kg'],
  ['Pull-ups'],
  ['Pull up'],
  ['Chin-ups'],
  ['Push-ups'],
  ['Decline push-ups'],
  ['Dips'],
  ['Nordic curls'],
  ['Band external rotations'],
  ['Band pull-aparts'],
  ['Russian twists'],
  ['Cable crunch', 'kg'],
  ['Dead bugs'],
  ['Side plank', 's'],
  ['Copenhagen plank', 's'],
  ['Wall sit', 's'],
  ['Single leg wall sit', 's'],
  ['Iso SS hold', 's'],
  ['Vertical jump', 'cm'],
  ['Approach jumps'],
  ['Block jumps'],
  ['Broad jumps', 'cm'],
  ['Depth jumps'],
  ['Pogos'],
  ['Tuck jumps'],
  ['Skater jumps'],
  ['Lateral hops'],
  ['Run', 'km'],
  ['Incline walk', 'min'],
  ['Sprints', 'm'],
  ['Shuttle runs'],
  ['Row', 'm'],
  ['Bike', 'min'],
  ['Bike (cardio)', 'min'],
  ['Skipping', 'min'],
  ['Swim', 'm'],
  ['Stretching', 'min'],
  ['Foam rolling', 'min'],
];

const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const commonUnit = new Map(COMMON.map(([name, unit]) => [key(name), unit ?? null]));

/** The team's exercises first (most logged first), then the starter list. */
export function mergeSuggestions(team: Suggestion[]): Suggestion[] {
  const seen = new Set(team.map((t) => key(t.name)));
  return [
    ...team.map((t) => ({ name: t.name, unit: t.unit ?? commonUnit.get(key(t.name)) ?? null })),
    ...COMMON.filter(([name]) => !seen.has(key(name))).map(([name, unit]) => ({ name, unit: unit ?? null })),
  ];
}

/** Names starting with what's typed first, then a word starting with it, then containing it. */
export function matchSuggestions(all: Suggestion[], typed: string, limit = 6): Suggestion[] {
  const q = key(typed);
  if (!q) return all.slice(0, limit);
  const tiers: Suggestion[][] = [[], [], []];
  for (const s of all) {
    const n = key(s.name);
    if (n === q) continue;
    if (n.startsWith(q)) tiers[0].push(s);
    else if (n.split(/[\s-]/).some((w) => w.startsWith(q))) tiers[1].push(s);
    else if (n.includes(q)) tiers[2].push(s);
  }
  return tiers.flat().slice(0, limit);
}

const WEIGHTS: Unit[] = ['kg', 'lbs'];

/** kg or lbs, whichever this person last picked. */
export const preferredWeight = (): Unit => (load<Unit>(KEYS.weightUnit, 'kg') === 'lbs' ? 'lbs' : 'kg');

export function rememberUnit(unit: Unit) {
  if (WEIGHTS.includes(unit)) save(KEYS.weightUnit, unit);
}

/** The unit to switch to when an exercise is picked; weights follow the person's kg/lbs. */
export function unitFor(s: Suggestion): Unit | null {
  if (!s.unit) return null;
  return WEIGHTS.includes(s.unit) ? preferredWeight() : s.unit;
}

/** What the amount field holds for a unit, used as its placeholder. */
export function amountWord(unit: Unit): string {
  if (unit === 'kg' || unit === 'lbs') return 'weight';
  if (unit === 'km' || unit === 'm') return 'distance';
  if (unit === 'cm') return 'height';
  return 'time';
}

/**
 * A line of an exercise in the feed's three columns: "3 sets", "5 ×", "80 kg".
 * A part the line doesn't have is ''. With no `lead` the figure takes its
 * column too ("8 reps"), and with no `sets` either it takes the whole row.
 */
export type FigureRow = { sets: string; lead: string; figure: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** An exercise's figures, a row per line that has any. */
export function figureRows(e: Exercise): FigureRow[] {
  const lines = [e, ...e.more].filter((l) => l.sets || l.reps || l.amount);
  return lines.map((l) => {
    // Each of several lines is a set, so one given only its reps is a single set.
    const sets = l.sets ?? (lines.length > 1 && l.reps ? 1 : null);
    const amount = l.amount != null && e.unit ? `${l.amount} ${e.unit}` : '';
    const lead = l.reps && amount ? `${l.reps} ×` : '';
    const figure = amount || (l.reps ? plural(l.reps, 'rep') : '');
    if (!sets) return { sets: '', lead, figure };
    return figure ? { sets: plural(sets, 'set'), lead, figure } : { sets: '', lead, figure: plural(sets, 'set') };
  });
}

/** A line as it's being typed: every field is the input's text. */
export type LineDraft = { id: string; sets: string; reps: string; amount: string };
/** An exercise as it's being typed. It always has at least one line. */
export type Draft = { id: string; name: string; unit: Unit; lines: LineDraft[] };

export const MAX_LINES = 12;

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${seq++}`;

export const newLine = (from: Partial<LineDraft> = {}): LineDraft => ({
  id: newId(),
  sets: '',
  reps: '',
  amount: '',
  ...from,
});

export const newDraft = (): Draft => ({ id: newId(), name: '', unit: preferredWeight(), lines: [newLine()] });

const lineDraft = (l: SetLine): LineDraft =>
  newLine({
    sets: l.sets ? String(l.sets) : '',
    reps: l.reps ? String(l.reps) : '',
    amount: l.amount ? String(l.amount) : '',
  });

/** A posted exercise back as a draft, for editing. */
export const toDraft = (e: Exercise): Draft => ({
  ...newDraft(),
  name: e.name,
  ...(e.unit && { unit: e.unit }),
  lines: [e, ...e.more].map(lineDraft),
});

/**
 * Drafts read back from this device's storage. Ones saved before an exercise
 * could have several lines kept their figures on the draft itself.
 */
export function restoreDrafts(stored: unknown): Draft[] {
  if (!Array.isArray(stored)) return [];
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const line = (l: Record<string, unknown>) =>
    newLine({ sets: text(l.sets), reps: text(l.reps), amount: text(l.amount), ...(text(l.id) && { id: text(l.id) }) });
  return stored
    .filter((d): d is Record<string, unknown> => d != null && typeof d === 'object')
    .map((d) => ({
      id: text(d.id) || newId(),
      name: text(d.name),
      unit: UNITS.includes(d.unit as Unit) ? (d.unit as Unit) : preferredWeight(),
      lines:
        Array.isArray(d.lines) && d.lines.length
          ? (d.lines as Record<string, unknown>[]).filter((l) => l != null && typeof l === 'object').map(line)
          : [line({ ...d, id: '' })],
    }));
}

/** Keep only what a field can hold: whole numbers, or a decimal with one point. */
export function cleanCount(v: string, maxDigits: number): string {
  return v.replace(/\D/g, '').slice(0, maxDigits);
}
export function cleanAmount(v: string): string {
  const [whole = '', ...rest] = v.replace(',', '.').replace(/[^\d.]/g, '').split('.');
  return rest.length ? `${whole.slice(0, 6)}.${rest.join('').slice(0, 2)}` : whole.slice(0, 6);
}

const positive = (v: string) => (Number(v) > 0 ? Number(v) : null);

/** The drafts ready to post, or a message if one has numbers but no name. Blank rows and lines are dropped. */
export function toExercises(drafts: Draft[]): Exercise[] | string {
  const out: Exercise[] = [];
  for (const d of drafts) {
    const name = d.name.trim();
    const [first = { sets: null, reps: null, amount: null }, ...more] = d.lines
      .map((l): SetLine => ({ sets: positive(l.sets), reps: positive(l.reps), amount: positive(l.amount) }))
      .filter((l) => l.sets || l.reps || l.amount);
    const hasFigures = first.sets || first.reps || first.amount;
    if (!name) {
      if (hasFigures) return 'Name each exercise, or remove the one without a name';
      continue;
    }
    const hasAmount = first.amount != null || more.some((l) => l.amount != null);
    out.push({ name, ...first, unit: hasAmount ? d.unit : null, more });
  }
  return out;
}
