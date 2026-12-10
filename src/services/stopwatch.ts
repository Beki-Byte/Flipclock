// Stopwatch state. Stored as timestamps, so it stays exact in background tabs
// and keeps running after a reload.

export interface StopwatchState {
  running: boolean;
  /** Date.now() when the current run started */
  startedAt: number;
  /** ms collected in earlier runs (before the last pause) */
  before: number;
  /** total elapsed ms at each lap */
  laps: number[];
}

const KEY = 'flipclock.stopwatch.v1';
let state: StopwatchState = load();
const listeners = new Set<() => void>();

function load(): StopwatchState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as StopwatchState;
  } catch {
    // ignore
  }
  return { running: false, startedAt: 0, before: 0, laps: [] };
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage disabled
  }
  listeners.forEach((fn) => fn());
}

export function stopwatch(): Readonly<StopwatchState> {
  return state;
}

export function elapsed(now = Date.now()): number {
  return state.before + (state.running ? now - state.startedAt : 0);
}

export function onStopwatch(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function toggleStopwatch(): void {
  const now = Date.now();
  if (state.running) state = { ...state, running: false, before: elapsed(now) };
  else state = { ...state, running: true, startedAt: now };
  save();
}

export function lap(): void {
  if (!state.running) return;
  state = { ...state, laps: [...state.laps, elapsed()] };
  save();
}

export function resetStopwatch(): void {
  state = { running: false, startedAt: 0, before: 0, laps: [] };
  save();
}

/** "MM:SS.t" below one hour, "H:MM:SS" from one hour (always 7 characters up to 9 h) */
export function formatStopwatch(ms: number): string {
  const t = Math.floor(ms / 100);
  const tenths = t % 10;
  const s = Math.floor(t / 10) % 60;
  const m = Math.floor(t / 600) % 60;
  const h = Math.floor(t / 36000);
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}.${tenths}`;
}
