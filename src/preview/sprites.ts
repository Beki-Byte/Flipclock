// Preview page: every animation of the cat, frame strips for checking order,
// and a small sandbox to throw the yarn ball around.
import { Animator, drawFrame, loadSpriteSet, steps, type SpriteSet } from '../cat/sprites';
import { CRASH_TIMES, makeCrash, type CrashPose, type Smudge } from '../cat/crash';
import { CAT_SCALE, VARIANTS, pickVariant } from '../cat/config';
import { Yarn, type Platform } from '../cat/yarnPhysics';

const LABELS: Record<string, string> = {
  walk: 'Laufen (Beine per Skript animiert)', walk_ai: 'Laufen – alte KI-Bilder, nur zum Vergleich', sit: 'Sitzen', sleep: 'Schlafen', stand: 'Stehen / Umschauen',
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
  ['Grundbewegung', ['walk', 'walk_ai', 'stand', 'sit', 'sleep']],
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
  error?: string;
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
      if (big) {
        // all crash frames in playing order: scare 1-5, fly 1-4, glass 1-4
        const groups: [string, string][] = [['scare', 'Schreck'], ['fly', 'Flug'], ['crash', 'Glas']];
        const figures = groups.flatMap(([key, label]) =>
          set.animations[key].frames.map((f, i) => {
            const thumb = frameCanvas(set, f.file, 1);
            thumb.style.width = '90px';
            const fig = el('figure', {}, thumb, el('figcaption', {}, `${label} ${i + 1}`));
            fig.dataset.key = `${key}:${i}`;
            return fig;
          }),
        );
        const card: Card = { name, anim: new Animator(set, name), canvas, figures, big, pinned: null, hold: 0, t: 0 };
        cards.push(card);
        grid.append(
          el('section', { className: 'card wide' },
            el('h3', {}, LABELS[name] ?? name, el('code', {}, 'crash.ts')),
            el('div', { className: 'stage' }, canvas),
            el('div', { className: 'meta' }, `Durchgehende Bewegung, Größe und Position nur per Code. Alle Frames haben dieselbe Größe und sind an der Körpermitte ausgerichtet. Flug 0,6 s, wird zum Aufprall hin schneller. Ab Alarm bis die Abdrücke weg sind: ${CRASH_TIMES.done.toFixed(1)} s.`),
            el('div', { className: 'strip' }, ...figures),
          ),
        );
        continue;
      }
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
      let extra: HTMLElement | null = null;
      if (name === 'walk') {
        // tempo = frames per second; legs and movement speed up together, so
        // the planted paws never slide (the cat moves stepPx per frame)
        const val = document.createElement('span');
        val.textContent = String(a.fps);
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '4';
        slider.max = '16';
        slider.value = String(a.fps);
        slider.oninput = () => {
          a.fps = Number(slider.value);
          val.textContent = slider.value;
        };
        extra = document.createElement('label');
        extra.className = 'meta';
        extra.append('Tempo (Bilder pro Sekunde): ', slider, val, ' – Beine und Fortbewegung werden zusammen schneller, die Pfoten rutschen nie');
      }
      let info = `${a.frames.length} Frame${a.frames.length > 1 ? 's' : ''} · ${a.fps} fps · ${a.loop ? 'Schleife' : 'einmal'}`;
      if (a.sequence) info += ` · Reihenfolge: ${steps(a).map((i) => i + 1).join(' ')}`;
      grid.append(
        el('section', { className: 'card' + (big || name === 'walk' || name === 'walk_ai' ? ' wide' : '') },
          el('h3', {}, LABELS[name] ?? name, el('code', {}, name)),
          el('div', { className: 'stage' }, canvas),
          el('div', { className: 'meta' }, info),
          ...(extra ? [extra] : []),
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
    // the first animation timestamp can be slightly earlier than `last` -> never go backwards
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    for (const c of cards) {
      if (c.error) continue;
      try {
        drawCard(c, set, state.paused ? 0 : dt, yarnImg);
      } catch (err) {
        // one broken card must not stop all the others
        c.error = String(err);
        c.canvas.replaceWith(el('p', { className: 'error' }, `Fehler: ${c.error}`));
        console.error(c.name, err);
      }
    }
    physics(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Crash scene: a little "screen" with a flip clock. The cat sleeps on a tile,
// the alarm rings and the crash choreography from crash.ts plays.
// Paw prints can be wiped away with the finger / mouse.
const SCENE_W = 720;
const SCENE_H = 440;
const SLEEP_TIME = 2.0;

interface SceneState {
  erase: HTMLCanvasElement; // where the user wiped (white = wiped)
  smudge: HTMLCanvasElement; // prints, rebuilt every frame
  lastLoop: number;
}
const scenes = new WeakMap<Card, SceneState>();
/** for recording a video: force the scene time (seconds since start), null = run normally */
let forcedTime: number | null = null;
(window as unknown as { __crashTime: (t: number | null) => void }).__crashTime = (t) => (forcedTime = t);

function sceneState(c: Card): SceneState {
  let st = scenes.get(c);
  if (!st) {
    const mk = () => Object.assign(document.createElement('canvas'), { width: SCENE_W, height: SCENE_H });
    st = { erase: mk(), smudge: mk(), lastLoop: 0 };
    scenes.set(c, st);
    // wipe gesture
    const wipe = (e: PointerEvent) => {
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      const r = c.canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * SCENE_W;
      const y = ((e.clientY - r.top) / r.height) * SCENE_H;
      const ctx = st!.erase.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, 34, 0, Math.PI * 2);
      ctx.fill();
    };
    c.canvas.style.touchAction = 'none';
    c.canvas.addEventListener('pointerdown', wipe);
    c.canvas.addEventListener('pointermove', wipe);
  }
  return st;
}

let printCache: HTMLCanvasElement | null = null;
/** paw print on glass: only the pads of the paw print sprite, light and greasy */
function printShape(set: SpriteSet): HTMLCanvasElement {
  if (printCache) return printCache;
  const paw = set.images.get(set.animations.pawprint.frames[0].file)!;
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

function drawSmudges(st: SceneState, set: SpriteSet, smudges: Smudge[], s1: number) {
  const ctx = st.smudge.getContext('2d')!;
  ctx.clearRect(0, 0, SCENE_W, SCENE_H);
  if (!smudges.length) return;
  const tint = printShape(set);
  for (const m of smudges) {
    ctx.save();
    ctx.globalAlpha = 0.33 * m.alpha;
    ctx.filter = 'blur(1px)';
    if (m.kind === 'paw') {
      const w = 30 * s1;
      const h = (w * tint.height) / tint.width;
      // the smear: faint copies dragged downwards, the print itself on top
      const steps = 6;
      for (let i = steps; i >= 0; i--) {
        ctx.globalAlpha = m.alpha * (i === 0 ? 0.42 : 0.1 * (1 - i / steps));
        ctx.drawImage(tint, m.x - w / 2, m.y - h / 2 + (m.smear * i) / steps, w, h);
      }
    } else {
      const r = 9 * s1;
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
  // remove what was wiped
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(st.erase, 0, 0);
  ctx.restore();
}

function drawCrash(c: Card, set: SpriteSet, dt: number) {
  const A = set.animations;
  if (c.canvas.width !== SCENE_W) {
    c.canvas.width = SCENE_W;
    c.canvas.height = SCENE_H;
    c.canvas.style.width = '100%';
    c.canvas.style.maxWidth = SCENE_W + 'px';
  }
  const st = sceneState(c);
  const ctx = c.canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const S = CAT_SCALE; // cat size on the clock
  const feetX = 250;
  const feetY = 300; // top of the tile

  const frames = { scare: A.scare.frames, fly: A.fly.frames, crash: A.crash.frames };
  const sleep0 = A.sleep.frames[0];
  const f0 = frames.scare[0];
  // same size as the normal sleeping cat on the clock
  const s0 = (sleep0.w * S) / f0.w;
  const c0 = f0.center ?? f0.anchor;
  const crash = makeCrash({
    W: SCENE_W,
    H: SCENE_H,
    startX: feetX,
    startY: feetY - (f0.h - c0[1]) * s0,
    startScale: s0,
    frames,
  });

  const loop = SLEEP_TIME + CRASH_TIMES.done + 0.5;
  if (forcedTime != null) c.t = forcedTime;
  else if (c.pinned == null) c.t += dt;
  if (c.t > loop) c.t = 0;
  const loopNo = Math.floor(performance.now() / 1000 / loop);
  if (c.t < 0.05 && st.lastLoop !== loopNo) {
    st.erase.getContext('2d')!.clearRect(0, 0, SCENE_W, SCENE_H);
    st.lastLoop = loopNo;
  }
  const tc = c.t - SLEEP_TIME; // time since the alarm
  const pose = crash(tc);

  ctx.save();
  ctx.clearRect(0, 0, SCENE_W, SCENE_H);
  ctx.translate(Math.round(pose.shakeX), Math.round(pose.shakeY));
  // screen + clock
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(-20, -20, SCENE_W + 40, SCENE_H + 40);
  ['0', '7', '3', '0'].forEach((d, i) => {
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
  if (pose.phase === 'sleep') {
    ctx.fillStyle = '#9aa0aa';
    ctx.font = '20px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText('z', feetX + 50, feetY - 60 - (c.t % 1.5) * 10);
    ctx.fillText('z', feetX + 62, feetY - 78 - ((c.t + 0.7) % 1.5) * 10);
  }
  if (tc >= 0 && tc < CRASH_TIMES.impact && Math.floor(tc * 8) % 2 === 0) {
    ctx.fillStyle = '#ff5a5a';
    ctx.font = 'bold 30px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('⏰ RRRING!', 580, 250);
  }
  // prints on the glass (behind the sliding cat)
  drawSmudges(st, set, pose.smudges, pose.scale);
  ctx.drawImage(st.smudge, 0, 0);
  // the cat: every frame is drawn with its body centre at pose.x / pose.y
  for (const fr of pose.frames) {
    const f = frames[fr.anim][fr.index];
    const img = set.images.get(f.file)!;
    const cen = f.center ?? f.anchor;
    ctx.save();
    ctx.globalAlpha = fr.alpha;
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.rot);
    ctx.drawImage(img, -cen[0] * pose.scale, -cen[1] * pose.scale, f.w * pose.scale, f.h * pose.scale);
    ctx.restore();
  }
  ctx.restore();
  // which step is playing
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '600 18px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText(phaseLabel(pose), 14, 28);
  if (pose.smudges.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '15px system-ui';
    ctx.fillText('Tipp: Abdrücke mit Finger/Maus wegwischen', 14, 52);
  }

  const cur = pose.frames[pose.frames.length - 1];
  c.figures.forEach((fig) => {
    const [anim, idx] = (fig.dataset.key ?? '').split(':');
    fig.classList.toggle('active', !!cur && anim === cur.anim && Number(idx) === cur.index);
  });
}

function phaseLabel(pose: CrashPose): string {
  const f = pose.frames[pose.frames.length - 1];
  const n = f ? ` (${{ scare: 'Schreck', fly: 'Flug', crash: 'Glas' }[f.anim]} ${f.index + 1})` : '';
  return (
    {
      sleep: '1 · schläft zusammengerollt',
      scare: '2 · Alarm! Augen auf, Fell sträubt sich',
      flung: '3 · wird hochgeschleudert, dreht sich in der Luft',
      fly: '4 · trudelt auf den Bildschirm zu',
      impact: '5 · KLATSCH – klebt an der Scheibe',
      slide: '6 · rutscht runter (quietsch)',
      done: '7 · Abdrücke bleiben und verblassen',
    }[pose.phase] + n
  );
}

// Walk: the cat really moves to the left over a ground with marks, so you can
// see whether the steps match the movement (feet must not slide).
/** for recording a video: force the time of a card, e.g. __cardTime('walk', 1.5) */
const forcedCardTime: Record<string, number | null> = {};
(window as unknown as { __cardTime: (n: string, t: number | null) => void }).__cardTime = (n, t) => (forcedCardTime[n] = t);

function drawWalk(c: Card, set: SpriteSet, dt: number) {
  const a = set.animations[c.name];
  const n = a.frames.length;
  const s = state.scale;
  // the cat moves exactly stepPx per frame change -> planted paws stay put
  const forced = forcedCardTime[c.name];
  if (forced != null) c.t = forced;
  else if (c.pinned == null) c.t += dt;
  const stepsDone = Math.max(0, Math.floor(c.t * a.fps));
  const idx = c.pinned ?? ((stepsDone % n) + n) % n;
  const f = a.frames[idx];
  const W = 960;
  const fh = Math.max(...a.frames.map((q) => q.h));
  const fw = Math.max(...a.frames.map((q) => q.w));
  const H = (fh + 16) * s;
  if (c.canvas.width !== W || c.canvas.height !== H) {
    c.canvas.width = W;
    c.canvas.height = H;
  }
  const ctx = c.canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);
  const groundY = (fh + 4) * s;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, groundY, W, 2);
  for (let x = 0; x < W; x += 8 * s) ctx.fillRect(x, groundY + 4, 2, x % (32 * s) === 0 ? 8 : 4);
  const travelled = (a.stepPx ? stepsDone * a.stepPx : c.t * (a.speed ?? 24)) * s;
  // start in the middle of the picture, come back in on the right
  const span = W + fw * s;
  const x = ((W * 0.7 - travelled) % span + span) % span - (fw * s) / 2;
  drawFrame(ctx, set, f, Math.round(x), groundY, s);
  c.figures.forEach((fig, i) => fig.classList.toggle('active', i === idx));
}

function drawCard(c: Card, set: SpriteSet, dt: number, yarnImg: HTMLImageElement) {
  if (c.name === 'crash') return drawCrash(c, set, dt);
  if (c.name === 'walk' || c.name === 'walk_ai') return drawWalk(c, set, dt);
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
