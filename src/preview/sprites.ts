// Preview page: every animation of the cat, frame strips for checking order,
// and a small sandbox to throw the yarn ball around.
import { Animator, drawFrame, loadSpriteSet, steps, type SpriteSet } from '../cat/sprites';
import { CRASH_DURATION, crashPose } from '../cat/crash';
import { Yarn, type Platform } from '../cat/yarnPhysics';

const LABELS: Record<string, string> = {
  walk: 'Laufen', sit: 'Sitzen', sleep: 'Schlafen', stand: 'Stehen / Umschauen',
  crouch: 'Ducken (Absprung)', jump: 'Springen', climb: 'Klettern', tumble: 'Runterpurzeln',
  land: 'Bauchlandung', dizzy: 'Verwirrt (Sternchen)',
  groom_paw: 'Putzen: Pfote lecken + Gesicht wischen', groom_fur: 'Putzen: Fell lecken',
  eat: 'Fressen', purr: 'Schnurren (Herzchen)', startle: 'Aufschrecken (!)',
  play_swat: 'Pfote nach Knäuel schlagen', play_pounce: 'Anschleichen + Po-Wackeln + Sprung',
  play_back: 'Auf dem Rücken mit Knäuel', tail_chase: 'Schwanz jagen', roll: 'Rücken rollen',
  zoomies: 'Zoomies', crash: 'Glasscheiben-Crash',
  bowl_empty: 'Napf leer', bowl_full: 'Napf voll', pawprint: 'Pfotenabdrücke',
  yarn_round: 'Wollknäuel rund', yarn_unwound: 'Wollknäuel abgewickelt',
};

const SECTIONS: [string, string[]][] = [
  ['Grundbewegung', ['walk', 'stand', 'sit', 'sleep']],
  ['Springen & Fallen', ['crouch', 'jump', 'climb', 'tumble', 'land', 'dizzy']],
  ['Pflege & Gefühle', ['groom_paw', 'groom_fur', 'eat', 'purr', 'startle']],
  ['Spielen', ['play_swat', 'play_pounce', 'play_back', 'tail_chase', 'roll', 'zoomies']],
  ['Crash (Vollbild, ~128 px)', ['crash']],
  ['Gegenstände', ['bowl_empty', 'bowl_full', 'yarn_round', 'yarn_unwound', 'pawprint']],
];

const state = { scale: 3, paused: false, showYarn: true, showAnchor: false };

interface Card {
  name: string;
  anim: Animator;
  canvas: HTMLCanvasElement;
  figures: HTMLElement[];
  big: boolean;
  pinned: number | null;
  hold: number;
  t: number;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function frameCanvas(set: SpriteSet, file: string, scale: number): HTMLCanvasElement {
  const img = set.images.get(file)!;
  const c = el('canvas', { width: img.width * scale, height: img.height * scale });
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function main(set: SpriteSet) {
  const grid = document.getElementById('grid')!;
  const cards: Card[] = [];
  const yarnImg = set.images.get(set.animations.yarn_round.frames[0].file)!;

  for (const [title, names] of SECTIONS) {
    grid.append(el('h2', { className: 'section' }, title));
    for (const name of names) {
      const a = set.animations[name];
      if (!a) continue;
      const big = name === 'crash';
      const canvas = el('canvas');
      const anim = new Animator(set, name);
      const figures = a.frames.map((f, i) => {
        const fig = el('figure', {}, frameCanvas(set, f.file, big ? 1 : 2), el('figcaption', {}, `${i + 1} · ${f.w}×${f.h}`));
        fig.title = f.file;
        fig.onclick = () => {
          anim.index = i;
          card.pinned = card.pinned === i ? null : i;
        };
        return fig;
      });
      const card: Card = { name, anim, canvas, figures, big, pinned: null, hold: 0, t: 0 };
      cards.push(card);
      let info = `${a.frames.length} Frame${a.frames.length > 1 ? 's' : ''} · ${a.fps} fps · ${a.loop ? 'Schleife' : 'einmal'}`;
      if (a.sequence) info += ` · Reihenfolge: ${steps(a).map((i) => i + 1).join(' ')}`;
      if (big) info = `6 Frames · ${CRASH_DURATION.toFixed(1)} s Ablauf mit Heranfliegen, Wackeln und Runterrutschen`;
      grid.append(
        el('section', { className: 'card' + (big ? ' wide' : '') },
          el('h3', {}, LABELS[name] ?? name, el('code', {}, name)),
          el('div', { className: 'stage' }, canvas),
          el('div', { className: 'meta' }, info),
          el('div', { className: 'strip' }, ...figures),
        ),
      );
    }
  }

  grid.append(el('h2', { className: 'section' }, 'Knäuel-Physik testen'));
  const phys = el('canvas', { id: 'physics' });
  grid.append(
    el('section', { className: 'card wide' },
      el('h3', {}, 'Knäuel greifen, ziehen und werfen', el('code', {}, 'yarnPhysics.ts')),
      el('div', { className: 'meta' }, 'Die grauen Blöcke stehen für Klappblätter. Ein Klick auf einen Block lässt ihn kurz „kippen“, dann fällt das Knäuel durch.'),
      phys,
    ),
  );
  const physics = setupPhysics(phys, set, yarnImg);

  // header controls
  const scaleGroup = document.getElementById('scale')!;
  for (const s of [2, 3, 4]) {
    const b = el('button', { textContent: `×${s}` });
    b.setAttribute('aria-pressed', String(s === state.scale));
    b.onclick = () => {
      state.scale = s;
      scaleGroup.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    };
    scaleGroup.append(b);
  }
  const bgGroup = document.getElementById('bg')!;
  for (const [key, label] of [['dark', 'Dunkel'], ['board', 'Tafel'], ['light', 'Hell']]) {
    const b = el('button', { textContent: label });
    b.setAttribute('aria-pressed', String(key === 'dark'));
    b.onclick = () => {
      document.body.dataset.bg = key;
      bgGroup.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    };
    bgGroup.append(b);
  }
  const pause = document.getElementById('pause') as HTMLButtonElement;
  pause.onclick = () => {
    state.paused = !state.paused;
    pause.textContent = state.paused ? '▶ Weiter' : '⏸ Pause';
  };
  (document.getElementById('showYarn') as HTMLInputElement).onchange = (e) => (state.showYarn = (e.target as HTMLInputElement).checked);
  (document.getElementById('showAnchor') as HTMLInputElement).onchange = (e) => (state.showAnchor = (e.target as HTMLInputElement).checked);

  let last = performance.now();
  const tick = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    for (const c of cards) drawCard(c, set, state.paused ? 0 : dt, yarnImg);
    physics(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function drawCrash(c: Card, set: SpriteSet, dt: number) {
  const a = set.animations.crash;
  const s = Math.max(1, state.scale - 1);
  const w = 200 * s;
  const h = 160 * s;
  if (c.canvas.width !== w || c.canvas.height !== h) {
    c.canvas.width = w;
    c.canvas.height = h;
  }
  const ctx = c.canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  // the "glass": a dark pane with a faint reflection
  ctx.fillStyle = '#0d1118';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.beginPath();
  ctx.moveTo(w * 0.15, 0); ctx.lineTo(w * 0.35, 0); ctx.lineTo(w * 0.1, h); ctx.lineTo(-w * 0.1, h);
  ctx.fill();

  let pose;
  if (c.pinned != null) {
    pose = { frame: c.pinned, scale: 1, slide: 0, shakeX: 0, shakeY: 0, alpha: 1, done: false };
  } else {
    c.t += dt;
    pose = crashPose(c.t);
    if (c.t > CRASH_DURATION + 0.8) c.t = 0;
  }
  const f = a.frames[pose.frame];
  const img = set.images.get(f.file)!;
  const k = s * pose.scale;
  const dw = f.w * k;
  const dh = f.h * k;
  // flying frames are centred, the "on the glass" frames sit on the bottom edge
  const x = w / 2 - dw / 2 + pose.shakeX;
  const yBase = pose.frame < 2 ? h * 0.48 - dh / 2 : h - dh;
  const y = yBase + pose.slide * h + pose.shakeY;
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = pose.alpha;
  ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(dw), Math.round(dh));
  ctx.globalAlpha = 1;
  c.anim.index = pose.frame;
  c.figures.forEach((fig, i) => fig.classList.toggle('active', i === pose.frame));
}

function drawCard(c: Card, set: SpriteSet, dt: number, yarnImg: HTMLImageElement) {
  if (c.name === 'crash') return drawCrash(c, set, dt);
  const a = set.animations[c.name];
  if (c.pinned == null) {
    c.anim.update(dt);
    // non-looping animations: hold the last frame briefly, then restart
    if (c.anim.done) {
      c.hold += dt;
      if (c.hold > 1.2) {
        c.anim.play(c.name, true);
        c.hold = 0;
      }
    }
  } else c.anim.index = c.pinned;

  const s = c.big ? Math.max(1, state.scale - 1) : state.scale;
  // canvas big enough for every frame, aligned on the feet anchor
  // (and for the ghost yarn ball, which may sit outside the frame)
  const yr = Math.ceil(yarnImg.width / 2);
  const left = Math.max(...a.frames.map((f) => Math.max(f.anchor[0], f.yarn ? f.anchor[0] - f.yarn[0] + yr : 0)));
  const right = Math.max(...a.frames.map((f) => Math.max(f.w - f.anchor[0], f.yarn ? f.yarn[0] - f.anchor[0] + yr : 0)));
  const up = Math.max(...a.frames.map((f) => Math.max(f.anchor[1], f.yarn ? f.anchor[1] - f.yarn[1] + yr : 0)));
  const down = Math.max(0, ...a.frames.map((f) => (f.yarn ? f.yarn[1] - f.anchor[1] + yr : 0)));
  const w = (left + right) * s;
  const h = (up + down) * s + 4;
  if (c.canvas.width !== w || c.canvas.height !== h) {
    c.canvas.width = w;
    c.canvas.height = h;
  }
  const ctx = c.canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const f = c.anim.frame;
  const ax = left * s;
  const ay = up * s;
  drawFrame(ctx, set, f, ax, ay, s);
  if (state.showYarn && f.yarn) {
    const yx = ax + (f.yarn[0] - f.anchor[0]) * s;
    const yy = ay + (f.yarn[1] - f.anchor[1]) * s;
    ctx.globalAlpha = 0.85;
    ctx.drawImage(yarnImg, Math.round(yx - (yarnImg.width * s) / 2), Math.round(yy - (yarnImg.height * s) / 2), yarnImg.width * s, yarnImg.height * s);
    ctx.globalAlpha = 1;
  }
  if (state.showAnchor) {
    ctx.fillStyle = '#ff3df2';
    ctx.fillRect(ax - 3, ay - 3, 6, 6);
  }
  c.figures.forEach((fig, i) => fig.classList.toggle('active', i === c.anim.index));
}

function setupPhysics(canvas: HTMLCanvasElement, set: SpriteSet, yarnImg: HTMLImageElement) {
  const ctx = canvas.getContext('2d')!;
  const unwoundImg = set.images.get(set.animations.yarn_unwound.frames[0].file)!;
  const S = 3;
  let W = 0;
  let H = 0;
  let platforms: (Platform & { flipT: number })[] = [];
  const yarn = new Yarn(200, 60, (yarnImg.width * S) / 2);

  const layout = () => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = W;
    canvas.height = H;
    const tile = Math.min(140, W / 7);
    const gap = 10;
    const total = 4 * tile + 3 * gap;
    const x0 = (W - total) / 2;
    platforms = [0, 1, 2, 3].map((i) => ({ x: x0 + i * (tile + gap), y: H - 200, w: tile, enabled: true, flipT: 0 }));
  };
  layout();
  new ResizeObserver(layout).observe(canvas);

  const pos = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] as const;
  };
  canvas.addEventListener('pointerdown', (e) => {
    const [x, y] = pos(e);
    if (yarn.contains(x, y)) {
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      yarn.grab(x, y, e.timeStamp);
      return;
    }
    for (const p of platforms) {
      if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + 150) {
        p.enabled = false;
        p.flipT = 0.6;
      }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = pos(e);
    yarn.drag(x, y, e.timeStamp);
  });
  const up = (e: PointerEvent) => {
    canvas.style.cursor = 'grab';
    yarn.release(e.timeStamp);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  return (dt: number) => {
    for (const p of platforms) {
      if (p.flipT > 0) {
        p.flipT -= dt;
        if (p.flipT <= 0) p.enabled = true;
      }
    }
    yarn.update(dt, platforms, { left: 0, right: W, floor: H - 10 });

    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    // tiles
    for (const p of platforms) {
      const squash = p.enabled ? 1 : Math.abs(Math.cos((1 - p.flipT / 0.6) * Math.PI));
      ctx.fillStyle = '#1c1c1c';
      ctx.fillRect(p.x, p.y, p.w, 150);
      ctx.fillStyle = p.enabled ? '#2a2a2a' : '#3a3320';
      const hh = 75 * squash;
      ctx.fillRect(p.x, p.y + 75 - hh, p.w, hh);
      ctx.fillStyle = '#000';
      ctx.fillRect(p.x, p.y + 74, p.w, 2);
    }
    ctx.fillStyle = '#222';
    ctx.fillRect(0, H - 10, W, 10);
    // ball
    const img = yarn.unwound ? unwoundImg : yarnImg;
    ctx.save();
    ctx.translate(Math.round(yarn.x), Math.round(yarn.y));
    if (yarn.unwound) {
      // the loose thread stays flat on the ground, only flip with direction
      if (yarn.vx < 0) ctx.scale(-1, 1);
      const r = yarn.r;
      ctx.drawImage(img, -r, -img.height * S + r, img.width * S, img.height * S);
    } else {
      // rotate in 45° steps – keeps the pixels crisp
      const step = Math.round(yarn.angle / (Math.PI / 4)) * (Math.PI / 4);
      ctx.rotate(step);
      ctx.drawImage(img, (-img.width * S) / 2, (-img.height * S) / 2, img.width * S, img.height * S);
    }
    ctx.restore();
  };
}

loadSpriteSet('tabby')
  .then(main)
  .catch((err) => {
    document.getElementById('grid')!.append(el('p', { className: 'error' }, String(err)));
  });
