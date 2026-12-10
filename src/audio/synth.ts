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

// ---------- alarm ----------
let alarmTimer = 0;
let alarmStop = 0;

function beep(at: number, freq: number, len: number): void {
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.5, at + 0.01);
  g.gain.setValueAtTime(0.5, at + len - 0.03);
  g.gain.linearRampToValueAtTime(0, at + len);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + len + 0.02);
}

/** "Beep-beep … beep-beep" every second until stopAlarmSound() (max. 2 minutes). */
export function startAlarmSound(): void {
  stopAlarmSound();
  const ring = () => {
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime + 0.02;
    beep(t, 880, 0.12);
    beep(t + 0.18, 880, 0.12);
    beep(t + 0.36, 1320, 0.2);
  };
  ring();
  alarmTimer = window.setInterval(ring, 1200);
  alarmStop = window.setTimeout(stopAlarmSound, 2 * 60 * 1000);
  navigator.vibrate?.([300, 150, 300, 150, 600]);
}

export function stopAlarmSound(): void {
  clearInterval(alarmTimer);
  clearTimeout(alarmStop);
  navigator.vibrate?.(0);
}
