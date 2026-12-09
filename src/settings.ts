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
}

const KEY = 'flipclock.settings.v1';

export const DEFAULTS: Settings = {
  theme: 'airport',
  flapSound: true,
  volume: 0.6,
  showSeconds: false,
  airportColor: 'yellow',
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
