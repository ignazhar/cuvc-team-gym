import type { Exercise, Unit } from '../api.ts';
import { KEYS, load, save } from './storage.ts';

export type Suggestion = { name: string; unit: Unit | null };

/**
 * A starter list for volleyball strength and conditioning, each with the unit it's
 * usually measured in. The team's own exercises are suggested ahead of these.
 */
const COMMON: [name: string, unit?: Unit][] = [
  ['Back squat', 'kg'],
  ['Deadlift', 'kg'],
  ['Bench press', 'kg'],
  ['Power clean', 'kg'],
  ['Box jumps', 'cm'],
  ['Plank', 's'],
  ['Front squat', 'kg'],
  ['Romanian deadlift', 'kg'],
  ['Trap bar deadlift', 'kg'],
  ['Hang clean', 'kg'],
  ['Clean and jerk', 'kg'],
  ['Snatch', 'kg'],
  ['Overhead press', 'kg'],
  ['Push press', 'kg'],
  ['Bulgarian split squat', 'kg'],
  ['Lunges', 'kg'],
  ['Step-ups', 'kg'],
  ['Hip thrust', 'kg'],
  ['Leg press', 'kg'],
  ['Calf raises', 'kg'],
  ['Barbell row', 'kg'],
  ['Lat pulldown', 'kg'],
  ['Bicep curls', 'kg'],
  ['Face pulls', 'kg'],
  ['Med ball slams', 'kg'],
  ['Med ball throws', 'kg'],
  ['Pull-ups'],
  ['Chin-ups'],
  ['Push-ups'],
  ['Dips'],
  ['Nordic curls'],
  ['Band external rotations'],
  ['Band pull-aparts'],
  ['Russian twists'],
  ['Dead bugs'],
  ['Side plank', 's'],
  ['Copenhagen plank', 's'],
  ['Wall sit', 's'],
  ['Vertical jump', 'cm'],
  ['Approach jumps'],
  ['Block jumps'],
  ['Broad jumps', 'cm'],
  ['Depth jumps'],
  ['Pogos'],
  ['Tuck jumps'],
  ['Skater jumps'],
  ['Run', 'km'],
  ['Sprints', 'm'],
  ['Shuttle runs'],
  ['Row', 'm'],
  ['Bike', 'min'],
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

/** "3 × 5 · 80 kg", "12 reps", "3 × 60 s", "5 km". */
export function formatFigures(e: Exercise): string {
  const amount = e.amount != null && e.unit ? `${e.amount} ${e.unit}` : '';
  if (e.sets && e.reps) return [`${e.sets} × ${e.reps}`, amount].filter(Boolean).join(' · ');
  if (e.reps) return [`${e.reps} rep${e.reps === 1 ? '' : 's'}`, amount].filter(Boolean).join(' · ');
  if (e.sets && amount) return `${e.sets} × ${amount}`;
  if (e.sets) return `${e.sets} set${e.sets === 1 ? '' : 's'}`;
  return amount;
}

/** An exercise as it's being typed: every field is the input's text. */
export type Draft = { id: string; name: string; sets: string; reps: string; amount: string; unit: Unit };

let seq = 0;
export const newDraft = (): Draft => ({
  id: `${Date.now().toString(36)}-${seq++}`,
  name: '',
  sets: '',
  reps: '',
  amount: '',
  unit: preferredWeight(),
});

/** A posted exercise back as a draft, for editing. */
export const toDraft = (e: Exercise): Draft => ({
  ...newDraft(),
  name: e.name,
  sets: e.sets ? String(e.sets) : '',
  reps: e.reps ? String(e.reps) : '',
  amount: e.amount ? String(e.amount) : '',
  ...(e.unit && { unit: e.unit }),
});

/** Keep only what a field can hold: whole numbers, or a decimal with one point. */
export function cleanCount(v: string, maxDigits: number): string {
  return v.replace(/\D/g, '').slice(0, maxDigits);
}
export function cleanAmount(v: string): string {
  const [whole = '', ...rest] = v.replace(',', '.').replace(/[^\d.]/g, '').split('.');
  return rest.length ? `${whole.slice(0, 6)}.${rest.join('').slice(0, 2)}` : whole.slice(0, 6);
}

const positive = (v: string) => (Number(v) > 0 ? Number(v) : null);

/** The drafts ready to post, or a message if one has numbers but no name. Blank rows are dropped. */
export function toExercises(drafts: Draft[]): Exercise[] | string {
  const out: Exercise[] = [];
  for (const d of drafts) {
    const name = d.name.trim();
    const sets = positive(d.sets);
    const reps = positive(d.reps);
    const amount = positive(d.amount);
    if (!name) {
      if (sets || reps || amount) return 'Name each exercise, or remove the one without a name';
      continue;
    }
    out.push({ name, sets, reps, amount, unit: amount ? d.unit : null });
  }
  return out;
}
