import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { api, UNITS, type Unit } from '../api.ts';
import {
  amountWord,
  cleanAmount,
  cleanCount,
  matchSuggestions,
  mergeSuggestions,
  newDraft,
  rememberUnit,
  unitFor,
  type Draft,
  type Suggestion,
} from '../lib/exercises.ts';

/** The exercises of a workout: one row each, and a "+" to add another. */
export function ExerciseList({
  value,
  onChange,
  className = '',
}: {
  value: Draft[];
  onChange: (v: Draft[]) => void;
  className?: string;
}) {
  const [suggestions, setSuggestions] = useState(() => mergeSuggestions([]));
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    api.exercises().then(
      (r) => setSuggestions(mergeSuggestions(r.exercises)),
      () => {},
    );
  }, []);

  const add = () => {
    const d = newDraft();
    setAdded(d.id);
    onChange([...value, d]);
  };

  return (
    <div className={`ex-list ${className}`}>
      {value.map((d) => (
        <ExerciseRow
          key={d.id}
          draft={d}
          suggestions={suggestions}
          autoFocus={d.id === added}
          onChange={(patch) => onChange(value.map((x) => (x.id === d.id ? { ...x, ...patch } : x)))}
          onRemove={() => onChange(value.filter((x) => x.id !== d.id))}
        />
      ))}
      <button type="button" className="ex-add" onClick={add}>
        <span className="ex-add-plus" aria-hidden>
          +
        </span>
        Add exercise
      </button>
    </div>
  );
}

/** Enter moves to the next field instead of submitting the form. */
const enterTo = (next: RefObject<HTMLElement | null>) => (e: KeyboardEvent) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  next.current?.focus();
};

function ExerciseRow({
  draft,
  suggestions,
  autoFocus,
  onChange,
  onRemove,
}: {
  draft: Draft;
  suggestions: Suggestion[];
  autoFocus: boolean;
  onChange: (patch: Partial<Draft>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const setsRef = useRef<HTMLInputElement>(null);
  const repsRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLSelectElement>(null);
  const matches = open ? matchSuggestions(suggestions, draft.name) : [];
  const listId = `ex-${draft.id}`;

  const pick = (s: Suggestion) => {
    const unit = unitFor(s);
    // Don't change the unit under a number that's already typed.
    onChange({ name: s.name, ...(unit && !draft.amount && { unit }) });
    setOpen(false);
    setsRef.current?.focus();
  };

  const onNameKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && matches.length) {
      e.stopPropagation(); // close the suggestions, not the form
      setOpen(false);
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (draft.name.trim() && matches[0]) pick(matches[0]);
    else setsRef.current?.focus();
  };

  return (
    <div className="ex-row">
      <div className="ex-head">
        <input
          className="field ex-name"
          placeholder="Exercise"
          aria-label="Exercise"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          value={draft.name}
          maxLength={60}
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="next"
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            onChange({ name: e.target.value });
            setOpen(true);
          }}
          onKeyDown={onNameKey}
        />
        <button type="button" className="ex-remove" aria-label={`Remove ${draft.name || 'exercise'}`} onClick={onRemove}>
          ×
        </button>
      </div>

      {matches.length > 0 && (
        <div id={listId} role="listbox" aria-label="Suggestions" className="ex-suggest">
          {matches.map((s) => (
            <button
              key={s.name}
              type="button"
              role="option"
              aria-selected={false}
              tabIndex={-1}
              className="chip"
              // Keep focus in the name field, so the tap lands before the list closes.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      <div className="ex-figs">
        <input
          ref={setsRef}
          className="field num ex-count"
          placeholder="sets"
          aria-label="Sets"
          inputMode="numeric"
          enterKeyHint="next"
          value={draft.sets}
          onChange={(e) => onChange({ sets: cleanCount(e.target.value, 2) })}
          onKeyDown={enterTo(repsRef)}
        />
        <span className="ex-x" aria-hidden>
          ×
        </span>
        <input
          ref={repsRef}
          className="field num ex-count"
          placeholder="reps"
          aria-label="Reps"
          inputMode="numeric"
          enterKeyHint="next"
          value={draft.reps}
          onChange={(e) => onChange({ reps: cleanCount(e.target.value, 3) })}
          onKeyDown={enterTo(amountRef)}
        />
        <input
          ref={amountRef}
          className="field num"
          placeholder={amountWord(draft.unit)}
          aria-label={amountWord(draft.unit)}
          inputMode="decimal"
          enterKeyHint="done"
          value={draft.amount}
          onChange={(e) => onChange({ amount: cleanAmount(e.target.value) })}
          onKeyDown={enterTo(unitRef)}
        />
        <span className="select">
          <select
            ref={unitRef}
            className="field"
            aria-label="Unit"
            value={draft.unit}
            onChange={(e) => {
              const unit = e.target.value as Unit;
              rememberUnit(unit);
              onChange({ unit });
            }}
          >
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </span>
      </div>
    </div>
  );
}
