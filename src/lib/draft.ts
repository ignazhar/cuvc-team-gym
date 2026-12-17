import { WORKOUT_TYPES, type WorkoutType } from '../api.ts';
import { todayISO } from './dates.ts';
import { restoreDrafts, type Draft } from './exercises.ts';
import { KEYS, load, save } from './storage.ts';

/**
 * The workout being logged, kept on this device until it's posted or discarded,
 * so a reload or a phone that drops the tab brings it back as it was. Every
 * field is the form input's text.
 */
export type WorkoutDraft = {
  name: string;
  type: WorkoutType;
  date: string;
  minutes: string;
  km: string;
  exercises: Draft[];
  note: string;
  /** The form was on screen when this was saved, so it reopens on the next load. */
  open: boolean;
};

export const blankDraft = (): WorkoutDraft => ({
  name: load<string>(KEYS.name, ''),
  type: 'gym',
  date: todayISO(),
  minutes: '',
  km: '',
  exercises: [],
  note: '',
  open: true,
});

export function loadDraft(): WorkoutDraft | null {
  const d = load<Partial<WorkoutDraft> | null>(KEYS.draft, null);
  if (!d || typeof d !== 'object') return null;
  const blank = blankDraft();
  const text = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
  return {
    name: text(d.name) || blank.name,
    type: WORKOUT_TYPES.find((t) => t === d.type) ?? blank.type,
    date: /^\d{4}-\d{2}-\d{2}$/.test(text(d.date)) ? text(d.date) : blank.date,
    minutes: text(d.minutes),
    km: text(d.km),
    exercises: restoreDrafts(d.exercises),
    note: text(d.note),
    open: d.open === true,
  };
}

export const saveDraft = (d: WorkoutDraft) => save(KEYS.draft, d);

// The photo is stored apart from the fields, so typing doesn't rewrite it.
export const loadDraftPhoto = () => load<string | null>(KEYS.draftPhoto, null);
export const saveDraftPhoto = (photo: string | null) => save(KEYS.draftPhoto, photo);

export function clearDraft() {
  save(KEYS.draft, null);
  save(KEYS.draftPhoto, null);
}

/** Nothing worth keeping: no figures, exercises, note or photo. */
export function isBlank(d: WorkoutDraft, photo: string | null): boolean {
  return (
    !d.minutes &&
    !d.km &&
    !d.note.trim() &&
    !photo &&
    d.exercises.every((e) => !e.name.trim() && e.lines.every((l) => !l.sets && !l.reps && !l.amount))
  );
}
