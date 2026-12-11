// Timer end: the cat gets the fright of its life and crashes into the screen
// (choreography in crash.ts), slides down, leaves paw prints and a nose
// smudge on the "glass" that fade or can be wiped away.
import { CRASH_TIMES, makeCrash, type Smudge } from './crash';
import { CAT_SCALE } from './config';
import { loadSpriteSet, type SpriteSet } from './sprites';
import { splat, squeak } from './sounds';
import { getSettings } from '../settings';
import type { ClockCat } from './ClockCat';

let set: SpriteSet | null = null;
let running = false;

export function crashRunning(): boolean {
  return running;
}

let printCache: HTMLCanvasElement | null = null;
/** paw print on glass: only the pads of the paw print sprite, light and greasy */
function printShape(s: SpriteSet): HTMLCanvasElement {
  if (printCache) return printCache;
  const paw = s.images.get(s.animations.pawprint.frames[0].file)!;
  const c = Object.assign(document.createElement('canvas'), { width: paw.width, height: paw.height });
  const ctx = c.getContext('2d')!;
  ctx.drawImage(paw, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const lum = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
    const pad = d.data[i + 3] > 0 && lum < 110;
    d.data[i] = 220;
    d.data[i + 1] = 224;
    d.data[i + 2] = 230;
    d.data[i + 3] = pad ? 255 : 0;
  }
  ctx.putImageData(d, 0, 0);
  printCache = c;
  return c;
}

function drawSmudges(ctx: CanvasRenderingContext2D, s: SpriteSet, smudges: Smudge[], scale: number, erase: HTMLCanvasElement): void {
  const tint = printShape(s);
  for (const m of smudges) {
    ctx.save();
    ctx.filter = 'blur(1px)';
    if (m.kind === 'paw') {
      const w = 30 * scale;
      const h = (w * tint.height) / tint.width;
      const steps = 6;
      for (let i = steps; i >= 0; i--) {
        ctx.globalAlpha = m.alpha * (i === 0 ? 0.42 : 0.1 * (1 - i / steps));
        ctx.drawImage(tint, m.x - w / 2, m.y - h / 2 + (m.smear * i) / steps, w, h);
      }
    } else {
      const r = 9 * scale;
      ctx.globalAlpha = 0.33 * m.alpha;
      const g = ctx.createRadialGradient(m.x, m.y, 1, m.x, m.y, r);
      g.addColorStop(0, 'rgba(235,200,205,0.9)');
      g.addColorStop(1, 'rgba(235,200,205,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + m.smear * 0.3, r * 1.2, r + m.smear * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(erase, 0, 0);
  ctx.restore();
}

/**
 * Play the crash. getCat: the clock cat if the clock is on screen (the crash
 * starts where it is), otherwise the cat comes from the bottom of the screen.
 */
export async function playCrash(getCat: () => ClockCat | null): Promise<void> {
  if (running || !getSettings().catEnabled) return;
  running = true;
  try {
    set ??= await loadSpriteSet('tabby');
  } catch {
    running = false;
    return;
  }
  const A = set.animations;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cat = getCat();
  const pose = cat?.pose();
  const frames = { scare: A.scare.frames, fly: A.fly.frames, crash: A.crash.frames };
  const f0 = frames.scare[0];
  const sleep0 = A.sleep.frames[0];
  const s0 = (sleep0.w * CAT_SCALE) / f0.w; // same size as the cat on the clock
  const feetX = pose?.visible ? pose.x : W / 2;
  const feetY = pose?.visible ? pose.y : H - 80;
  const c0 = f0.center ?? f0.anchor;
  const crash = makeCrash({ W, H, startX: feetX, startY: feetY - (f0.h - c0[1]) * s0, startScale: s0, frames });
  cat?.setHidden(true);

  const canvas = document.createElement('canvas');
  canvas.className = 'crash-layer';
  canvas.width = W;
  canvas.height = H;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const erase = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const app = document.getElementById('app')!;
  // wipe with finger or mouse; a plain tap goes through to what is below
  // (e.g. the OK button of the timer note)
  let down: { x: number; y: number; moved: number } | null = null;
  const rub = (x: number, y: number) => {
    const ec = erase.getContext('2d')!;
    ec.fillStyle = '#fff';
    ec.beginPath();
    ec.arc(x, y, 38, 0, Math.PI * 2);
    ec.fill();
  };
  const wipe = (e: PointerEvent) => {
    if (e.type === 'pointerdown') {
      down = { x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture?.(e.pointerId);
    }
    if (!down) return;
    down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
    rub(e.clientX, e.clientY);
  };
  const lift = (e: PointerEvent) => {
    if (down && down.moved < 8) {
      canvas.style.pointerEvents = 'none';
      const under = document.elementFromPoint(e.clientX, e.clientY);
      canvas.style.pointerEvents = '';
      (under as HTMLElement | null)?.click();
    }
    down = null;
  };
  let wiping = false;
  let sliding = false;
  let back = false;
  const t0 = performance.now();

  await new Promise<void>((done) => {
    const frame = () => {
      const t = (performance.now() - t0) / 1000;
      const p = crash(t);
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      app.style.transform = p.shakeX || p.shakeY ? `translate(${Math.round(p.shakeX)}px, ${Math.round(p.shakeY)}px)` : '';
      if (p.impact) splat();
      if (p.sliding && !sliding) {
        sliding = true;
        squeak(CRASH_TIMES.slideEnd - CRASH_TIMES.slide);
      }
      // prints stay on the glass: wipeable from now on
      if (p.smudges.length) {
        if (!wiping) {
          wiping = true;
          canvas.classList.add('wipe');
          canvas.addEventListener('pointerdown', wipe);
          canvas.addEventListener('pointermove', wipe);
          canvas.addEventListener('pointerup', lift);
          canvas.addEventListener('pointercancel', () => (down = null));
        }
        drawSmudges(ctx, set!, p.smudges, p.scale, erase);
      }
      for (const fr of p.frames) {
        const f = frames[fr.anim][fr.index];
        const img = set!.images.get(f.file)!;
        const cen = f.center ?? f.anchor;
        ctx.save();
        ctx.globalAlpha = fr.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(img, -cen[0] * p.scale, -cen[1] * p.scale, f.w * p.scale, f.h * p.scale);
        ctx.restore();
      }
      // the cat is back on the clock (dizzy) while the prints are still on the glass
      if (!back && t > CRASH_TIMES.slideEnd + 0.3) {
        back = true;
        cat?.setHidden(false, true);
      }
      if (t >= CRASH_TIMES.done) {
        done();
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  app.style.transform = '';
  canvas.remove();
  if (!back) cat?.setHidden(false, true);
  running = false;
}
