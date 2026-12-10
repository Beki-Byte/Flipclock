// Countdown timer. Runs in the background on every page of the app and fires
// "timer-end" when the time is up (alarm overlay, later the cat crash).

export interface TimerState {
  /** chosen duration in ms */
  duration: number;
  running: boolean;
  /** Date.now() at which the time is up (while running) */
  endAt: number;
  /** ms left while paused */
  left: number;
  /** the alarm is ringing */
  ringing: boolean;
}

const KEY = 'flipclock.timer.v1';
let state: TimerState = load();
const listeners = new Set<() => void>();
let timeout = 0;

function load(): TimerState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as TimerState;
  } catch {
    // ignore
  }
  return { duration: 25 * 60 * 1000, running: false, endAt: 0, left: 25 * 60 * 1000, ringing: false };
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage disabled
  }
  schedule();
  listeners.forEach((fn) => fn());
}

export function timer(): Readonly<TimerState> {
  return state;
}

export function remaining(now = Date.now()): number {
  return state.running ? Math.max(0, state.endAt - now) : state.left;
}

export function onTimer(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** choose a duration (only while not running) */
export function setDuration(ms: number): void {
  const d = Math.max(1000, Math.min(ms, 99 * 3600 * 1000));
  state = { ...state, duration: d, left: d, running: false, ringing: false };
  save();
}

export function startPause(): void {
  if (state.ringing) return;
  if (state.running) state = { ...state, running: false, left: remaining() };
  else {
    const left = state.left > 0 ? state.left : state.duration;
    state = { ...state, running: true, endAt: Date.now() + left, left };
  }
  save();
}

export function resetTimer(): void {
  state = { ...state, running: false, left: state.duration, ringing: false };
  save();
}

/** alarm off, back to the chosen duration */
export function stopAlarm(): void {
  state = { ...state, ringing: false, running: false, left: state.duration };
  save();
}

function fire(): void {
  if (!state.running) return;
  state = { ...state, running: false, left: 0, ringing: true };
  save();
  window.dispatchEvent(new CustomEvent('timer-end'));
}

function schedule(): void {
  clearTimeout(timeout);
  if (!state.running) return;
  const ms = state.endAt - Date.now();
  if (ms <= 0) fire();
  else timeout = window.setTimeout(fire, Math.min(ms, 60_000) + 5); // re-check at least every minute
}

export function initTimer(): void {
  // after a reload: finished while the page was closed?
  if (state.running && Date.now() >= state.endAt) fire();
  else schedule();
  // background tabs get throttled: check again when the page comes back
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) schedule();
  });
  window.setInterval(() => state.running && Date.now() >= state.endAt && fire(), 1000);
}

/** "MM:SS" below one hour, "H:MM:SS" from one hour; rounds up like a real countdown */
export function formatTimer(ms: number, withHours = ms >= 3600 * 1000): string {
  const total = Math.ceil(ms / 1000);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const p = (n: number) => String(n).padStart(2, '0');
  return withHours ? `${h}:${p(m)}:${p(s)}` : `${p(m + h * 60)}:${p(s)}`;
}
