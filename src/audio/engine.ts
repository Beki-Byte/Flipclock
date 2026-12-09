// One shared AudioContext for the whole app. Browsers only allow sound after
// a user gesture, so the context is created / resumed on the first tap or key.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.6;

export function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (!ctx) return null;
  return { ctx, out: master! };
}

export function setVolume(v: number): void {
  volume = v;
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
}

function unlock(): void {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

export function initAudio(): void {
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) {
    window.addEventListener(ev, unlock, { passive: true });
  }
}

/** true once sound can actually play */
export function audioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}
