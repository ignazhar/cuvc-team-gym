import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { api } from '../api.ts';
import { LOOKS, type LookId } from '../looks.ts';

const GROUPS = [
  { id: 'club', label: 'Club colours' },
  { id: 'more', label: 'More themes' },
] as const;

export function Settings({
  look,
  onLook,
  onLinked,
}: {
  look: LookId;
  onLook: (id: LookId) => void;
  onLinked: () => void;
}) {
  return (
    <section aria-label="Settings" className="settings">
      <fieldset>
        <legend className="sheet-title">Theme</legend>

        {GROUPS.map((g) => (
          <div key={g.id} className="theme-group">
            <p className="label">{g.label}</p>
            <div className="theme-list">
              {LOOKS.filter((l) => l.group === g.id).map((l) => (
                <label key={l.id} className="theme-option">
                  <input
                    type="radio"
                    name="theme"
                    value={l.id}
                    checked={look === l.id}
                    onChange={() => onLook(l.id)}
                    className="sr-only"
                  />
                  <span
                    className="theme-swatch"
                    aria-hidden
                    style={
                      {
                        '--sw-bg': l.swatch.bg,
                        '--sw-ink': l.swatch.ink,
                        '--sw-accent': l.swatch.accent,
                        fontFamily: l.swatch.font,
                        fontWeight: l.swatch.weight,
                        fontStretch: 'stretch' in l.swatch ? l.swatch.stretch : undefined,
                      } as CSSProperties
                    }
                  >
                    Aa
                  </span>
                  <span className="theme-name">{l.name}</span>
                  <span className="theme-radio" aria-hidden />
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <LinkDevices onLinked={onLinked} />
    </section>
  );
}

/** Makes this device and another one the same person, so either can edit the other's posts. */
function LinkDevices({ onLinked }: { onLinked: () => void }) {
  const [shown, setShown] = useState<{ code: string; expiresAt: string } | null>(null);
  const [entry, setEntry] = useState('');
  const [busy, setBusy] = useState<'show' | 'link' | null>(null);
  const [error, setError] = useState('');
  const [linked, setLinked] = useState(false);

  // A code that no longer works shouldn't stay on screen.
  useEffect(() => {
    if (!shown) return;
    const left = new Date(shown.expiresAt).getTime() - Date.now();
    const t = setTimeout(() => setShown(null), Math.max(left, 0));
    return () => clearTimeout(t);
  }, [shown]);

  const run = async (what: 'show' | 'link', task: () => Promise<void>) => {
    setBusy(what);
    setError('');
    setLinked(false);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };

  const show = () => run('show', async () => setShown(await api.linkCode()));

  const link = (e: FormEvent) => {
    e.preventDefault();
    run('link', async () => {
      await api.link(entry);
      setEntry('');
      setLinked(true);
      onLinked();
    });
  };

  return (
    <fieldset className="link">
      <legend className="sheet-title">Link a device</legend>

      <div className="link-row">
        <p className="label">Code for your other device</p>
        {shown ? (
          <output className="link-code num">
            {shown.code.slice(0, 3)} {shown.code.slice(3)}
          </output>
        ) : (
          <button type="button" className="btn btn-outline" onClick={show} disabled={busy != null}>
            Show code
          </button>
        )}
      </div>

      <form className="link-row" onSubmit={link}>
        <label className="label" htmlFor="link-entry">
          Code from your other device
        </label>
        <div className="link-entry">
          <input
            id="link-entry"
            className="field num"
            value={entry}
            onChange={(e) => setEntry(e.target.value.replace(/[^\d ]/g, '').slice(0, 7))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000 000"
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy != null || entry.replace(/\D/g, '').length !== 6}
          >
            Link
          </button>
        </div>
      </form>

      {error && <p className="error text-sm">{error}</p>}
      {linked && (
        <span className="saved" role="status" data-ok="true">
          Linked
        </span>
      )}
    </fieldset>
  );
}
