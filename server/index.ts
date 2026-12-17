import express, { type NextFunction, type Request, type Response } from 'express';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  nameKey,
  openDb,
  UNITS,
  WORKOUT_TYPES,
  type ExerciseRow,
  type PostRow,
  type Unit,
  type WorkoutType,
} from './db.ts';
import {
  cleanName,
  cleanText,
  clientIp,
  rateLimit,
  safeEqual,
  securityHeaders,
  teamCookie,
} from './security.ts';
import { addDays, bestStreak, currentStreak, isIsoDate } from './stats.ts';

// API_PORT wins so the dev server's PORT (meant for Vite) doesn't leak in; hosts set PORT.
const PORT = Number(process.env.API_PORT ?? process.env.PORT ?? 3001);
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DIST_DIR = path.resolve('dist');
// Optional shared password. When set, every API call must send it in `x-team-code`.
const TEAM_CODE = process.env.TEAM_CODE?.trim() ?? '';

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_BACKDATE_DAYS = 31;
const MAX_EXERCISES = 30;
const MAX_LINES = 12; // per exercise
const LINK_CODE_MS = 10 * 60_000;

mkdirSync(UPLOAD_DIR, { recursive: true });
const db = openDb(path.join(DATA_DIR, 'team-gym.db'));
const photoCookie = TEAM_CODE ? teamCookie(DATA_DIR, TEAM_CODE) : null;

// Per IP. Generous, since a whole team can share one wifi address after training.
const wrongCodes = rateLimit(20, 15 * 60_000);
const newPosts = rateLimit(60, 60 * 60_000);
const newLinkCodes = rateLimit(30, 15 * 60_000);
const wrongLinkCodes = rateLimit(10, 15 * 60_000);

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function query(req: Request, key: string): string | undefined {
  const v = req.query[key];
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function requireTeam(req: Request, _res: Response, next: NextFunction) {
  if (!TEAM_CODE) return next();
  // Lock out guessing: after too many wrong codes, even the right one waits.
  const ip = clientIp(req);
  const wait = wrongCodes.blockedFor(ip);
  if (wait) return next(new HttpError(429, `Too many wrong codes. Try again in ${Math.ceil(wait / 60)} min.`));
  const code = req.get('x-team-code') ?? '';
  if (safeEqual(code, TEAM_CODE)) return next();
  // A phone that has no code yet isn't guessing; only wrong codes count.
  if (code) wrongCodes.hit(ip);
  next(new HttpError(401, 'Wrong team code'));
}

/** Sets × reps at an amount. An exercise has one, plus `more` when its sets differ. */
type SetLine = { sets: number | null; reps: number | null; amount: number | null };
type Exercise = SetLine & { name: string; unit: Unit | null; more: SetLine[] };

function storedLines(json: string | null): SetLine[] {
  if (!json) return [];
  try {
    return (JSON.parse(json) as (number | null)[][]).map(([sets = null, reps = null, amount = null]) => ({
      sets,
      reps,
      amount,
    }));
  } catch {
    return [];
  }
}

const DEVICE_KEY = /^[A-Za-z0-9_-]{24,64}$/;

/**
 * The person behind the calling device, which sends its secret key in `x-device-key`.
 * With `create`, a device seen for the first time becomes a new person. Null when the
 * device sent no key (an app loaded before keys existed).
 */
function ownerOf(req: Request, create = false): string | null {
  const key = req.get('x-device-key') ?? '';
  if (!DEVICE_KEY.test(key)) return null;
  const hash = createHash('sha256').update(key).digest('base64url');
  const known = stmt.deviceOwner.get(hash) as { owner: string } | undefined;
  if (known) return known.owner;
  if (!create) return null;
  const owner = randomUUID();
  stmt.addDevice.run(hash, owner, new Date().toISOString());
  return owner;
}

/** As `ownerOf`, for calls that make no sense without a device. */
function requireOwner(req: Request): string {
  const owner = ownerOf(req, true);
  if (!owner) throw new HttpError(400, 'Reload the app and try again');
  return owner;
}

/** `owner` is the person asking, so the app knows which posts to offer Edit on. */
function toPublic(row: PostRow, exercises: ExerciseRow[] = [], owner: string | null = null) {
  return {
    id: row.id,
    name: row.name,
    nameKey: row.name_key,
    type: row.type,
    date: row.date,
    durationMin: row.duration_min,
    distanceKm: row.distance_km,
    note: row.note,
    photoUrl: row.photo ? `/uploads/${row.photo}` : null,
    createdAt: row.created_at,
    mine: owner != null && row.owner === owner,
    exercises: exercises.map(
      (e): Exercise => ({
        name: e.name,
        sets: e.sets,
        reps: e.reps,
        amount: e.amount,
        unit: e.unit,
        more: storedLines(e.more),
      }),
    ),
  };
}

/** A whole number in [min, max], or null when left empty. */
function optionalInt(v: unknown, min: number, max: number, what: string): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${what} must be between ${min} and ${max}`);
  return n;
}

function parseLine(raw: unknown, name: string): SetLine {
  const l = (raw ?? {}) as Record<string, unknown>;
  const sets = optionalInt(l.sets, 1, 99, 'Sets');
  const reps = optionalInt(l.reps, 1, 999, 'Reps');
  let amount: number | null = null;
  if (l.amount != null && l.amount !== '') {
    const a = Number(l.amount);
    if (!Number.isFinite(a) || a <= 0 || a > 100_000) throw new HttpError(400, `Check the amount for ${name}`);
    amount = Math.round(a * 100) / 100;
  }
  return { sets, reps, amount };
}

function parseExercises(v: unknown): Exercise[] {
  if (v == null) return [];
  if (!Array.isArray(v)) throw new HttpError(400, 'Invalid exercises');
  if (v.length > MAX_EXERCISES) throw new HttpError(400, `Up to ${MAX_EXERCISES} exercises per workout`);
  return v.map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    const name = typeof e.name === 'string' ? cleanName(e.name) : '';
    if (!name || name.length > 60) throw new HttpError(400, 'Each exercise needs a name (max 60 characters)');
    if (e.more != null && !Array.isArray(e.more)) throw new HttpError(400, 'Invalid exercises');
    const more = (e.more as unknown[] | undefined) ?? [];
    if (more.length >= MAX_LINES) throw new HttpError(400, `Up to ${MAX_LINES} lines for ${name}`);
    // Empty lines are dropped, so the first one kept is the exercise's own.
    const [first = { sets: null, reps: null, amount: null }, ...rest] = [e, ...more]
      .map((l) => parseLine(l, name))
      .filter((l) => l.sets != null || l.reps != null || l.amount != null);
    let unit: Unit | null = null;
    if (first.amount != null || rest.some((l) => l.amount != null)) {
      if (!UNITS.includes(e.unit as Unit)) throw new HttpError(400, `Pick a unit for ${name}`);
      unit = e.unit as Unit;
    }
    return { name, ...first, unit, more: rest };
  });
}

/** Exercises for a page of posts, keyed by post id, in their logged order. */
function exercisesFor(postIds: string[]): Map<string, ExerciseRow[]> {
  const byPost = new Map<string, ExerciseRow[]>();
  if (!postIds.length) return byPost;
  const rows = db
    .prepare(
      `SELECT * FROM exercises WHERE post_id IN (${postIds.map(() => '?').join(',')}) ORDER BY post_id, position`,
    )
    .all(...postIds) as ExerciseRow[];
  for (const r of rows) {
    let list = byPost.get(r.post_id);
    if (!list) byPost.set(r.post_id, (list = []));
    list.push(r);
  }
  return byPost;
}

type Workout = {
  name: string;
  type: WorkoutType;
  date: string;
  durationMin: number;
  distanceKm: number | null;
  note: string;
  exercises: Exercise[];
};

/** Everything a person fills in for a workout, checked. `keptDate` is an edited post's date, allowed as is. */
function parseWorkout(body: unknown, keptDate?: string): Workout {
  const b = (body ?? {}) as Record<string, unknown>;

  const name = typeof b.name === 'string' ? cleanName(b.name) : '';
  if (!name || name.length > 40) throw new HttpError(400, 'Enter your name (max 40 characters)');

  if (!WORKOUT_TYPES.includes(b.type as WorkoutType)) throw new HttpError(400, 'Pick gym, run, volleyball or other');
  const type = b.type as WorkoutType;

  if (!isIsoDate(b.date)) throw new HttpError(400, 'Invalid date');
  const date = b.date;
  if (date !== keptDate) {
    const serverToday = new Date().toISOString().slice(0, 10);
    // +1 day of slack because the poster's local date can be ahead of UTC.
    if (date > addDays(serverToday, 1)) throw new HttpError(400, "Can't log a workout in the future");
    if (date < addDays(serverToday, -MAX_BACKDATE_DAYS)) {
      throw new HttpError(400, `Workouts can only be logged up to ${MAX_BACKDATE_DAYS} days back`);
    }
  }

  const durationMin = Number(b.durationMin);
  if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) {
    throw new HttpError(400, 'Duration must be between 1 and 600 minutes');
  }

  let distanceKm: number | null = null;
  if (type === 'run' && b.distanceKm != null && b.distanceKm !== '') {
    const d = Number(b.distanceKm);
    if (!Number.isFinite(d) || d <= 0 || d > 200) throw new HttpError(400, 'Distance must be between 0 and 200 km');
    distanceKm = Math.round(d * 100) / 100;
  }

  const note = typeof b.note === 'string' ? cleanText(b.note).trim().slice(0, 500) : '';
  return { name, type, date, durationMin, distanceKm, note, exercises: parseExercises(b.exercises) };
}

/**
 * A post the caller may change: one that belongs to the person behind this device. Posts
 * older than device keys are still opened by the token posting handed out, sent back in
 * `x-delete-token`, until the device claims them (see /api/claim).
 */
function ownPost(req: Request, action: 'edit' | 'delete'): PostRow {
  const row = stmt.byId.get(String(req.params.id)) as PostRow | undefined;
  if (!row) throw new HttpError(404, 'Post not found');
  const owner = ownerOf(req);
  const owned = owner != null && row.owner === owner;
  if (!owned && !safeEqual(req.get('x-delete-token') ?? '', row.delete_token)) {
    throw new HttpError(403, `You can only ${action} your own posts`);
  }
  return row;
}

/**
 * The client resizes photos to JPEG before upload (which also strips EXIF/GPS).
 * Photos are cached as immutable, so a replaced photo needs a new `base` name.
 */
function savePhoto(dataUrl: unknown, base: string): string {
  const match = typeof dataUrl === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new HttpError(400, 'Photo must be a JPEG image');
  const buf = Buffer.from(match[1], 'base64');
  if (buf.length > MAX_PHOTO_BYTES) throw new HttpError(413, 'Photo is too large');
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new HttpError(400, 'Photo must be a JPEG image');
  const file = `${base}.jpg`;
  writeFileSync(path.join(UPLOAD_DIR, file), buf);
  return file;
}

function insertExercises(postId: string, exercises: Exercise[]) {
  exercises.forEach((e, i) => {
    stmt.insertExercise.run(
      postId, i, e.name, nameKey(e.name), e.sets, e.reps, e.amount, e.unit,
      e.more.length ? JSON.stringify(e.more.map((l) => [l.sets, l.reps, l.amount])) : null,
    );
    stmt.rememberExercise.run(nameKey(e.name), e.name, e.unit);
  });
}

function removePhoto(file: string | null) {
  if (!file) return;
  try {
    unlinkSync(path.join(UPLOAD_DIR, file));
  } catch {
    // already gone
  }
}

const stmt = {
  insert: db.prepare(
    `INSERT INTO posts (id, name, name_key, type, date, duration_min, distance_km, note, photo, delete_token, created_at, owner)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ),
  deviceOwner: db.prepare('SELECT owner FROM devices WHERE key_hash = ?'),
  addDevice: db.prepare('INSERT INTO devices (key_hash, owner, created_at) VALUES (?, ?, ?)'),
  setOwner: db.prepare('UPDATE posts SET owner = ? WHERE id = ?'),
  latestName: db.prepare('SELECT name FROM posts WHERE owner = ? ORDER BY created_at DESC LIMIT 1'),
  expireLinkCodes: db.prepare('DELETE FROM link_codes WHERE expires_at <= ? OR owner = ?'),
  addLinkCode: db.prepare('INSERT OR IGNORE INTO link_codes (code, owner, expires_at) VALUES (?, ?, ?)'),
  linkCode: db.prepare('SELECT owner FROM link_codes WHERE code = ? AND expires_at > ?'),
  dropLinkCode: db.prepare('DELETE FROM link_codes WHERE code = ?'),
  // Linking: everything one person had becomes the other's.
  mergePosts: db.prepare('UPDATE posts SET owner = ? WHERE owner = ?'),
  mergeDevices: db.prepare('UPDATE devices SET owner = ? WHERE owner = ?'),
  mergeLinkCodes: db.prepare('UPDATE link_codes SET owner = ? WHERE owner = ?'),
  byId: db.prepare('SELECT * FROM posts WHERE id = ?'),
  update: db.prepare(
    `UPDATE posts SET name = ?, name_key = ?, type = ?, date = ?, duration_min = ?, distance_km = ?, note = ?, photo = ?
     WHERE id = ?`,
  ),
  deleteExercises: db.prepare('DELETE FROM exercises WHERE post_id = ?'),
  insertExercise: db.prepare(
    `INSERT INTO exercises (post_id, position, name, name_key, sets, reps, amount, unit, more)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ),
  rememberExercise: db.prepare(
    `INSERT INTO exercise_names (name_key, name, unit) VALUES (?, ?, ?)
     ON CONFLICT (name_key) DO UPDATE SET name = excluded.name, unit = COALESCE(excluded.unit, unit)`,
  ),
  // Every exercise the team has ever logged, most logged first, each with its most used
  // spelling (capitalised wins a tie) and unit, so the picker can suggest "Back squat" in kg.
  // Ones no longer in any post come last, as they were last logged.
  exerciseNames: db.prepare(
    `WITH spellings AS (
       SELECT name_key, name,
              ROW_NUMBER() OVER (
                PARTITION BY name_key ORDER BY COUNT(*) DESC, name = lower(name), MAX(rowid) DESC
              ) AS rn
       FROM exercises GROUP BY name_key, name
     ),
     units AS (
       SELECT name_key, unit, ROW_NUMBER() OVER (PARTITION BY name_key ORDER BY COUNT(*) DESC, MAX(rowid) DESC) AS rn
       FROM exercises WHERE unit IS NOT NULL GROUP BY name_key, unit
     )
     SELECT COALESCE(s.name, k.name) AS name, COALESCE(u.unit, k.unit) AS unit
     FROM exercise_names k
     LEFT JOIN (SELECT name_key, COUNT(*) AS n FROM exercises GROUP BY name_key) t ON t.name_key = k.name_key
     LEFT JOIN spellings s ON s.name_key = k.name_key AND s.rn = 1
     LEFT JOIN units u ON u.name_key = k.name_key AND u.rn = 1
     ORDER BY COALESCE(t.n, 0) DESC, COALESCE(s.name, k.name) COLLATE NOCASE
     LIMIT 1000`,
  ),
  delete: db.prepare('DELETE FROM posts WHERE id = ?'),
  // Each person is shown with the spelling they use most ("Sam K" over a one-off "sam k");
  // ties go to the most recent.
  displayNames: db.prepare(
    `SELECT name_key, name FROM (
       SELECT name_key, name,
              ROW_NUMBER() OVER (PARTITION BY name_key ORDER BY COUNT(*) DESC, MAX(created_at) DESC) AS rn
       FROM posts GROUP BY name_key, name
     )
     WHERE rn = 1
     ORDER BY name COLLATE NOCASE`,
  ),
  totals: db.prepare(
    `SELECT name_key,
            COUNT(*)                     AS workouts,
            COUNT(DISTINCT date)         AS active_days,
            SUM(duration_min)            AS minutes,
            COALESCE(SUM(distance_km),0) AS km
     FROM posts WHERE date >= ? AND date <= ?
     GROUP BY name_key`,
  ),
  allDates: db.prepare('SELECT DISTINCT name_key, date FROM posts'),
  activity: db.prepare(
    `SELECT date, COUNT(*) AS workouts, COUNT(DISTINCT name_key) AS people
     FROM posts WHERE date >= ? AND date <= ?
     GROUP BY date ORDER BY date`,
  ),
  firstDate: db.prepare('SELECT MIN(date) AS date FROM posts'),
};

const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);
// A 4 MB photo is ~5.4 MB as base64.
app.use(express.json({ limit: '6mb' }));

app.get('/api/config', (_req, res) => {
  res.json({ requiresCode: TEAM_CODE !== '' });
});

// The app calls this on every load, which keeps the photo cookie fresh.
app.get('/api/auth-check', requireTeam, (_req, res) => {
  photoCookie?.set(res);
  res.json({ ok: true });
});

// The name this person last posted under, so a newly linked device knows who it is.
app.get('/api/me', requireTeam, (req, res) => {
  const owner = ownerOf(req);
  const row = owner ? (stmt.latestName.get(owner) as { name: string } | undefined) : undefined;
  res.json({ name: row?.name ?? null });
});

app.get('/api/names', requireTeam, (_req, res) => {
  const rows = stmt.displayNames.all() as { name: string }[];
  res.json({ names: rows.map((r) => r.name) });
});

app.get('/api/posts', requireTeam, (req, res) => {
  const limit = Math.min(Math.max(Number(query(req, 'limit')) || 20, 1), 50);
  const before = query(req, 'before');
  const who = query(req, 'name');

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (before) {
    where.push('created_at < ?');
    params.push(before);
  }
  if (who) {
    where.push('name_key = ?');
    params.push(nameKey(who));
  }
  const sql = `SELECT * FROM posts ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
               ORDER BY created_at DESC, id DESC LIMIT ?`;
  const rows = db.prepare(sql).all(...params, limit) as PostRow[];
  const exercises = exercisesFor(rows.map((r) => r.id));
  const owner = ownerOf(req);
  res.json({
    posts: rows.map((r) => toPublic(r, exercises.get(r.id), owner)),
    nextBefore: rows.length === limit ? rows[rows.length - 1].created_at : null,
  });
});

app.post('/api/posts', requireTeam, (req, res) => {
  const wait = newPosts.blockedFor(clientIp(req));
  if (wait) throw new HttpError(429, `Too many posts. Try again in ${Math.ceil(wait / 60)} min.`);

  const b = (req.body ?? {}) as Record<string, unknown>;
  const w = parseWorkout(b);

  newPosts.hit(clientIp(req));
  const id = randomUUID();
  const deleteToken = randomBytes(18).toString('base64url');
  const photo = b.photo ? savePhoto(b.photo, id) : null;
  const createdAt = new Date().toISOString();
  const owner = ownerOf(req, true);

  db.exec('BEGIN');
  try {
    stmt.insert.run(
      id, w.name, nameKey(w.name), w.type, w.date, w.durationMin, w.distanceKm, w.note, photo, deleteToken, createdAt,
      owner,
    );
    insertExercises(id, w.exercises);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    removePhoto(photo);
    throw err;
  }

  const row = stmt.byId.get(id) as PostRow;
  res.status(201).json({ post: toPublic(row, exercisesFor([id]).get(id), owner), deleteToken });
});

// A device hands in the tokens of posts it made before devices had keys, and they become
// its person's posts like any other.
app.post('/api/claim', requireTeam, (req, res) => {
  const owner = requireOwner(req);
  const tokens = (req.body as { tokens?: unknown } | undefined)?.tokens;
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) throw new HttpError(400, 'Invalid tokens');
  let claimed = 0;
  for (const [id, token] of Object.entries(tokens).slice(0, 2000)) {
    const row = stmt.byId.get(id) as PostRow | undefined;
    if (!row || typeof token !== 'string' || !safeEqual(token, row.delete_token)) continue;
    stmt.setOwner.run(owner, id);
    claimed++;
  }
  res.json({ claimed });
});

// Linking two devices: one asks for a short code, the other types it in within ten
// minutes, and from then on they are the same person. Each code works once.
app.post('/api/link', requireTeam, (req, res) => {
  const ip = clientIp(req);
  const wait = newLinkCodes.blockedFor(ip);
  if (wait) throw new HttpError(429, `Too many codes. Try again in ${Math.ceil(wait / 60)} min.`);
  newLinkCodes.hit(ip);

  const owner = requireOwner(req);
  const now = Date.now();
  stmt.expireLinkCodes.run(new Date(now).toISOString(), owner);
  const expiresAt = new Date(now + LINK_CODE_MS).toISOString();
  for (let tries = 0; tries < 5; tries++) {
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    if (stmt.addLinkCode.run(code, owner, expiresAt).changes) {
      res.status(201).json({ code, expiresAt });
      return;
    }
  }
  throw new HttpError(503, 'Try again');
});

app.post('/api/link/redeem', requireTeam, (req, res) => {
  const ip = clientIp(req);
  const wait = wrongLinkCodes.blockedFor(ip);
  if (wait) throw new HttpError(429, `Too many wrong codes. Try again in ${Math.ceil(wait / 60)} min.`);

  const me = requireOwner(req);
  const raw = (req.body as { code?: unknown } | undefined)?.code;
  const code = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  const found = stmt.linkCode.get(code, new Date().toISOString()) as { owner: string } | undefined;
  if (!found) {
    wrongLinkCodes.hit(ip);
    throw new HttpError(400, 'That code is not right, or it has expired');
  }

  db.exec('BEGIN');
  try {
    if (found.owner !== me) {
      stmt.mergePosts.run(found.owner, me);
      stmt.mergeDevices.run(found.owner, me);
      stmt.mergeLinkCodes.run(found.owner, me);
    }
    stmt.dropLinkCode.run(code);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json({ ok: true });
});

// Replaces the whole workout. `photo` left out keeps the current one; null removes it.
// The post keeps its place in the feed (created_at doesn't change).
app.put('/api/posts/:id', requireTeam, (req, res) => {
  const row = ownPost(req, 'edit');
  const b = (req.body ?? {}) as Record<string, unknown>;
  const w = parseWorkout(b, row.date);

  let photo = row.photo;
  if ('photo' in b) photo = b.photo ? savePhoto(b.photo, `${row.id}-${randomBytes(4).toString('hex')}`) : null;

  db.exec('BEGIN');
  try {
    stmt.update.run(w.name, nameKey(w.name), w.type, w.date, w.durationMin, w.distanceKm, w.note, photo, row.id);
    stmt.deleteExercises.run(row.id);
    insertExercises(row.id, w.exercises);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (photo !== row.photo) removePhoto(photo);
    throw err;
  }
  if (photo !== row.photo) removePhoto(row.photo);

  const updated = stmt.byId.get(row.id) as PostRow;
  res.json({ post: toPublic(updated, exercisesFor([row.id]).get(row.id), ownerOf(req)) });
});

app.get('/api/exercises', requireTeam, (_req, res) => {
  res.json({ exercises: stmt.exerciseNames.all() as { name: string; unit: Unit | null }[] });
});

app.delete('/api/posts/:id', requireTeam, (req, res) => {
  const row = ownPost(req, 'delete');
  stmt.delete.run(row.id);
  removePhoto(row.photo);
  res.status(204).end();
});

app.get('/api/leaderboard', requireTeam, (req, res) => {
  const from = query(req, 'from') ?? '0000-01-01';
  const to = query(req, 'to') ?? '9999-12-31';
  // A bounded range (a week) also lists which days each person trained, for the day dots.
  const withDays = query(req, 'from') != null && query(req, 'to') != null;
  const todayParam = query(req, 'today');
  const today = isIsoDate(todayParam) ? todayParam : new Date().toISOString().slice(0, 10);

  const names = new Map(
    (stmt.displayNames.all() as { name_key: string; name: string }[]).map((r) => [r.name_key, r.name]),
  );

  const datesByPerson = new Map<string, Set<string>>();
  for (const r of stmt.allDates.all() as { name_key: string; date: string }[]) {
    let set = datesByPerson.get(r.name_key);
    if (!set) datesByPerson.set(r.name_key, (set = new Set()));
    set.add(r.date);
  }

  type TotalsRow = { name_key: string; workouts: number; active_days: number; minutes: number; km: number };
  const rows = (stmt.totals.all(from, to) as TotalsRow[]).map((r) => {
    const dates = datesByPerson.get(r.name_key) ?? new Set<string>();
    return {
      nameKey: r.name_key,
      name: names.get(r.name_key) ?? r.name_key,
      workouts: r.workouts,
      activeDays: r.active_days,
      minutes: r.minutes,
      km: Math.round(r.km * 100) / 100,
      streak: currentStreak(dates, today),
      bestStreak: bestStreak(dates),
      ...(withDays && { days: [...dates].filter((d) => d >= from && d <= to).sort() }),
    };
  });

  const totals = rows.reduce(
    (t, r) => ({
      people: t.people + 1,
      workouts: t.workouts + r.workouts,
      minutes: t.minutes + r.minutes,
      km: Math.round((t.km + r.km) * 100) / 100,
    }),
    { people: 0, workouts: 0, minutes: 0, km: 0 },
  );

  res.json({ rows, totals });
});

// Whole-team workouts per day, for the activity heatmap. `first` is the team's
// first workout ever, so days before the app was in use can be drawn blank.
app.get('/api/activity', requireTeam, (req, res) => {
  const from = query(req, 'from');
  const to = query(req, 'to');
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new HttpError(400, 'Invalid date range');
  const first = (stmt.firstDate.get() as { date: string | null }).date;
  res.json({ days: stmt.activity.all(from, to), first });
});

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

app.use(
  '/uploads',
  (req, _res, next) => next(!photoCookie || photoCookie.valid(req) ? undefined : new HttpError(401, 'Wrong team code')),
  express.static(UPLOAD_DIR, {
    fallthrough: false,
    // Private: only phones with the team code may keep a copy.
    setHeaders: (res) => res.set('Cache-Control', 'private, max-age=2592000, immutable'),
  }),
);

if (existsSync(DIST_DIR)) app.use(express.static(DIST_DIR));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.too.large') {
    res.status(413).json({ error: 'Photo is too large' });
    return;
  }
  if (type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid request body' });
    return;
  }
  const status = (err as { status?: number } | null)?.status;
  if (status === 404) {
    res.status(404).end();
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

app.listen(PORT, (err?: Error) => {
  if (err) throw err;
  console.log(`team-gym API on http://localhost:${PORT}${TEAM_CODE ? ' (team code required)' : ''}`);
});
