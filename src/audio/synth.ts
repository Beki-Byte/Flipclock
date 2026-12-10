// Generated sounds (no files needed).
import { audio } from './engine';

let noise: AudioBuffer | null = null;
function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ac.sampleRate) {
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.2), ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

let lastClack = 0;
let burst = 0;

/**
 * "Klack" of one flap leaf landing: a short filtered noise burst (the plastic
 * hitting) plus a tiny low knock. Slightly random every time so many flaps
 * sound like a real board. Many flaps at once are thinned out so it does
 * not get too loud.
 */
export function clack(strength = 1): void {
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  const now = ctx.currentTime;
  // thin out: at most one clack every 12 ms, quieter in a dense burst
  if (now - lastClack < 0.012) {
    burst++;
    return;
  }
  const dense = Math.min(1, burst / 6);
  burst = 0;
  lastClack = now;

  const gain = (0.55 - dense * 0.2) * strength * (0.8 + Math.random() * 0.4);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.playbackRate.value = 0.9 + Math.random() * 0.3;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200 + Math.random() * 1600;
  bp.Q.value = 1.4;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, now);
  env.gain.linearRampToValueAtTime(gain, now + 0.002);
  env.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
  src.connect(bp).connect(env).connect(out);
  src.start(now, Math.random() * 0.1, 0.05);

  // the knock
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190 + Math.random() * 60, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.03);
  const og = ctx.createGain();
  og.gain.setValueAtTime(gain * 0.5, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
  osc.connect(og).connect(out);
  osc.start(now);
  osc.stop(now + 0.04);
}

// ---------- timer done: a soft chime ----------
let alarmTimer = 0;
let alarmStop = 0;

/** one soft bell tone: sine with a gentle attack and a long fade */
function bell(at: number, freq: number, vol: number): void {
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  for (const [mult, part] of [
    [1, 1],
    [2.01, 0.25], // a little shimmer
  ] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol * part, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 1.9);
  }
}

/** A friendly "ding-ding-dong" every 4 seconds, starting quiet, stops by itself after 1 minute. */
export function startAlarmSound(): void {
  stopAlarmSound();
  let n = 0;
  const ring = () => {
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime + 0.02;
    const vol = Math.min(0.22, 0.1 + n * 0.03); // grows a little, never loud
    bell(t, 1046.5, vol); // C6
    bell(t + 0.28, 1318.5, vol); // E6
    bell(t + 0.56, 1568, vol * 1.1); // G6
    n++;
  };
  ring();
  alarmTimer = window.setInterval(ring, 4000);
  alarmStop = window.setTimeout(stopAlarmSound, 60 * 1000);
  navigator.vibrate?.([120, 120, 120]);
}

export function stopAlarmSound(): void {
  clearInterval(alarmTimer);
  clearTimeout(alarmStop);
  navigator.vibrate?.(0);
}
