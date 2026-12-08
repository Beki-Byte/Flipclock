// Timeline of the "cat hits the glass" sequence. The six crash frames alone
// look like a slideshow, so every frame gets motion on top: the cat flies
// towards the screen (grows), splats (screen shake), sticks, then slides down.

export interface CrashPose {
  /** index into the crash frames */
  frame: number;
  /** size relative to the final "flat on the glass" size */
  scale: number;
  /** vertical offset as a fraction of the viewport height (positive = down) */
  slide: number;
  /** screen shake offset in px (apply to the whole page) */
  shakeX: number;
  shakeY: number;
  alpha: number;
  /** true in the moment of impact – play the splat sound here */
  impact: boolean;
  done: boolean;
}

interface Step {
  frame: number;
  dur: number;
}

// seconds per frame
const STEPS: Step[] = [
  { frame: 0, dur: 0.32 }, // flying towards the screen
  { frame: 1, dur: 0.28 }, // paws forward, almost there
  { frame: 2, dur: 0.9 }, // KLATSCH – squashed on the glass
  { frame: 3, dur: 0.8 }, // stuck, one eye open
  { frame: 4, dur: 1.1 }, // dizzy, starts to slide
  { frame: 5, dur: 1.3 }, // slides out at the bottom
];

export const CRASH_DURATION = STEPS.reduce((s, x) => s + x.dur, 0);
const IMPACT_AT = STEPS[0].dur + STEPS[1].dur;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

export function crashPose(t: number): CrashPose {
  let acc = 0;
  let i = 0;
  while (i < STEPS.length - 1 && t >= acc + STEPS[i].dur) acc += STEPS[i++].dur;
  const k = Math.min(1, Math.max(0, (t - acc) / STEPS[i].dur)); // progress in step

  let scale = 1;
  let slide = 0;
  let alpha = 1;
  if (i === 0) scale = lerp(0.25, 0.55, easeIn(k));
  else if (i === 1) scale = lerp(0.55, 1.08, easeIn(k));
  else if (i === 2) scale = lerp(1.08, 1, easeOut(Math.min(1, k * 4))); // tiny squash bounce
  else if (i === 3) slide = lerp(0, 0.02, k);
  else if (i === 4) slide = lerp(0.02, 0.18, easeIn(k));
  else {
    slide = lerp(0.18, 0.75, easeIn(k));
    alpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
  }

  // screen shake right after the impact, decaying
  const since = t - IMPACT_AT;
  let shakeX = 0;
  let shakeY = 0;
  if (since >= 0 && since < 0.4) {
    const amp = 14 * (1 - since / 0.4);
    shakeX = Math.sin(since * 90) * amp;
    shakeY = Math.cos(since * 70) * amp * 0.6;
  }

  return {
    frame: STEPS[i].frame,
    scale,
    slide,
    shakeX,
    shakeY,
    alpha,
    impact: since >= 0 && since < 0.05,
    done: t >= CRASH_DURATION,
  };
}
