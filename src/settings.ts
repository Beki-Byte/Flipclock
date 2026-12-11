// App settings, stored in localStorage. Every view subscribes and updates itself.

export type Theme = 'airport' | 'classic';

export interface Settings {
  theme: Theme;
  /** "klack-klack" for every flap */
  flapSound: boolean;
  /** 0..1 */
  volume: number;
  showSeconds: boolean;
  /** letter colour on the airport board */
  airportColor: 'yellow' | 'white';
  /** date order on the classic clock: 'md' = 12 / 09 (like the reference), 'dm' = 09 / 12 */
  dateOrder: 'md' | 'dm';
  /** show place + weather under the classic clock */
  classicInfo: boolean;
  /** keep the screen on (Wake Lock) */
  keepAwake: boolean;
  /** status of the city rows on the board: time difference or day/night */
  cityStatus: 'diff' | 'daynight';
  /** the clock cat */
  catEnabled: boolean;
  catName: string;
  /** quiet mode for studying: hardly moves, mostly sleeps, no playing */
  catQuiet: boolean;
  catKind: 'tabby' | 'scottish-fold';
}

const KEY = 'flipclock.settings.v1';

export const DEFAULTS: Settings = {
  theme: 'airport',
  flapSound: true,
  volume: 0.6,
  showSeconds: false,
  airportColor: 'yellow',
  dateOrder: 'md',
  classicInfo: true,
  keepAwake: false,
  cityStatus: 'diff',
  catEnabled: true,
  catName: 'Mieze',
  catQuiet: false,
  catKind: 'tabby',
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    // private mode / broken JSON: use the defaults
  }
  return { ...DEFAULTS };
}

let current = load();
const listeners = new Set<(s: Settings, changed: (keyof Settings)[]) => void>();

export function getSettings(): Readonly<Settings> {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  const changed = (Object.keys(patch) as (keyof Settings)[]).filter((k) => patch[k] !== current[k]);
  if (!changed.length) return;
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // storage full / disabled: keep the settings for this session only
  }
  listeners.forEach((fn) => fn(current, changed));
}

/** Call fn whenever settings change; returns an unsubscribe function. */
export function onSettings(fn: (s: Settings, changed: (keyof Settings)[]) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
