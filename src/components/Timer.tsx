import { useEffect, useState } from 'react';
import type { WorkoutType } from '../api.ts';
import { formatClock } from '../lib/dates.ts';
import { KEYS, load, save } from '../lib/storage.ts';
import { TYPE_LABEL } from './ui.tsx';

type Running = { type: WorkoutType; startedAt: number };

/**
 * A stopwatch for the workout in progress. The start time lives in
 * localStorage, so closing the tab or locking the phone doesn't lose it.
 */
export function Timer({ onFinish }: { onFinish: (type: WorkoutType, minutes: number) => void }) {
  const [running, setRunning] = useState<Running | null>(() => load<Running | null>(KEYS.timer, null));
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = (type: WorkoutType) => {
    const r = { type, startedAt: Date.now() };
    save(KEYS.timer, r);
    setRunning(r);
    setNow(r.startedAt);
  };

  const stop = () => {
    save(KEYS.timer, null);
    setRunning(null);
  };

  if (!running) {
    return (
      <div className="panel timer">
        <span className="label timer-label">Timer</span>
        {(['gym', 'run'] as const).map((t) => (
          <button key={t} type="button" className="btn btn-outline" onClick={() => start(t)}>
            Start {TYPE_LABEL[t].toLowerCase()}
          </button>
        ))}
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
          stop();
          onFinish(running.type, Math.max(1, Math.round(elapsed / 60000)));
        }}
      >
        Finish
      </button>
    </div>
  );
}
