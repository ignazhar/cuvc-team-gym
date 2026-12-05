import type { CSSProperties } from 'react';
import { LOOKS, type LookId } from '../looks.ts';

const GROUPS = [
  { id: 'club', label: 'Club colours' },
  { id: 'more', label: 'More themes' },
] as const;

export function Settings({ look, onLook }: { look: LookId; onLook: (id: LookId) => void }) {
  return (
    <section aria-label="Settings" className="settings">
      <fieldset>
        <legend className="sheet-title">Theme</legend>
        <p className="settings-text">
          Only changes the app on this phone. Most themes go dark when your phone does.
        </p>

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
                  <span className="theme-text">
                    <span className="theme-name">{l.name}</span>
                    <span className="theme-note">{l.note}</span>
                  </span>
                  <span className="theme-radio" aria-hidden />
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
    </section>
  );
}
