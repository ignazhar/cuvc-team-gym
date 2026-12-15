import { KEYS, load, save } from './lib/storage.ts';

export type WorkoutType = 'gym' | 'run' | 'other';

export const UNITS = ['kg', 'lbs', 'km', 'm', 'cm', 'min', 's'] as const;
export type Unit = (typeof UNITS)[number];

/** One line of an exercise: sets × reps at an amount. Any of them can be left out. */
export type SetLine = {
  sets: number | null;
  reps: number | null;
  /** Weight, distance, time or height, in the exercise's `unit`. */
  amount: number | null;
};

/** The first line sits on the exercise itself; `more` holds the rest when sets differ (40 kg, then 50 kg…). */
export type Exercise = SetLine & {
  name: string;
  unit: Unit | null;
  more: SetLine[];
};

export type Post = {
  id: string;
  name: string;
  nameKey: string;
  type: WorkoutType;
  date: string;
  durationMin: number;
  distanceKm: number | null;
  note: string;
  photoUrl: string | null;
  createdAt: string;
  exercises: Exercise[];
};

export type LeaderboardRow = {
  nameKey: string;
  name: string;
  workouts: number;
  activeDays: number;
  minutes: number;
  km: number;
  streak: number;
  bestStreak: number;
  /** Days this person trained, only for a bounded range (a week). */
  days?: string[];
};

export type Leaderboard = {
  rows: LeaderboardRow[];
  totals: { people: number; workouts: number; minutes: number; km: number };
};

export type ActivityDay = { date: string; workouts: number; people: number };

export type NewPost = {
  name: string;
  type: WorkoutType;
  date: string;
  durationMin: number;
  distanceKm?: number | null;
  note?: string;
  photo?: string | null; // JPEG data URL; when editing, left out keeps the photo and null removes it
  exercises?: Exercise[];
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const code = load<string>(KEYS.teamCode, '');
  if (code) headers.set('x-team-code', code);
  if (init.body) headers.set('content-type', 'application/json');

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const qs = (params: Record<string, string | number | undefined | null>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
};

const deleteTokens = () => load<Record<string, string>>(KEYS.deleteTokens, {});

export const api = {
  config: () => request<{ requiresCode: boolean }>('/api/config'),
  checkCode: () => request<{ ok: true }>('/api/auth-check'),
  names: () => request<{ names: string[] }>('/api/names'),

  posts: (opts: { before?: string | null; name?: string | null; limit?: number } = {}) =>
    request<{ posts: Post[]; nextBefore: string | null }>(`/api/posts${qs(opts)}`),

  async createPost(post: NewPost): Promise<Post> {
    const res = await request<{ post: Post; deleteToken: string }>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(post),
    });
    save(KEYS.deleteTokens, { ...deleteTokens(), [res.post.id]: res.deleteToken });
    return res.post;
  },

  /** Posts made on this device can be edited and deleted from it. */
  isMine: (id: string) => id in deleteTokens(),

  async updatePost(id: string, post: NewPost): Promise<Post> {
    const res = await request<{ post: Post }>(`/api/posts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'x-delete-token': deleteTokens()[id] ?? '' },
      body: JSON.stringify(post),
    });
    return res.post;
  },

  async deletePost(id: string): Promise<void> {
    const tokens = deleteTokens();
    await request<void>(`/api/posts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'x-delete-token': tokens[id] ?? '' },
    });
    delete tokens[id];
    save(KEYS.deleteTokens, tokens);
  },

  /** Exercise names the team has logged, most logged first, with their usual unit. */
  exercises: () => request<{ exercises: { name: string; unit: Unit | null }[] }>('/api/exercises'),

  leaderboard: (opts: { from?: string; to?: string; today: string }) =>
    request<Leaderboard>(`/api/leaderboard${qs(opts)}`),

  activity: (opts: { from: string; to: string }) =>
    request<{ days: ActivityDay[]; first: string | null }>(`/api/activity${qs(opts)}`),
};
