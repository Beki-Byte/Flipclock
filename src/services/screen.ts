// Fullscreen and "keep the screen on" (Wake Lock) for studying.
import { getSettings, onSettings } from '../settings';

export function toggleFullscreen(): void {
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (document.fullscreenElement || doc.webkitFullscreenElement) {
    if (document.exitFullscreen) void document.exitFullscreen();
    else doc.webkitExitFullscreen?.();
  } else if (el.requestFullscreen) {
    void el.requestFullscreen().catch(() => undefined);
  } else el.webkitRequestFullscreen?.();
}

export function fullscreenSupported(): boolean {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}

let lock: WakeLockSentinel | null = null;

export function wakeLockSupported(): boolean {
  return 'wakeLock' in navigator;
}

async function acquire(): Promise<void> {
  if (!wakeLockSupported() || lock || document.hidden) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => (lock = null));
  } catch {
    // battery saver etc. – try again next time the page becomes visible
  }
}

function release(): void {
  void lock?.release();
  lock = null;
}

export function initScreen(): void {
  const apply = () => (getSettings().keepAwake ? void acquire() : release());
  apply();
  onSettings((_, changed) => changed.includes('keepAwake') && apply());
  // the browser drops the lock when the tab is hidden: take it again
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && getSettings().keepAwake) void acquire();
  });
}
