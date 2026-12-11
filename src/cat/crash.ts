// "Cat hits the glass" – choreography for the timer alarm (Tom & Jerry style).
//
// The cat does NOT jump on purpose: it gets the fright of its life and is
// flung uncontrolled against the screen. One continuous movement:
//
//  scare 1   sleeps curled up on the clock
//  scare 2   alarm – eyes snap open, "!"            small jolt upwards
//  scare 3   fur bristles – only 0.1 s, a jolt
//  scare 4   flung up in fright                     arc upwards
//  scare 5   in the air, turns towards the screen   apex; cross-fade to fly 1
//  fly 1-2   tumbles head over heels at the screen  grows, rotates
//  fly 3     paws forward, straight at you
//  fly 4     squeezes the eyes shut right before the impact
//  crash 1   KLATSCH – squashed on the glass        shake, splat sound, ~1 s
//  crash 2-4 slides down out of the picture         squeak sound
//  then paw prints + nose smudge stay on the glass and fade (or get wiped)
//
// All frames are pre-aligned by the sprite script: same scale ("unit") and a
// body centre ("center"). Size and position come only from here, frame
// changes only swap pose and face.

import type { Frame } from './sprites';

export interface CrashFrames {
  scare: Frame[]; // 5
  fly: Frame[]; // 4
  crash: Frame[]; // 4: impact + 3 slide frames
}

export interface CrashSetup {
  /** screen size in px */
  W: number;
  H: number;
  /** where the body centre of the sleeping cat (scare 1) is on screen, px */
  startX: number;
  startY: number;
  /** screen px per art px at the start (cat size on the clock) */
  startScale: number;
  frames: CrashFrames;
}

export interface FrameRef {
  anim: keyof CrashFrames;
  index: number;
  alpha: number;
}

export interface Smudge {
  /** screen px */
  x: number;
  y: number;
  kind: 'paw' | 'nose';
  /** px the mark is smeared downwards */
  smear: number;
  /** 0..1 */
  alpha: number;
}

export interface CrashPose {
  phase: 'sleep' | 'scare' | 'flung' | 'fly' | 'impact' | 'slide' | 'done';
  /** one or two frames (two while cross-fading), drawn with their body centre at x/y */
  frames: FrameRef[];
  x: number;
  y: number;
  /** screen px per art px */
  scale: number;
  /** rotation around the body centre, radians */
  rot: number;
  shakeX: number;
  shakeY: number;
  /** true in the first tick after the impact – splat sound */
  impact: boolean;
  /** true while sliding – squeak sound */
  sliding: boolean;
  /** paw prints / nose smudge on the glass (screen coordinates) */
  smudges: Smudge[];
}

// ---- timeline (seconds after the alarm) ----------------------------------
const T = {
  scare2: 0, // eyes open, "!"
  scare3: 0.38, // fur bristles (0.1 s)
  scare4: 0.48, // flung up
  scare5: 0.74, // turning in the air
  fadeStart: 0.9, // cross-fade scare 5 -> fly 1
  fly: 1.0, // flight towards the screen starts
  fly2: 1.2,
  fly3: 1.4,
  fly4: 1.53,
  impact: 1.6, // flight = 0.6 s
  slide: 2.6, // stuck ~1 s
  slideEnd: 4.8,
  smudgeFade: 8.0, // prints start to fade
  done: 9.5,
};
export const CRASH_TIMES = T;

const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const easeOutQuad = (u: number) => 1 - (1 - u) * (1 - u);
const easeInQuad = (u: number) => u * u;
const easeInCubic = (u: number) => u * u * u;
const bezier = (a: number, c: number, b: number, u: number) => (1 - u) ** 2 * a + 2 * (1 - u) * u * c + u * u * b;

export function makeCrash(setup: CrashSetup) {
  const { W, H, frames } = setup;
  const s0 = setup.startScale;
  const imp = frames.crash[0];
  const ref = imp.ref ?? imp.anchor;
  const center = imp.center ?? ref;
  // below / above the body centre for the glass frames (art px)
  const below = frames.crash.map((f) => (f.bottom ?? f.h) - (f.center ?? ref)[1]);
  const above = frames.crash.map((f) => (f.center ?? ref)[1] - (f.top ?? 0));

  // size on the glass: the face fills the screen, the cut-off lower edge of
  // the glass frames always stays below the screen edge
  const minBelow = Math.min(below[0], below[1], below[2]);
  const faceHalf = 80; // art px from the eye midpoint to the side of the head incl. paws
  const s1 = Math.min((W * 0.47) / faceHalf, H / (minBelow + above[0] + 10));
  const x1 = W / 2;
  const y1 = H - minBelow * s1; // body centre on the glass

  // flung-up arc: apex above the clock
  const ax = setup.startX + (x1 - setup.startX) * 0.15;
  // ... but stay on screen when the cat was asleep high up on the clock
  const ay = Math.max(setup.startY - H * 0.28, Math.min(setup.startY - 60, H * 0.15));

  // slide: until even the stars of the last frame are below the screen
  const ySlideEnd = H + above[3] * s1 + 10;
  const lastBelow = below[3];

  // marks left on the glass (from the impact frame), screen px
  const marks = imp.marks ?? {};
  const markPos = (m: [number, number]) => ({ x: x1 + (m[0] - center[0]) * s1, y: y1 + (m[1] - center[1]) * s1 });

  return function pose(t: number): CrashPose {
    const base = { rot: 0, shakeX: 0, shakeY: 0, impact: false, sliding: false, smudges: [] as Smudge[] };
    const one = (anim: keyof CrashFrames, index: number): FrameRef[] => [{ anim, index, alpha: 1 }];

    if (t < 0) {
      return { ...base, phase: 'sleep', frames: one('scare', 0), x: setup.startX, y: setup.startY, scale: s0 };
    }

    if (t < T.scare4) {
      // eyes open: a small jolt up and back; the fur bristles with a second jolt
      const jolt = t < T.scare3 ? Math.sin(clamp01(t / 0.22) * Math.PI) * 10 : Math.sin(clamp01((t - T.scare3) / 0.1) * Math.PI) * 6;
      return {
        ...base,
        phase: 'scare',
        frames: one('scare', t < T.scare3 ? 1 : 2),
        x: setup.startX,
        y: setup.startY - jolt * s0,
        scale: s0,
      };
    }

    if (t < T.fly) {
      // flung up: decelerating arc to the apex
      const u = easeOutQuad(clamp01((t - T.scare4) / (T.fly - T.scare4)));
      const x = bezier(setup.startX, setup.startX, ax, u);
      const y = bezier(setup.startY, ay, ay, u);
      const rot = Math.sin(u * Math.PI) * -0.12;
      const fade = clamp01((t - T.fadeStart) / (T.fly + 0.1 - T.fadeStart));
      const fr: FrameRef[] =
        t < T.scare5 ? one('scare', 3) : fade > 0 ? [{ anim: 'scare', index: 4, alpha: 1 - fade }, { anim: 'fly', index: 0, alpha: fade }] : one('scare', 4);
      return { ...base, phase: 'flung', frames: fr, x, y, scale: s0, rot };
    }

    if (t < T.impact) {
      // flight: from the apex at the glass, smooth growth, faster and faster
      const u = clamp01((t - T.fly) / (T.impact - T.fly));
      const e = easeInCubic(u);
      const scale = s0 * Math.pow(s1 / s0, e);
      const x = bezier(ax, ax + (x1 - ax) * 0.3, x1, easeInQuad(u));
      const y = bezier(ay, ay - H * 0.05, y1, easeInQuad(u));
      // tumbling: strong at first, straightens out before the impact
      const rot = Math.sin(u * Math.PI * 2.2) * 0.45 * (1 - easeInQuad(Math.min(1, u * 1.4)));
      const idx = t < T.fly2 ? 0 : t < T.fly3 ? 1 : t < T.fly4 ? 2 : 3;
      const fade = clamp01((t - T.fly) / 0.1); // finish the cross-fade from scare 5
      const fr: FrameRef[] = fade < 1 ? [{ anim: 'scare', index: 4, alpha: 1 - fade }, { anim: 'fly', index: 0, alpha: fade }] : one('fly', idx);
      return { ...base, phase: 'fly', frames: fr, x, y, scale, rot };
    }

    if (t < T.slide) {
      const since = t - T.impact;
      const amp = since < 0.4 ? 16 * (1 - since / 0.4) : 0;
      return {
        ...base,
        phase: 'impact',
        frames: one('crash', 0),
        x: x1,
        y: y1,
        scale: s1,
        shakeX: Math.sin(since * 95) * amp,
        shakeY: Math.cos(since * 70) * amp * 0.6,
        impact: since < 1 / 60,
      };
    }

    // prints stay where paws and nose touched the glass, smeared by the slide
    const slideU = clamp01((t - T.slide) / (T.slideEnd - T.slide));
    const yNow = y1 + (ySlideEnd - y1) * easeInQuad(slideU);
    const smear = Math.min(60 * s1 * 0.25, (yNow - y1) * 0.35);
    const alpha = 1 - clamp01((t - T.smudgeFade) / (T.done - T.smudgeFade));
    const smudges: Smudge[] = [];
    for (const [name, m] of Object.entries(marks)) {
      const p = markPos(m);
      smudges.push({ ...p, kind: name === 'nose' ? 'nose' : 'paw', smear, alpha });
    }

    if (t < T.slideEnd) {
      // frame 4 at once, 5 a little later, 6 (top of the head) once its cut edge is at the bottom
      const idx = yNow + lastBelow * s1 >= H ? 3 : slideU > 0.3 ? 2 : 1;
      return { ...base, phase: 'slide', frames: one('crash', idx), x: x1, y: yNow, scale: s1, sliding: true, smudges };
    }
    return { ...base, phase: 'done', frames: [], x: x1, y: ySlideEnd, scale: s1, smudges };
  };
}
