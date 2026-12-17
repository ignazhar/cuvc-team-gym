import { useEffect, useState } from 'react';
import type { WorkoutType } from '../api.ts';
import { formatClock, formatMinutes } from '../lib/dates.ts';
import type { WorkoutDraft } from '../lib/draft.ts';
import { restoreDrafts, type Draft } from '../lib/exercises.ts';
import { KEYS, load, save } from '../lib/storage.ts';
import { ExerciseList } from './Exercises.tsx';
import { SavedMark, TYPE_LABEL } from './ui.tsx';

type Running = { type: WorkoutType; startedAt: number; exercises?: Draft[] };

/**
 * A stopwatch for the workout in progress, with the exercises done so far. Both
 * live in localStorage, so closing the tab or locking the phone doesn't lose them.
 * Between workouts it holds `pending`, a workout that was filled in but not posted.
 */
export function Timer({
  pending,
  onContinue,
  onDiscard,
  onFinish,
}: {
  pending: WorkoutDraft | null;
  onContinue: () => void;
  onDiscard: () => void;
  onFinish: (type: WorkoutType, minutes: number, exercises: Draft[]) => void;
}) {
  const [running, setRunning] = useState<Running | null>(() => {
    const r = load<Running | null>(KEYS.timer, null);
    return r && { ...r, exercises: restoreDrafts(r.exercises) };
  });
  const [now, setNow] = useState(Date.now());
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = (type: WorkoutType) => {
    const r = { type, startedAt: Date.now() };
    setSaved(save(KEYS.timer, r));
    setRunning(r);
    setNow(r.startedAt);
  };

  const stop = () => {
    save(KEYS.timer, null);
    setRunning(null);
  };

  const setExercises = (exercises: Draft[]) => {
    if (!running) return;
    const r = { ...running, exercises };
    setSaved(save(KEYS.timer, r));
    setRunning(r);
  };

  if (!running && pending) {
    const minutes = Math.round(Number(pending.minutes));
    return (
      <div className="panel panel-live timer">
        <div className="timer-label">
          <div className="label">{TYPE_LABEL[pending.type]} not posted</div>
          <div className="timer-clock">{minutes > 0 ? formatMinutes(minutes) : 'Draft'}</div>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (confirm('Discard this workout?')) onDiscard();
          }}
        >
          Discard
        </button>
        <button type="button" className="btn btn-primary" onClick={onContinue}>
          Continue
        </button>
      </div>
    );
  }

  if (!running) {
    return (
      <div className="panel timer">
        <span className="label timer-label">Start timer</span>
        <div className="timer-start">
          {(['gym', 'run', 'volleyball'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className="btn btn-outline"
              aria-label={`Start ${TYPE_LABEL[t].toLowerCase()} timer`}
              onClick={() => start(t)}
            >
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const elapsed = now - running.startedAt;
  return (
    <div className="panel panel-live timer">
      <div className="timer-label">
        <div className="label">{TYPE_LABEL[running.type]} in progress</div>
        <div className="timer-clock">{formatClock(elapsed)}</div>
      </div>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          if (confirm('Discard this timer?')) stop();
        }}
      >
        Cancel
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          // The form takes the workout over before the timer lets go of it.
          onFinish(running.type, Math.max(1, Math.round(elapsed / 60000)), running.exercises ?? []);
          stop();
        }}
      >
        Finish
      </button>
      <div className="timer-exercises">
        <ExerciseList value={running.exercises ?? []} onChange={setExercises} />
        <SavedMark ok={saved} />
      </div>
    </div>
  );
}
