import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type NewPost, type Post, type WorkoutType } from '../api.ts';
import { addDays, todayISO } from '../lib/dates.ts';
import { toDraft, toExercises, type Draft } from '../lib/exercises.ts';
import { photoToJpeg } from '../lib/image.ts';
import { KEYS, load, save } from '../lib/storage.ts';
import { ExerciseList } from './Exercises.tsx';
import { Segmented, TYPE_LABEL } from './ui.tsx';

export type Prefill = { type?: WorkoutType; durationMin?: number; exercises?: Draft[] };

const QUICK_MINUTES = [30, 45, 60, 90];

/** Logs a new workout, or with `edit`, changes one already posted. */
export function PostForm({
  prefill = {},
  edit,
  onClose,
  onPosted,
}: {
  prefill?: Prefill;
  edit?: Post;
  onClose: () => void;
  onPosted: (post: Post) => void;
}) {
  const [name, setName] = useState(() => edit?.name ?? load<string>(KEYS.name, ''));
  const [type, setType] = useState<WorkoutType>(edit?.type ?? prefill.type ?? 'gym');
  const [date, setDate] = useState(edit?.date ?? todayISO());
  const [minutes, setMinutes] = useState(() => {
    const m = edit?.durationMin ?? prefill.durationMin;
    return m ? String(Math.min(m, 600)) : '';
  });
  const [km, setKm] = useState(edit?.distanceKm != null ? String(edit.distanceKm) : '');
  const [exercises, setExercises] = useState<Draft[]>(() => edit?.exercises.map(toDraft) ?? prefill.exercises ?? []);
  const [note, setNote] = useState(edit?.note ?? '');
  // The posted photo's URL until it's removed or replaced by a new JPEG data URL.
  const [photo, setPhoto] = useState<string | null>(edit?.photoUrl ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [knownNames, setKnownNames] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.names().then((r) => setKnownNames(r.names), () => {});
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const pickPhoto = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ''; // so choosing the same file again still fires onChange
    if (!file) return;
    setError('');
    setPhotoBusy(true);
    try {
      setPhoto(await photoToJpeg(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const durationMin = Math.round(Number(minutes));
    if (!name.trim()) return setError('Enter your name');
    if (!durationMin || durationMin < 1) return setError('How long was it? Enter minutes');
    const done = toExercises(exercises);
    if (typeof done === 'string') return setError(done);
    setSubmitting(true);
    try {
      const body: NewPost = {
        name: name.trim(),
        type,
        date,
        durationMin,
        distanceKm: type === 'run' && km ? Number(km.replace(',', '.')) : null,
        note,
        exercises: done,
        // Sent only when changed, so an edit doesn't upload the same photo again.
        ...(photo !== (edit?.photoUrl ?? null) && { photo }),
      };
      const post = edit ? await api.updatePost(edit.id, body) : await api.createPost(body);
      if (!edit) save(KEYS.name, name.trim());
      onPosted(post);
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  };

  const today = todayISO();
  // An older post keeps its own date as an option.
  const minDate = edit && edit.date < addDays(today, -30) ? edit.date : addDays(today, -30);
  const maxDate = edit && edit.date > today ? edit.date : today;
  const title = edit ? 'Edit workout' : 'Log a workout';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        aria-label={title}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="field-label">Name</span>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              list="known-names"
              maxLength={40}
              autoComplete="off"
              autoFocus={!name}
            />
            <datalist id="known-names">
              {knownNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>

          <div>
            <span className="field-label">Type</span>
            <Segmented
              label="Workout type"
              value={type}
              onChange={setType}
              options={(['gym', 'run', 'other'] as const).map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="field-label">Minutes</span>
              <input
                className="field num"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="field-label">Date</span>
              <input
                className="field num"
                type="date"
                value={date}
                min={minDate}
                max={maxDate}
                onChange={(e) => setDate(e.target.value || today)}
              />
            </label>
          </div>
          <div className="-mt-2 flex gap-2">
            {QUICK_MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                className="chip num"
                aria-pressed={minutes === String(m)}
                onClick={() => setMinutes(String(m))}
              >
                {m} min
              </button>
            ))}
          </div>

          {type === 'run' && (
            <label className="block">
              <span className="field-label">
                Distance <span className="muted font-normal">km, optional</span>
              </span>
              <input
                className="field num"
                type="text"
                inputMode="decimal"
                value={km}
                onChange={(e) => setKm(e.target.value)}
              />
            </label>
          )}

          <div>
            <span className="field-label">
              Exercises <span className="muted font-normal">optional</span>
            </span>
            <ExerciseList value={exercises} onChange={setExercises} />
          </div>

          <label className="block">
            <span className="field-label">
              Note <span className="muted font-normal">optional</span>
            </span>
            <textarea
              className="field min-h-20 resize-y"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </label>

          <div>
            <span className="field-label">
              Photo <span className="muted font-normal">optional</span>
            </span>
            {photo ? (
              <div className="relative">
                <img src={photo} alt="Selected" className="photo max-h-64" />
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  className="btn absolute top-2 right-2 bg-black/65 py-1 text-sm text-white"
                >
                  Remove
                </button>
              </div>
            ) : photoBusy ? (
              <div className="dropzone text-center">Processing…</div>
            ) : (
              // "Take photo" only shows on touch devices: desktop browsers ignore
              // `capture` and would just open the same file picker twice.
              <div className="grid gap-2 pointer-coarse:grid-cols-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="dropzone hidden pointer-coarse:block"
                >
                  Take photo
                </button>
                <button type="button" onClick={() => fileRef.current?.click()} className="dropzone">
                  Choose photo
                </button>
              </div>
            )}
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => pickPhoto(e.currentTarget)}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickPhoto(e.currentTarget)}
            />
          </div>

          {error && (
            <p role="alert" className="error text-sm">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting || photoBusy}>
            {edit ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Posting…' : 'Post workout'}
          </button>
        </div>
      </form>
    </div>
  );
}
