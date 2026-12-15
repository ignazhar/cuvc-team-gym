// localStorage can throw (private mode, blocked storage), so every access is guarded.

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** False when the browser wouldn't keep it (storage blocked or full). */
export function save(key: string, value: unknown): boolean {
  try {
    if (value === undefined || value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const KEYS = {
  name: 'tg.name',
  teamCode: 'tg.teamCode',
  timer: 'tg.timer',
  draft: 'tg.draft', // the workout being logged, until it's posted or discarded
  draftPhoto: 'tg.draftPhoto', // its photo, a JPEG data URL
  deleteTokens: 'tg.deleteTokens', // { [postId]: token } for posts made on this device
  weightUnit: 'tg.weightUnit', // kg or lbs, whichever this person last picked
  theme: 'tg.theme2', // replaces 'tg.theme' and 'tg.look' before it, so everyone starts on the new default
} as const;
