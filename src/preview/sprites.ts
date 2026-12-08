// Preview page: every animation of the cat, frame strips for checking order,
// and a small sandbox to throw the yarn ball around.
import { Animator, drawFrame, loadSpriteSet, steps, type SpriteSet } from '../cat/sprites';
import { CRASH_TIMES, makeCrash, type CrashPose } from '../cat/crash';
import { CAT_SCALE, VARIANTS, pickVariant } from '../cat/config';
import { Yarn, type Platform } from '../cat/yarnPhysics';

const LABELS: Record<string, string> = {
  walk: 'Laufen', sit: 'Sitzen', sleep: 'Schlafen', stand: 'Stehen / Umschauen',
  crouch: 'Ducken (Absprung)', jump: 'Springen', climb: 'Klettern', tumble: 'Runterpurzeln',
  land: 'Bauchlandung', dizzy: 'Verwirrt (Sternchen)',
  groom_paw: 'Putzen: Pfote lecken + Gesicht wischen', groom_fur: 'Putzen: Fell lecken',
  eat: 'Fressen', purr: 'Schnurren (Herzchen)', startle: 'Aufschrecken (!)',
  play_swat: 'Pfote nach Knäuel schlagen', play_pounce: 'Anschleichen + Po-Wackeln + Sprung',
  play_back: 'Auf dem Rücken mit Knäuel', tail_chase: 'Schwanz jagen – Version 1 (Drehung)', tail_catch: 'Schwanz jagen – Version 2 (seitlich)', tail_random: 'Schwanz jagen – zufällig (so in der App)', roll: 'Rücken rollen',
  zoomies: 'Zoomies', crash: 'Glasscheiben-Crash',
  bowl_empty: 'Napf leer', bowl_full: 'Napf voll', pawprint: 'Pfotenabdrücke',
  yarn_round: 'Wollknäuel rund', yarn_unwound: 'Wollknäuel abgewickelt',
};

const SECTIONS: [string, string[]][] = [
  ['Grundbewegung', ['walk', 'stand', 'sit', 'sleep']],
  ['Springen & Fallen', ['crouch', 'jump', 'climb', 'tumble', 'land', 'dizzy']],
  ['Pflege & Gefühle', ['groom_paw', 'groom_fur', 'eat', 'purr', 'startle']],
  ['Spielen', ['play_swat', 'play_pounce', 'play_back', 'tail_random', 'tail_chase', 'tail_catch', 'roll', 'zoomies']],
  ['Timer-Ende: Glasscheiben-Crash', ['crash']],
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
  label?: HTMLElement;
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
      if (name === 'tail_random') {
        const first = pickVariant('tail');
        const canvas = el('canvas');
        const label = el('div', { className: 'meta' });
        const card: Card = { name, anim: new Animator(set, first), canvas, figures: [], big: false, pinned: null, hold: 0, t: 0, label };
        cards.push(card);
        grid.append(
          el('section', { className: 'card' },
            el('h3', {}, LABELS[name], el('code', {}, VARIANTS.tail.join(' / '))),
            el('div', { className: 'stage' }, canvas),
            label,
          ),
        );
        continue;
      }
      const a = set.animations[name];
      if (!a) continue;
      const big = name === 'crash';
      const canvas = el('canvas');
      const anim = new Animator(set, name);
      const figures = a.frames.map((f, i) => {
        const fig = el('figure', {}, frameCanvas(set, f.file, big ? 1 : 2), el('figcaption', {}, f.borrowed ? `${i + 1} · aus ${f.borrowed.replace('walk', 'Laufen')}` : f.yarnInFrame ? `${i + 1} · Knäuel im Bild` : `${i + 1} · ${f.w}×${f.h}`));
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
      if (big) info = `Schläft → Alarm → Aufschrecken (!) → fliegt trudelnd heran (0,6 s, immer schneller) → Aufprall + Wackeln → klebt → rutscht runter. Gesamt ${(CRASH_TIMES.done + 2.5).toFixed(1)} s, läuft in Schleife. Frames: alle gleich groß, an der Augenmitte ausgerichtet.`;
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

// Crash scene: a little "screen" with a flip clock, the cat sleeps on a tile,
// the alarm rings and the crash choreography from crash.ts plays.
const SCENE_W = 720;
const SCENE_H = 440;
const SLEEP_TIME = 2.5;

function drawCrash(c: Card, set: SpriteSet, dt: number) {
  const A = set.animations;
  if (c.canvas.width !== SCENE_W) {
    c.canvas.width = SCENE_W;
    c.canvas.height = SCENE_H;
    c.canvas.style.width = '100%';
    c.canvas.style.maxWidth = SCENE_W + 'px';
  }
  const ctx = c.canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const S = CAT_SCALE; // cat size on the clock
  const feetX = 250;
  const feetY = 300; // top of the tile

  const startle = A.startle.frames[0];
  const eyes = A.startle.eyes ?? [startle.anchor[0], startle.anchor[1] / 2, 12];
  const crash = makeCrash({
    W: SCENE_W,
    H: SCENE_H,
    startX: feetX + (eyes[0] - startle.anchor[0]) * S,
    startY: feetY + (eyes[1] - startle.anchor[1]) * S,
    startEyeDist: eyes[2] * S,
    frames: A.crash.frames,
  });

  if (c.pinned == null) c.t += dt;
  const loop = SLEEP_TIME + CRASH_TIMES.done + 1.2;
  if (c.t > loop) c.t = 0;
  const tc = c.t - SLEEP_TIME; // time since the alarm
  const pose = c.pinned != null ? null : tc >= 0 ? crash(tc) : null;

  ctx.save();
  ctx.clearRect(0, 0, SCENE_W, SCENE_H);
  if (pose) ctx.translate(Math.round(pose.shakeX), Math.round(pose.shakeY));
  // screen + clock
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(-20, -20, SCENE_W + 40, SCENE_H + 40);
  const tiles = ['0', '7', '3', '0'];
  tiles.forEach((d, i) => {
    const x = 150 + i * 110 + (i > 1 ? 30 : 0);
    ctx.fillStyle = '#16181d';
    ctx.fillRect(x, feetY, 96, 120);
    ctx.fillStyle = '#000';
    ctx.fillRect(x, feetY + 59, 96, 2);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 84px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d, x + 48, feetY + 90);
  });
  // the cat on the clock
  const startX = feetX + (eyes[0] - startle.anchor[0]) * S;
  const startY = feetY + (eyes[1] - startle.anchor[1]) * S;
  const sleepFrame = A.sleep.frames[Math.floor(c.t / 1.4) % A.sleep.frames.length];
  if (!pose) {
    drawFrame(ctx, set, sleepFrame, feetX, feetY, S);
    ctx.fillStyle = '#9aa0aa';
    ctx.font = '20px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText('z', feetX + 40, feetY - 60 - (c.t % 1.5) * 10);
    ctx.fillText('z', feetX + 52, feetY - 78 - ((c.t + 0.7) % 1.5) * 10);
  } else if (pose.frame === -2) {
    drawFrame(ctx, set, sleepFrame, feetX + (pose.x - startX), feetY + (pose.y - startY), S);
  } else if (pose.frame === -1) {
    drawFrame(ctx, set, startle, feetX + (pose.x - startX), feetY + (pose.y - startY), S);
  }
  // alarm text
  if (tc >= 0 && tc < CRASH_TIMES.fly && Math.floor(tc * 8) % 2 === 0) {
    ctx.fillStyle = '#ff5a5a';
    ctx.font = 'bold 30px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('⏰ RRRING!', 560, 260);
  }
  // the flying / squashed cat
  if (pose && pose.frame >= 0 && pose.phase !== 'done') {
    const f = A.crash.frames[pose.frame];
    const img = set.images.get(f.file)!;
    const ref = f.ref ?? f.anchor;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.rot);
    ctx.drawImage(img, -ref[0] * pose.scale, -ref[1] * pose.scale, f.w * pose.scale, f.h * pose.scale);
    ctx.restore();
  }
  ctx.restore();
  // which step is playing
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 18px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText(phaseLabel(pose), 14, 28);

  // pinned frame: show it alone, aligned
  if (c.pinned != null) {
    const f = A.crash.frames[c.pinned];
    const img = set.images.get(f.file)!;
    ctx.fillStyle = 'rgba(11,13,18,0.85)';
    ctx.fillRect(0, 0, SCENE_W, SCENE_H);
    const k = Math.min(SCENE_W / f.w, SCENE_H / f.h);
    ctx.drawImage(img, (SCENE_W - f.w * k) / 2, (SCENE_H - f.h * k) / 2, f.w * k, f.h * k);
  }
  const shown = pose ? pose.frame : -2;
  c.figures.forEach((fig, i) => fig.classList.toggle('active', i === (c.pinned ?? shown)));
}

function phaseLabel(pose: CrashPose | null): string {
  if (!pose) return '1 · schläft auf der Uhr';
  return {
    wake: '2 · Alarm! – zuckt zusammen',
    startle: '3 · springt erschrocken auf (!)',
    fly: '4 · schießt hoch, fliegt trudelnd auf den Bildschirm zu',
    impact: '5 · KLATSCH – Aufprall',
    stuck: '6 · klebt an der Scheibe',
    slide: '7 · rutscht langsam runter',
    done: '8 · weg (hier kommen in Etappe 8 die Pfotenabdrücke)',
  }[pose.phase];
}

function drawCard(c: Card, set: SpriteSet, dt: number, yarnImg: HTMLImageElement) {
  if (c.name === 'crash') return drawCrash(c, set, dt);
  if (c.name === 'tail_random') {
    // play one full round of the current version, then pick a random one
    const cur = set.animations[c.anim.name];
    const round = steps(cur).length / cur.fps;
    c.hold += dt;
    if (c.hold >= round + 0.6) {
      c.anim.play(pickVariant('tail', c.anim.name), true);
      c.hold = 0;
    }
    if (c.label) c.label.textContent = `Gerade: ${LABELS[c.anim.name]} · wechselt nach jeder Runde zufällig`;
  }
  const a = set.animations[c.anim.name];
  if (c.pinned == null) {
    c.anim.update(dt);
    // non-looping animations: hold the last frame briefly, then restart
    if (c.anim.done) {
      c.hold += dt;
      if (c.hold > 1.2) {
        c.anim.play(c.anim.name, true);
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
