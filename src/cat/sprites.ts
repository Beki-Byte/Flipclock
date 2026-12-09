// Loading and playing the cat sprite sets produced by scripts/extract_sprites.py
import { asset } from '../lib/paths';

export interface Frame {
  file: string;
  w: number;
  h: number;
  /** feet position inside the frame (art pixels) – frames are aligned on this point */
  anchor: [number, number];
  /** centre of the (cut out) yarn ball in this frame, art pixels – the physics ball goes here */
  yarn?: [number, number];
  /** the yarn is drawn inside this frame (paw on it / held) – hide the physics ball */
  yarnInFrame?: boolean;
  /** bottom centre of the bowl drawn in this frame (eat), art px */
  bowl?: [number, number];
  /** crash frames: eye midpoint all frames are aligned on, and content top/bottom */
  ref?: [number, number];
  top?: number;
  bottom?: number;
  /** body centre (art px) – crash frames are all drawn around this point */
  center?: [number, number];
  /** named points, e.g. paws and nose on the glass */
  marks?: Record<string, [number, number]>;
  /** frame borrowed from another animation, e.g. "walk 1" */
  borrowed?: string;
}

export interface Animation {
  frames: Frame[];
  fps: number;
  loop: boolean;
  /** optional play order of frame indices, e.g. [0,1,0,1,2] – default: 0..n-1 */
  sequence?: number[];
  /** optional seconds per step of the sequence (overrides fps) */
  durations?: number[];
  /** walking speed in art px per second (walk) */
  speed?: number;
  /** walk: the cat moves exactly this many art px per frame change */
  stepPx?: number;
  /** eye midpoint x,y and eye distance in art px (startle -> crash hand-over) */
  eyes?: [number, number, number];
}

export function steps(a: Animation): number[] {
  return a.sequence ?? a.frames.map((_, i) => i);
}

export interface SpriteSet {
  cat: string;
  animations: Record<string, Animation>;
  images: Map<string, HTMLImageElement>;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Bild nicht gefunden: ${src}`));
    img.src = src;
  });
}

export async function loadSpriteSet(cat: string): Promise<SpriteSet> {
  const base = asset(`cats/${cat}/`);
  // no-cache: always ask the server, so an updated sprite set is never mixed with old files
  const res = await fetch(`${base}sprites.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`sprites.json für "${cat}" fehlt`);
  const data = (await res.json()) as { cat: string; version?: string; animations: Record<string, Animation> };
  const v = data.version ? `?v=${data.version}` : '';
  const images = new Map<string, HTMLImageElement>();
  const files = Object.values(data.animations).flatMap((a) => a.frames.map((f) => f.file));
  await Promise.all(files.map(async (f) => images.set(f, await loadImage(base + f + v))));
  return { cat: data.cat, animations: data.animations, images };
}

/** Plays one animation of a sprite set; call update(dt) every tick. */
export class Animator {
  name: string;
  /** position in the play sequence */
  pos = 0;
  done = false;
  speed = 1;
  private t = 0;

  constructor(private set: SpriteSet, name: string) {
    this.name = name;
  }

  get animation(): Animation {
    return this.set.animations[this.name];
  }

  /** index into animation.frames of the frame shown now */
  get index(): number {
    return steps(this.animation)[this.pos];
  }

  /** jump to the first step that shows frame i */
  set index(i: number) {
    const p = steps(this.animation).indexOf(i);
    this.pos = p < 0 ? 0 : p;
    this.t = 0;
  }

  get frame(): Frame {
    return this.animation.frames[this.index];
  }

  play(name: string, restart = false): void {
    if (name === this.name && !restart) return;
    this.name = name;
    this.pos = 0;
    this.t = 0;
    this.done = false;
  }

  private stepTime(a: Animation): number {
    return a.durations?.[this.pos] ?? (a.fps > 0 ? 1 / a.fps : Infinity);
  }

  update(dt: number): void {
    const a = this.animation;
    const n = steps(a).length;
    if (n < 2 || this.done || (a.fps <= 0 && !a.durations)) return;
    this.t += dt * this.speed;
    while (this.t >= this.stepTime(a)) {
      this.t -= this.stepTime(a);
      if (this.pos < n - 1) this.pos++;
      else if (a.loop) this.pos = 0;
      else {
        this.done = true;
        break;
      }
    }
  }
}

/**
 * Draws a frame so that its anchor (feet) lands on (x, y).
 * scale must be a whole number to keep the pixel look.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  set: SpriteSet,
  frame: Frame,
  x: number,
  y: number,
  scale: number,
  flip = false,
): void {
  const img = set.images.get(frame.file);
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  const s = Math.max(1, Math.round(scale));
  const ax = flip ? frame.w - frame.anchor[0] : frame.anchor[0];
  const dx = Math.round(x - ax * s);
  const dy = Math.round(y - frame.anchor[1] * s);
  if (flip) {
    ctx.save();
    ctx.translate(dx + frame.w * s, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, frame.w * s, frame.h * s);
    ctx.restore();
  } else {
    ctx.drawImage(img, dx, dy, frame.w * s, frame.h * s);
  }
}
