import { DatabaseSync } from 'node:sqlite';

export const WORKOUT_TYPES = ['gym', 'run', 'volleyball', 'other'] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];

/** Units an exercise's amount can be in. Append only: stored rows keep their unit. */
export const UNITS = ['kg', 'lbs', 'km', 'm', 'cm', 'min', 's'] as const;
export type Unit = (typeof UNITS)[number];

export type ExerciseRow = {
  post_id: string;
  position: number; // order within the post, from 0
  name: string;
  name_key: string;
  sets: number | null;
  reps: number | null;
  amount: number | null; // weight, distance, time or height, in `unit`
  unit: Unit | null;
  more: string | null; // further lines as JSON [[sets, reps, amount], …], when sets differ
};

export type PostRow = {
  id: string;
  name: string;
  name_key: string;
  type: WorkoutType;
  date: string; // YYYY-MM-DD, the poster's local date
  duration_min: number;
  distance_km: number | null;
  note: string;
  photo: string | null; // file name inside the uploads dir
  delete_token: string;
  created_at: string; // ISO timestamp
  owner: string | null; // the person who may change it (see `devices`); null on posts older than device keys
};

// Each entry runs once, in order. Append new migrations; never edit old ones.
const MIGRATIONS = [
  `CREATE TABLE posts (
     id           TEXT PRIMARY KEY,
     name         TEXT NOT NULL,
     name_key     TEXT NOT NULL,
     type         TEXT NOT NULL CHECK (type IN ('gym', 'run', 'other')),
     date         TEXT NOT NULL,
     duration_min INTEGER NOT NULL,
     distance_km  REAL,
     note         TEXT NOT NULL DEFAULT '',
     photo        TEXT,
     delete_token TEXT NOT NULL,
     created_at   TEXT NOT NULL
   );
   CREATE INDEX posts_created   ON posts (created_at DESC);
   CREATE INDEX posts_name_date ON posts (name_key, date);`,
  `CREATE TABLE exercises (
     post_id  TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
     position INTEGER NOT NULL,
     name     TEXT NOT NULL,
     name_key TEXT NOT NULL,
     sets     INTEGER,
     reps     INTEGER,
     amount   REAL,
     unit     TEXT,
     PRIMARY KEY (post_id, position)
   );
   CREATE INDEX exercises_name ON exercises (name_key);`,
  `ALTER TABLE exercises ADD COLUMN more TEXT;`,
  // A person is whoever holds one of a set of linked devices. Each device keeps a secret
  // key, stored here only as its hash; linking two devices gives them the same owner.
  `ALTER TABLE posts ADD COLUMN owner TEXT;
   CREATE INDEX posts_owner ON posts (owner);
   CREATE TABLE devices (
     key_hash   TEXT PRIMARY KEY,
     owner      TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX devices_owner ON devices (owner);
   CREATE TABLE link_codes (
     code       TEXT PRIMARY KEY,
     owner      TEXT NOT NULL,
     expires_at TEXT NOT NULL
   );`,
  // Drops the CHECK that only let in gym, run and other; the server checks the type (see
  // WORKOUT_TYPES). The column is swapped rather than the table rebuilt because dropping
  // `posts` would cascade to every exercise.
  `ALTER TABLE posts ADD COLUMN new_type TEXT NOT NULL DEFAULT 'other';
   UPDATE posts SET new_type = type;
   ALTER TABLE posts DROP COLUMN type;
   ALTER TABLE posts RENAME COLUMN new_type TO type;`,
  // Every exercise ever logged, kept for suggestions when the posts that used it are gone.
  // Starts with the ones in posts now, each with its latest spelling and unit.
  `CREATE TABLE exercise_names (
     name_key TEXT PRIMARY KEY,
     name     TEXT NOT NULL,
     unit     TEXT
   );
   INSERT INTO exercise_names (name_key, name, unit)
   SELECT k.name_key,
          (SELECT name FROM exercises WHERE name_key = k.name_key ORDER BY rowid DESC LIMIT 1),
          (SELECT unit FROM exercises WHERE name_key = k.name_key AND unit IS NOT NULL ORDER BY rowid DESC LIMIT 1)
   FROM (SELECT DISTINCT name_key FROM exercises) k;`,
];

export function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');

  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return db;
}

/** "  Ihnat  K " and "ihnat k" count as the same person. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
