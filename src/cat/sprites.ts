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
}

export interface Animation {
  frames: Frame[];
  fps: number;
  loop: boolean;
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
  const res = await fetch(`${base}sprites.json`);
  if (!res.ok) throw new Error(`sprites.json für "${cat}" fehlt`);
  const data = (await res.json()) as { cat: string; animations: Record<string, Animation> };
  const images = new Map<string, HTMLImageElement>();
  const files = Object.values(data.animations).flatMap((a) => a.frames.map((f) => f.file));
  await Promise.all(files.map(async (f) => images.set(f, await loadImage(base + f))));
  return { cat: data.cat, animations: data.animations, images };
}

/** Plays one animation of a sprite set; call update(dt) every tick. */
export class Animator {
  name: string;
  index = 0;
  done = false;
  speed = 1;
  private t = 0;

  constructor(private set: SpriteSet, name: string) {
    this.name = name;
  }

  get animation(): Animation {
    return this.set.animations[this.name];
  }

  get frame(): Frame {
    return this.animation.frames[this.index];
  }

  play(name: string, restart = false): void {
    if (name === this.name && !restart) return;
    this.name = name;
    this.index = 0;
    this.t = 0;
    this.done = false;
  }

  update(dt: number): void {
    const a = this.animation;
    if (a.fps <= 0 || a.frames.length < 2 || this.done) return;
    this.t += dt * this.speed;
    const step = 1 / a.fps;
    while (this.t >= step) {
      this.t -= step;
      if (this.index < a.frames.length - 1) this.index++;
      else if (a.loop) this.index = 0;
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
