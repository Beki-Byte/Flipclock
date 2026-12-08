// "Cat hits the glass" – choreography for the timer alarm.
//
// 1. the cat sleeps, the alarm rings -> it twitches awake, jumps up with "!"
// 2. it shoots up in fright and tumbles uncontrolled towards the screen
//    (crash frames 1-2), growing smoothly over ~0.6 s, faster and faster
// 3. impact (frame 3) + screen shake
// 4. frames 4-6 while it slides down out of the screen
//
// All crash frames are pre-aligned by the sprite script: same size, eye
// midpoint at the same pixel ("ref"). Growing and sliding happen only here,
// continuously – frame changes only swap the facial expression.

import type { Frame } from './sprites';

export interface CrashSetup {
  /** screen size in px */
  W: number;
  H: number;
  /** eye midpoint of the startled cat on screen (px) and its eye distance (px) */
  startX: number;
  startY: number;
  startEyeDist: number;
  /** the 6 crash frames from sprites.json (with ref/top/bottom) */
  frames: Frame[];
}

export interface CrashPose {
  phase: 'wake' | 'startle' | 'fly' | 'impact' | 'stuck' | 'slide' | 'done';
  /** crash frame index, -1 = the normal startle sprite, -2 = still the sleep sprite */
  frame: number;
  /** where the eye midpoint (frame.ref) goes, px */
  x: number;
  y: number;
  /** screen px per art px */
  scale: number;
  /** rotation around the eye midpoint, radians */
  rot: number;
  /** shake the whole screen by this much */
  shakeX: number;
  shakeY: number;
  /** true only in the first frame after the impact – play the splat sound */
  impact: boolean;
  /** true once the slide started – play the squeak sound while sliding */
  sliding: boolean;
}

const EYE_DIST = 46; // art px, all crash frames are normalized to this

// timeline in seconds after the alarm
const T_WAKE = 0.4; // still lying, twitches from the noise
const T_STARTLE = 0.9; // jumps up with "!", trembles
const T_FLY = 0.6;
const T_IMPACT_HOLD = 0.9;
const T_STUCK = 0.7;
const T_SLIDE = 2.4;

const T0 = T_WAKE + T_STARTLE;
export const CRASH_TIMES = {
  startle: T_WAKE,
  fly: T0,
  impact: T0 + T_FLY,
  stuck: T0 + T_FLY + T_IMPACT_HOLD,
  slide: T0 + T_FLY + T_IMPACT_HOLD + T_STUCK,
  done: T0 + T_FLY + T_IMPACT_HOLD + T_STUCK + T_SLIDE,
};

const easeInCubic = (u: number) => u * u * u;
const easeInQuad = (u: number) => u * u;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

export function makeCrash(setup: CrashSetup) {
  const { W, H, frames } = setup;
  const ref = frames[0].ref ?? frames[0].anchor;
  // how far the content reaches below / above the eye midpoint (art px)
  const below = frames.map((f) => (f.bottom ?? f.h) - ref[1]);
  const above = frames.map((f) => ref[1] - (f.top ?? 0));

  // size on the glass: the face fills the screen, the cut-off lower edge of
  // frames 3-5 always stays below the screen edge
  const minBelow = Math.min(below[2], below[3], below[4]);
  const s1 = Math.min((W * 0.95) / 200, H / (minBelow + 85));
  const x1 = W / 2;
  const y1 = H - minBelow * s1;
  const s0 = setup.startEyeDist / EYE_DIST;

  // the slide ends when even the stars above frame 6 are below the screen
  const ySlideEnd = H + above[5] * s1 + 10;
  // frame 6 is only the top of the head: show it once its cut edge is at the bottom
  const yFrame6 = H - below[5] * s1;

  return function pose(t: number): CrashPose {
    const base = { rot: 0, shakeX: 0, shakeY: 0, impact: false, sliding: false };

    if (t < CRASH_TIMES.startle) {
      // the alarm wakes it: the sleeping cat twitches
      const k = t / T_WAKE;
      const jerk = k < 0.15 ? -3 : Math.sin(t * 60) * 1.5 * (1 - k);
      return { ...base, phase: 'wake', frame: -2, x: setup.startX + jerk, y: setup.startY, scale: s0 };
    }

    if (t < CRASH_TIMES.fly) {
      // startled: jumps up in place with "!" (small hop), then trembles
      const k = (t - CRASH_TIMES.startle) / T_STARTLE;
      const hopK = Math.min(1, k / 0.35);
      const hop = Math.sin(hopK * Math.PI) * setup.startEyeDist * 1.6;
      const shiver = k > 0.35 ? Math.sin(t * 80) * 1.2 : 0;
      return { ...base, phase: 'startle', frame: -1, x: setup.startX + shiver, y: setup.startY - hop, scale: s0 };
    }

    if (t < CRASH_TIMES.impact) {
      const u = clamp01((t - CRASH_TIMES.fly) / T_FLY);
      const e = easeInCubic(u); // gets faster towards the impact
      // size: smooth zoom (log-space so it does not look linear)
      const scale = s0 * Math.pow(s1 / s0, e);
      // path: shoots up first, then rushes at the glass (quadratic Bezier)
      const p = 0.35 * u + 0.65 * easeInQuad(u);
      const cx = setup.startX;
      const cy = Math.min(setup.startY, y1) - H * 0.35;
      const x = (1 - p) ** 2 * setup.startX + 2 * (1 - p) * p * cx + p * p * x1;
      const y = (1 - p) ** 2 * setup.startY + 2 * (1 - p) * p * cy + p * p * y1;
      // uncontrolled tumbling, settles right before the impact
      const rot = Math.sin(u * Math.PI * 2.4) * 0.28 * (1 - e);
      return { ...base, phase: 'fly', frame: u < 0.5 ? 0 : 1, x, y, scale, rot };
    }

    if (t < CRASH_TIMES.stuck) {
      const since = t - CRASH_TIMES.impact;
      const amp = since < 0.45 ? 16 * (1 - since / 0.45) : 0;
      return {
        ...base,
        phase: 'impact',
        frame: 2,
        x: x1,
        y: y1,
        scale: s1,
        shakeX: Math.sin(since * 95) * amp,
        shakeY: Math.cos(since * 70) * amp * 0.6,
        impact: since < 1 / 60,
      };
    }

    if (t < CRASH_TIMES.slide) {
      return { ...base, phase: 'stuck', frame: 3, x: x1, y: y1, scale: s1 };
    }

    if (t < CRASH_TIMES.done) {
      const v = clamp01((t - CRASH_TIMES.slide) / T_SLIDE);
      const y = y1 + (ySlideEnd - y1) * easeInQuad(v); // starts slowly, then slips away
      return { ...base, phase: 'slide', frame: y >= yFrame6 ? 5 : 4, x: x1, y, scale: s1, sliding: true };
    }

    return { ...base, phase: 'done', frame: 5, x: x1, y: ySlideEnd, scale: s1 };
  };
}
