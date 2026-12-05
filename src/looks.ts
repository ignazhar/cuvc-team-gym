import '@fontsource-variable/eb-garamond';
import '@fontsource-variable/source-sans-3';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/anton/400.css';
import '@fontsource-variable/archivo/standard'; // includes the width axis
import '@fontsource-variable/bitter';
import '@fontsource-variable/big-shoulders-display';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource/ibm-plex-sans/300.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-text';
import '@fontsource-variable/sofia-sans-extra-condensed';
import '@fontsource-variable/sofia-sans';
import { KEYS, load, save } from './lib/storage.ts';

// The app's themes, picked in Settings and stored per device. Each one is a
// block of tokens in index.css under html[data-look='…']. `swatch` is only for
// the preview tile in Settings: the theme's own colours and title type.
type Swatch = { bg: string; ink: string; accent: string; font: string; weight: number; stretch?: string };

export const LOOKS = [
  {
    id: 'away',
    name: 'Away kit',
    note: 'Black and mint, from the away shirt. Always dark.',
    group: 'club',
    swatch: { bg: '#131313', ink: '#f5f5f3', accent: '#7fd1b1', font: "'Bitter Variable', serif", weight: 800 },
  },
  {
    id: 'home',
    name: 'Home kit',
    note: 'Teal and yellow, from the home shirt.',
    group: 'club',
    swatch: { bg: '#529c8a', ink: '#ffffff', accent: '#e9c84a', font: "'Bitter Variable', serif", weight: 800 },
  },
  {
    id: 'volt',
    name: 'Volt',
    note: 'White and Cambridge blue, with big poster numbers.',
    group: 'club',
    swatch: { bg: '#ffffff', ink: '#0f1316', accent: '#8eebd8', font: "'Anton', sans-serif", weight: 400 },
  },
  {
    id: 'crest',
    name: 'Crest',
    note: 'Black and white, with the red of the lion.',
    group: 'club',
    swatch: {
      bg: '#ffffff',
      ink: '#111111',
      accent: '#d42f25',
      font: "'Archivo Variable', sans-serif",
      weight: 800,
      stretch: '62%',
    },
  },
  {
    id: 'boathouse',
    name: 'Boathouse',
    note: 'Paper, serif type and heritage green.',
    group: 'more',
    swatch: { bg: '#f4f1e8', ink: '#13262d', accent: '#85b09a', font: "'EB Garamond Variable', serif", weight: 500 },
  },
  {
    id: 'scoreboard',
    name: 'Scoreboard',
    note: 'Dark blue and Cambridge blue, condensed type.',
    group: 'more',
    swatch: { bg: '#133844', ink: '#eefaf8', accent: '#8eebd8', font: "'Barlow Condensed', sans-serif", weight: 700 },
  },
  {
    id: 'logbook',
    name: 'Logbook',
    note: 'Typewriter type, like a training diary.',
    group: 'more',
    swatch: { bg: '#fafaf7', ink: '#1a1a1a', accent: '#8eebd8', font: "'IBM Plex Mono', monospace", weight: 600 },
  },
  {
    id: 'lanes',
    name: 'Lanes',
    note: 'Dark blue and amber, rankings drawn as bars.',
    group: 'more',
    swatch: {
      bg: '#ffffff',
      ink: '#133844',
      accent: '#ffb21e',
      font: "'Big Shoulders Display Variable', sans-serif",
      weight: 900,
    },
  },
  {
    id: 'spine',
    name: 'Spine',
    note: 'Black and white on a strict grid, teal labels.',
    group: 'more',
    swatch: {
      bg: '#ffffff',
      ink: '#111111',
      accent: '#00bdb6',
      font: "'Schibsted Grotesk Variable', sans-serif",
      weight: 900,
    },
  },
  {
    id: 'split',
    name: 'Split',
    note: 'Light blue date column, orange highlights.',
    group: 'more',
    swatch: {
      bg: '#f5f7f7',
      ink: '#16201f',
      accent: '#e8470c',
      font: "'Red Hat Display Variable', sans-serif",
      weight: 900,
    },
  },
  {
    id: 'strain',
    name: 'Strain',
    note: 'Deep green and signal yellow. Always dark.',
    group: 'more',
    swatch: {
      bg: '#0c2b2a',
      ink: '#eef3ef',
      accent: '#f4e04d',
      font: "'Sofia Sans Extra Condensed Variable', sans-serif",
      weight: 800,
    },
  },
] as const satisfies readonly { id: string; name: string; note: string; group: 'club' | 'more'; swatch: Swatch }[];

export type LookId = (typeof LOOKS)[number]['id'];

export const DEFAULT_LOOK: LookId = 'away';

const isLook = (v: unknown): v is LookId => LOOKS.some((l) => l.id === v);

/** A ?look= link (handy for showing someone a theme) wins over the saved choice. */
export function initialLook(): LookId {
  const fromUrl = new URLSearchParams(location.search).get('look');
  if (isLook(fromUrl)) return fromUrl;
  const stored = load<string>(KEYS.theme, '');
  return isLook(stored) ? stored : DEFAULT_LOOK;
}

export function applyLook(id: LookId): void {
  document.documentElement.dataset.look = id;
  save(KEYS.theme, id);
  syncThemeColor();
}

// Tints the phone's browser bar to match the top of the page: the header band
// where a theme has one that runs to the top (Home kit), else the page colour.
// Called again when the phone flips between light and dark, since most themes follow it.
export function syncThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  const band = getComputedStyle(document.documentElement).getPropertyValue('--mast-bg').trim();
  meta.content = band || getComputedStyle(document.body).backgroundColor;
}
