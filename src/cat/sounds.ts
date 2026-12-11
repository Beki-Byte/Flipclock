// Cat sounds: purring (recorded), splat and squeak (generated) for the crash.
import { audio } from '../audio/engine';
import { asset } from '../lib/paths';

let purrBuf: AudioBuffer | null = null;
let purrLoading: Promise<AudioBuffer | null> | null = null;
let purrNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

async function purrBuffer(): Promise<AudioBuffer | null> {
  if (purrBuf) return purrBuf;
  const a = audio();
  if (!a) return null;
  purrLoading ??= fetch(asset('sounds/purr.mp3'))
    .then((r) => r.arrayBuffer())
    .then((d) => a.ctx.decodeAudioData(d))
    .then((b) => (purrBuf = b))
    .catch(() => null);
  return purrLoading;
}

/** soft purring for `seconds` (fades in and out) */
export async function purr(seconds = 3.5, volume = 0.5): Promise<void> {
  const buf = await purrBuffer();
  const a = audio();
  if (!buf || !a) return;
  stopPurr();
  const { ctx, out } = a;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.4);
  gain.gain.setValueAtTime(volume, t + Math.max(0.5, seconds - 0.8));
  gain.gain.linearRampToValueAtTime(0, t + seconds);
  src.connect(gain).connect(out);
  src.start(t, Math.random() * Math.max(0, buf.duration - seconds));
  src.stop(t + seconds + 0.05);
  purrNode = { src, gain };
}

export function stopPurr(): void {
  const a = audio();
  if (!purrNode || !a) return;
  purrNode.gain.gain.setTargetAtTime(0, a.ctx.currentTime, 0.1);
  purrNode.src.stop(a.ctx.currentTime + 0.4);
  purrNode = null;
}

let noise: AudioBuffer | null = null;
function noiseBuf(ctx: BaseAudioContext): AudioBuffer {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** KLATSCH: a soft body hitting glass – low thump + a short wet slap */
export function splat(): void {
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  const t = ctx.currentTime + 0.01;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.9, t + 0.01);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.4);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1200;
  bp.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.7, t + 0.005);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  n.connect(bp).connect(ng).connect(out);
  n.start(t, 0, 0.15);
}

/** squeak like a finger on glass, while sliding down (stuttering pitch) */
export function squeak(seconds = 2): void {
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  const t = ctx.currentTime + 0.02;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const lp = ctx.createBiquadFilter();
  lp.type = 'bandpass';
  lp.frequency.value = 1800;
  lp.Q.value = 3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  // stick-slip: little bursts with rising and falling pitch
  const bursts = Math.max(3, Math.round(seconds * 3));
  for (let i = 0; i < bursts; i++) {
    const s = t + (i * seconds) / bursts;
    const len = (seconds / bursts) * (0.55 + Math.random() * 0.3);
    const f = 900 + Math.random() * 500;
    o.frequency.setValueAtTime(f, s);
    o.frequency.linearRampToValueAtTime(f * (1.25 + Math.random() * 0.2), s + len);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(0.09, s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, s + len);
  }
  o.connect(lp).connect(g).connect(out);
  o.start(t);
  o.stop(t + seconds + 0.1);
}
