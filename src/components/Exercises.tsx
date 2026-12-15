import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { api, UNITS, type Unit } from '../api.ts';
import {
  amountWord,
  cleanAmount,
  cleanCount,
  matchSuggestions,
  MAX_LINES,
  mergeSuggestions,
  newDraft,
  newLine,
  rememberUnit,
  unitFor,
  type Draft,
  type LineDraft,
  type Suggestion,
} from '../lib/exercises.ts';

/** The exercises of a workout: one block each, and a "+" to add another. */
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

/** Enter moves to the next field instead of submitting the form; after the last one it puts the keyboard away. */
const enterTo = (next?: RefObject<HTMLElement | null>) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (next?.current) next.current.focus();
  else e.currentTarget.blur();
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
  const [addedLine, setAddedLine] = useState<string | null>(null);
  const setsRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLSelectElement>(null);
  const matches = open ? matchSuggestions(suggestions, draft.name) : [];
  const listId = `ex-${draft.id}`;
  const hasAmount = draft.lines.some((l) => l.amount);

  const setLine = (id: string, patch: Partial<LineDraft>) =>
    onChange({ lines: draft.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

  // The next set starts from the last one's reps, ready for its own weight.
  const addLine = () => {
    const line = newLine({ reps: draft.lines.at(-1)?.reps ?? '' });
    setAddedLine(line.id);
    onChange({ lines: [...draft.lines, line] });
  };

  const pick = (s: Suggestion) => {
    const unit = unitFor(s);
    // Don't change the unit under a number that's already typed.
    onChange({ name: s.name, ...(unit && !hasAmount && { unit }) });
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

      {draft.lines.map((line, i) => (
        <LineRow
          key={line.id}
          line={line}
          unit={draft.unit}
          number={i + 1}
          setsRef={i === 0 ? setsRef : undefined}
          // A new set lands on the field to fill in: its weight when the reps came along.
          autoFocus={line.id === addedLine ? (line.reps ? 'amount' : 'sets') : null}
          after={i === 0 ? unitRef : undefined}
          onChange={(patch) => setLine(line.id, patch)}
        >
          {i === 0 ? (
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
          ) : (
            <button
              type="button"
              className="ex-remove ex-remove-line"
              aria-label={`Remove set ${i + 1}`}
              onClick={() => onChange({ lines: draft.lines.filter((l) => l.id !== line.id) })}
            >
              ×
            </button>
          )}
        </LineRow>
      ))}

      {draft.lines.length < MAX_LINES && (
        <button type="button" className="ex-add-set" aria-label="Add set" onClick={addLine}>
          + Set
        </button>
      )}
    </div>
  );
}

/** Sets × reps and an amount. `children` fills the last cell: the unit, or a remove button. */
function LineRow({
  line,
  unit,
  number,
  setsRef,
  autoFocus,
  after,
  onChange,
  children,
}: {
  line: LineDraft;
  unit: Unit;
  number: number;
  setsRef?: RefObject<HTMLInputElement | null>;
  autoFocus: 'sets' | 'amount' | null;
  /** Where Enter goes from the amount. */
  after?: RefObject<HTMLElement | null>;
  onChange: (patch: Partial<LineDraft>) => void;
  children: ReactNode;
}) {
  const repsRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const nth = number > 1 ? `, set ${number}` : '';

  return (
    <div className="ex-figs">
      <input
        ref={setsRef}
        className="field num ex-count"
        placeholder="sets"
        aria-label={`Sets${nth}`}
        inputMode="numeric"
        enterKeyHint="next"
        autoFocus={autoFocus === 'sets'}
        value={line.sets}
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
        aria-label={`Reps${nth}`}
        inputMode="numeric"
        enterKeyHint="next"
        value={line.reps}
        onChange={(e) => onChange({ reps: cleanCount(e.target.value, 3) })}
        onKeyDown={enterTo(amountRef)}
      />
      <input
        ref={amountRef}
        className="field num"
        placeholder={amountWord(unit)}
        aria-label={`${amountWord(unit)}${nth}`}
        inputMode="decimal"
        enterKeyHint="done"
        autoFocus={autoFocus === 'amount'}
        value={line.amount}
        onChange={(e) => onChange({ amount: cleanAmount(e.target.value) })}
        onKeyDown={enterTo(after)}
      />
      {children}
    </div>
  );
}
