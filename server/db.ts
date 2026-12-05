import { DatabaseSync } from 'node:sqlite';

export const WORKOUT_TYPES = ['gym', 'run', 'other'] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];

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
];

export function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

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
