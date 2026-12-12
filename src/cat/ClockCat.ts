// The clock cat: lives on top of the clock, walks, climbs onto the cards,
// sleeps there, tumbles down when its card flips, eats from the bowl,
// grooms, plays with the yarn ball, gets zoomies, purrs when stroked.
//
// Everything is drawn on one transparent canvas over the clock view. The
// behaviour is a queue of small steps (walk to x, jump, play an animation …);
// when the queue is empty the cat picks what to do next – by time of day,
// hunger, how long it slept, quiet mode.
import { Animator, drawFrame, loadSpriteSet, steps as animSteps, type Frame, type SpriteSet } from './sprites';
import { CAT_SCALE, pickVariant } from './config';
import { Yarn, type Platform } from './yarnPhysics';
import { getSettings, onSettings } from '../settings';
import { purr, stopPurr } from './sounds';

const S = CAT_SCALE;

/** which way each animation looks in the sprite: -1 = left, 1 = right */
const FACING: Record<string, 1 | -1> = {
  play_swat: 1,
  play_pounce: 1,
  zoomies: 1,
};
const facing = (anim: string) => FACING[anim] ?? -1;

interface Surface {
  id: string;
  x0: number;
  x1: number;
  y: number;
  floor?: boolean;
  el?: Element;
}

interface Step {
  name: string;
  anim?: string;
  /** seconds; the step ends after this (if set) */
  dur?: number;
  /** quiet steps can be interrupted (tumble, food, petting) */
  calm?: boolean;
  start?(): void;
  /** return true when done */
  update?(dt: number, t: number): boolean;
  end?(): void;
}

interface CatMemory {
  hunger: number; // 0 (full) .. 1 (very hungry)
  bowl: number; // 0 empty, 1 half, 2 full
  at: number; // last save
  sleptUntil: number; // when the last long sleep ended
}

const MEM_KEY = 'flipclock.cat.v1';
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(list: [T, number][]): T => {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of list) if ((r -= w) <= 0) return v;
  return list[list.length - 1][0];
};

function loadMem(): CatMemory {
  try {
    const m = JSON.parse(localStorage.getItem(MEM_KEY) ?? '') as CatMemory;
    // hunger grows while the app was closed (full again after ~4 hours)
    const hours = (Date.now() - m.at) / 3_600_000;
    return { ...m, hunger: Math.min(1, m.hunger + hours / 4), at: Date.now() };
  } catch {
    return { hunger: 0.6, bowl: 2, at: Date.now(), sleptUntil: 0 };
  }
}

export class ClockCat {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private set: SpriteSet | null = null;
  private anim!: Animator;
  private surfaces: Surface[] = [];
  private floor!: Surface;
  private x = 0;
  private y = 0;
  private surf!: Surface;
  private dir: 1 | -1 = -1;
  private queue: Step[] = [];
  private stepT = 0;
  private started = false;
  private raf = 0;
  private last = 0;
  private mem: CatMemory = loadMem();
  private yarn: Yarn | null = null;
  private yarnHeld = false;
  private platforms: (Platform & { id: string })[] = [];
  private bowlX = 0;
  private bowlHidden = false;
  private label: { text: string; until: number } | null = null;
  private lastTumble = 0;
  /** flips before this time come from the clock's start animation: ignore them */
  private calmUntil = performance.now() + 6000;
  private hidden = false;
  private lastLayout = 0;
  private unsubs: (() => void)[] = [];
  private ro: ResizeObserver;
  private stroke = 0;
  private dragging = false;
  private W = 0;
  private H = 0;

  constructor(private view: HTMLElement, private face: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cat-layer';
    this.ctx = this.canvas.getContext('2d')!;
    view.append(this.canvas);
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(view);
    view.addEventListener('flapflip', this.onFlip);
    view.addEventListener('pointerdown', this.onDown);
    view.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    this.unsubs.push(onSettings((_, changed) => changed.includes('catQuiet') && this.interrupt([])));
    void loadSpriteSet(getSettings().catKind === 'tabby' ? 'tabby' : 'tabby').then((set) => {
      this.set = set;
      this.anim = new Animator(set, 'sit');
      this.layout();
      this.spawn();
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
      Object.assign(window, { __cat: this }); // test hook
    });
  }

  /** test helpers */
  debugState(): { step: string; anim: string; x: number; y: number; surf: string; bowl: number; hunger: number; yarn: [number, number] | null } {
    return {
      step: this.queue[0]?.name ?? '-',
      anim: this.anim?.name ?? '-',
      x: Math.round(this.x),
      y: Math.round(this.y),
      surf: this.surf?.id ?? '-',
      bowl: this.mem.bowl,
      hunger: Math.round(this.mem.hunger * 100) / 100,
      yarn: this.yarn ? [Math.round(this.yarn.x), Math.round(this.yarn.y)] : null,
    };
  }

  debugSitOn(surfaceIndex: number): void {
    const s = this.surfaces.filter((x) => !x.floor)[surfaceIndex];
    if (!s) return;
    this.surf = s;
    this.x = (s.x0 + s.x1) / 2;
    this.y = s.y;
    this.interrupt([this.stepAnim('sit', 30)]);
  }

  debugDo(what: 'zoomies' | 'play' | 'eat' | 'sleep' | 'tail'): void {
    if (what === 'zoomies') this.interrupt(this.zoomies());
    else if (what === 'play') this.interrupt(this.playSteps(false));
    else if (what === 'eat') {
      this.mem.bowl = 2;
      this.interrupt([]);
      this.goEat();
    } else if (what === 'sleep') this.interrupt([this.stepSleep(60)]);
    else this.interrupt([this.stepAnim(pickVariant('tail'), 6)]);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unsubs.forEach((u) => u());
    this.view.removeEventListener('flapflip', this.onFlip);
    this.view.removeEventListener('pointerdown', this.onDown);
    this.view.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    stopPurr();
    this.saveMem();
    this.canvas.remove();
  }

  /** for the crash: where the cat is (screen px), hide/show it */
  pose(): { x: number; y: number; visible: boolean; frame: Frame | null } {
    const r = this.view.getBoundingClientRect();
    return { x: r.left + this.x, y: r.top + this.y, visible: !this.hidden && !!this.set, frame: this.set ? this.anim.frame : null };
  }

  setHidden(h: boolean, afterCrash = false): void {
    this.hidden = h;
    if (!h && afterCrash && this.set) {
      // back after the crash: sitting dizzy on the floor
      this.surf = this.floor;
      this.y = this.floor.y;
      this.x = Math.max(this.floor.x0 + 60, Math.min(this.floor.x1 - 60, this.W / 2));
      this.interrupt([this.stepAnim('dizzy', 3.5), this.stepAnim('groom_fur', 6)]);
    }
  }

  // ---------- world ----------

  private layout(): void {
    // a card is only a seat if the cat fits above it (not cut off at the top of the screen)
    const ROOM = 46 * S;
    const r = this.view.getBoundingClientRect();
    this.W = Math.round(r.width);
    this.H = Math.round(r.height);
    if (this.canvas.width !== this.W) this.canvas.width = this.W;
    if (this.canvas.height !== this.H) this.canvas.height = this.H;
    const rel = (e: Element) => {
      const b = e.getBoundingClientRect();
      return { l: b.left - r.left, t: b.top - r.top, r: b.right - r.left, b: b.bottom - r.top };
    };
    const old = this.surf?.id;
    this.surfaces = [];
    let floorY = this.H - 8;
    if (this.face.classList.contains('classic')) {
      const cards = [...this.face.querySelectorAll(':scope > .row > .flap, :scope > .flap')];
      let bottom = 0;
      cards.forEach((c, i) => {
        const b = rel(c);
        bottom = Math.max(bottom, b.b);
        if (b.r - b.l > 90 * S && b.t >= ROOM) this.surfaces.push({ id: `card${i}`, x0: b.l + 40, x1: b.r - 40, y: Math.round(b.t), el: c });
      });
      if (bottom) floorY = Math.round(bottom);
    } else {
      const b = rel(this.face);
      if (b.t >= ROOM) this.surfaces.push({ id: 'board', x0: b.l + 50, x1: b.r - 50, y: Math.round(b.t), el: this.face });
      floorY = Math.round(b.b);
    }
    // the floor is the bottom edge of the screen, below the clock: the cat
    // walks and plays there, not across the cards
    floorY = Math.max(floorY, this.H - 10);
    this.floor = { id: 'floor', x0: 30, x1: this.W - 30, y: floorY, floor: true };
    this.surfaces.push(this.floor);
    this.platforms = this.surfaces.filter((s) => !s.floor).map((s) => ({ id: s.id, x: s.x0 - 30, y: s.y, w: s.x1 - s.x0 + 60, enabled: true }));
    this.bowlX = Math.round(this.floor.x0 + 50);
    // keep the cat on "its" surface after a resize
    if (this.set) {
      this.surf = this.surfaces.find((s) => s.id === old) ?? this.floor;
      if (!this.isAirborne()) this.y = this.surf.y;
      this.x = Math.max(this.surf.x0, Math.min(this.surf.x1, this.x));
    }
    if (this.yarn) this.yarn.x = Math.max(this.yarn.r, Math.min(this.W - this.yarn.r, this.yarn.x));
  }

  private spawn(): void {
    const night = this.isNight();
    const cards = this.surfaces.filter((s) => !s.floor);
    this.surf = night && cards.length ? cards[Math.floor(Math.random() * cards.length)] : this.floor;
    this.x = rand(this.surf.x0 + 40, this.surf.x1 - 40);
    this.y = this.surf.y;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    const yr = (this.set!.animations.yarn_round.frames[0].w * S) / 2;
    this.yarn = new Yarn(this.floor.x1 - 80, this.floor.y - yr, yr);
    this.queue = [night || getSettings().catQuiet ? this.stepSleep(rand(40, 90)) : this.stepAnim('sit', rand(3, 6))];
  }

  private isNight(): boolean {
    const h = new Date().getHours();
    return h >= 22 || h < 7;
  }

  private isAirborne(): boolean {
    return this.queue[0]?.name === 'air';
  }

  // ---------- steps ----------

  private stepAnim(anim: string, dur?: number, extra: Partial<Step> = {}): Step {
    return { name: anim, anim, dur, calm: ['sit', 'sleep', 'groom_paw', 'groom_fur', 'stand', 'dizzy'].includes(anim), ...extra };
  }

  private stepSleep(dur: number): Step {
    return this.stepAnim('sleep', dur, {
      end: () => (this.mem.sleptUntil = Date.now()),
    });
  }

  /** walk to x on the current surface; fast = trotting */
  private stepWalk(target: number, fast = false): Step {
    const set = this.set!;
    const walk = set.animations.walk;
    let lastPos = -1;
    const goal = () => Math.max(this.surf.x0, Math.min(this.surf.x1, target));
    return {
      name: 'walk',
      anim: 'walk',
      start: () => {
        this.dir = goal() > this.x ? 1 : -1;
        // long way: trotting (legs and movement faster together, paws still do not slide)
        this.anim.speed = fast || Math.abs(goal() - this.x) > 260 ? 1.8 : 1;
        lastPos = this.anim.pos;
      },
      update: () => {
        const tx = goal();
        const step = (walk.stepPx ?? 2) * S;
        if (this.anim.pos !== lastPos) {
          // the cat moves exactly one step per frame -> paws never slide
          lastPos = this.anim.pos;
          this.x += this.dir * step;
        }
        return Math.abs(tx - this.x) <= step || (this.dir === 1 ? this.x > tx : this.x < tx);
      },
      end: () => (this.anim.speed = 1),
    };
  }

  /** arc from here to (x, surface) – jumping up, down or falling */
  private stepAir(to: Surface, tx: number, dur: number, anim: string, height: number): Step {
    let x0 = 0, y0 = 0;
    return {
      name: 'air',
      anim,
      start: () => {
        x0 = this.x;
        y0 = this.y;
        this.dir = tx > x0 ? 1 : tx < x0 ? -1 : this.dir;
      },
      update: (_dt, t) => {
        const u = Math.min(1, t / dur);
        this.x = x0 + (tx - x0) * u;
        const top = Math.min(y0, to.y) - height;
        // quadratic Bezier in y: start -> above -> target
        this.y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * top + u * u * to.y;
        if (u >= 1) {
          this.surf = to;
          this.y = to.y;
          return true;
        }
        return false;
      },
    };
  }

  private jumpTo(target: Surface): Step[] {
    const tx = Math.max(target.x0 + 20, Math.min(target.x1 - 20, this.x + this.dir * 30));
    const up = target.y < this.y;
    const list: Step[] = [];
    if (up) {
      // stand below the card first
      const below = Math.max(target.x0 + 30, Math.min(target.x1 - 30, this.x));
      if (Math.abs(below - this.x) > 8) list.push(this.stepWalk(below));
    }
    list.push(this.stepAnim('crouch', up ? 0.4 : 0.25));
    list.push(this.stepAir(target, up ? Math.max(target.x0 + 20, Math.min(target.x1 - 20, this.x)) : tx, up ? 0.55 : 0.5, 'jump', up ? 40 : 25));
    if (up) list.push(this.stepAnim('climb', 0.28));
    return list;
  }

  private tumble(): void {
    const tx = Math.max(this.floor.x0, Math.min(this.floor.x1, this.x + this.dir * 20));
    let vy = -60;
    const fall: Step = {
      name: 'air',
      anim: 'tumble',
      update: (dt) => {
        vy += 1400 * dt;
        this.y += vy * dt;
        this.x += (tx - this.x) * Math.min(1, dt * 3);
        if (this.y >= this.floor.y) {
          this.y = this.floor.y;
          this.surf = this.floor;
          return true;
        }
        return false;
      },
    };
    this.lastTumble = Date.now();
    this.interrupt([fall, this.stepAnim('land', 0.6), this.stepAnim('dizzy', 2.6), this.stepAnim('sit', 2)]);
  }

  private interrupt(list: Step[]): void {
    const cur = this.queue[0];
    if (cur && this.started) cur.end?.();
    if (this.yarnHeld) this.releaseYarn();
    this.queue = list;
    this.started = false;
  }

  // ---------- deciding what to do ----------

  private plan(): void {
    const s = getSettings();
    const cards = this.surfaces.filter((x) => !x.floor);
    const onFloor = this.surf.floor;
    const night = this.isNight();
    const quiet = s.catQuiet;
    const justWoke = Date.now() - this.mem.sleptUntil < 3 * 60_000;
    const hungry = this.mem.hunger > 0.55;
    const yarnOnMySurface = this.yarn && Math.abs(this.yarn.y + this.yarn.r - this.surf.y) < 8 && this.yarn.speed < 30;

    if (hungry && this.mem.bowl > 0 && !quiet) return this.goEat();
    if (hungry && this.mem.bowl === 0 && Math.random() < 0.3) {
      // waits at the empty bowl
      this.queue = [...this.toFloor(), this.stepWalk(this.bowlX + 70), this.stepAnim('sit', rand(5, 9), { start: () => (this.dir = -1) })];
      return;
    }

    type Choice = 'sit' | 'sleep' | 'groom' | 'walk' | 'up' | 'down' | 'play' | 'zoomies' | 'tail' | 'roll' | 'look';
    const w: [Choice, number][] = quiet
      ? [['sleep', 7], ['sit', 2], ['groom', 1], ['up', onFloor && cards.length ? 0.6 : 0]]
      : [
          ['sit', 2],
          ['look', 1],
          ['sleep', night ? 5 : 1.2],
          ['groom', 1.4],
          ['walk', night ? 1 : 3],
          ['up', onFloor && cards.length ? (night ? 2 : 1.6) : 0],
          ['down', !onFloor ? 0.9 : 0],
          ['play', yarnOnMySurface && !night ? 1.4 : 0],
          ['zoomies', onFloor ? (justWoke ? 1.6 : 0.3) : 0],
          ['tail', justWoke ? 1.2 : 0.35],
          ['roll', onFloor ? 0.35 : 0.15],
        ];
    const c = pick(w);
    switch (c) {
      case 'sit':
        this.queue = [this.stepAnim('sit', rand(4, 10))];
        break;
      case 'look':
        this.queue = [this.stepAnim('stand', rand(2, 4), { start: () => (this.dir = Math.random() < 0.5 ? -1 : 1) })];
        break;
      case 'sleep': {
        // prefers sleeping on a card
        const pre = onFloor && cards.length && Math.random() < 0.75 ? this.jumpTo(cards[Math.floor(Math.random() * cards.length)]) : [];
        this.queue = [...pre, this.stepAnim('sit', 1.5), this.stepSleep(night || quiet ? rand(60, 180) : rand(25, 70))];
        break;
      }
      case 'groom':
        this.queue = [this.stepAnim(Math.random() < 0.5 ? 'groom_paw' : 'groom_fur', rand(5, 9))];
        break;
      case 'walk':
        this.queue = [this.stepWalk(rand(this.surf.x0, this.surf.x1)), this.stepAnim('sit', rand(2, 5))];
        break;
      case 'up':
        this.queue = [...this.jumpTo(cards[Math.floor(Math.random() * cards.length)]), this.stepAnim('sit', rand(3, 7))];
        break;
      case 'down':
        this.queue = [...this.toFloor(), this.stepAnim('stand', 1.2)];
        break;
      case 'play':
        this.queue = this.playSteps(false);
        break;
      case 'zoomies':
        this.queue = this.zoomies();
        break;
      case 'tail': {
        const v = pickVariant('tail');
        const a = this.set!.animations[v];
        this.queue = [this.stepAnim(v, (animSteps(a).length / a.fps) * 2), this.stepAnim('sit', 2)];
        break;
      }
      case 'roll':
        this.queue = [this.stepAnim('roll', 5), this.stepAnim('groom_fur', 4)];
        break;
    }
  }

  private toFloor(): Step[] {
    return this.surf.floor ? [] : this.jumpTo(this.floor);
  }

  private goEat(): void {
    const eat = this.set!.animations.eat;
    const f0 = eat.frames[0];
    // stand so that the bowl drawn in the eat frames sits exactly on our bowl
    const standX = this.bowlX + (f0.anchor[0] - (f0.bowl?.[0] ?? 15)) * S;
    const durs = eat.durations ?? [];
    this.queue = [
      ...this.toFloor(),
      this.stepWalk(standX + 4),
      {
        name: 'eat',
        anim: 'eat',
        dur: durs.reduce((a, b) => a + b, 0) || 8,
        start: () => {
          this.x = standX;
          this.dir = -1;
          this.bowlHidden = true;
        },
        end: () => {
          this.bowlHidden = false;
          this.mem.bowl = Math.max(0, this.mem.bowl - 1);
          this.mem.hunger = 0;
          this.saveMem();
        },
      },
      // after eating: grooming
      this.stepAnim('groom_paw', rand(5, 8)),
      this.stepAnim('sit', 3),
    ];
  }

  private zoomies(): Step[] {
    const out: Step[] = [];
    let n = 2 + Math.floor(Math.random() * 2);
    let side = this.x < this.W / 2 ? 1 : -1;
    while (n--) {
      const target = side === 1 ? this.floor.x1 - 20 : this.floor.x0 + 20;
      out.push({
        name: 'zoom',
        anim: 'zoomies',
        start: () => (this.dir = target > this.x ? 1 : -1),
        update: (dt) => {
          this.x += this.dir * 230 * dt;
          return this.dir === 1 ? this.x >= target : this.x <= target;
        },
      });
      side = -side;
    }
    return [...this.toFloor(), ...out, this.stepAnim('sit', 3), this.stepAnim('groom_fur', 5)];
  }

  // ---------- playing with the yarn ----------

  private reach(): number {
    return 38 * S;
  }

  /** where the ball lies (null while it is in the air or held) */
  private yarnSurface(): Surface | null {
    const y = this.yarn!;
    if (y.held || !y.onGround) return null;
    return this.surfaces.find((s) => Math.abs(y.y + y.r - s.y) < 10 && y.x > s.x0 - 40 && y.x < s.x1 + 40) ?? this.floor;
  }

  /**
   * A play session: round after round (run after the ball, swat it, now and
   * then stalk it with a wiggle and pounce, roll on the back with it) until
   * the cat has had enough, then groom or nap.
   * chase: the ball was just thrown, the cat is keen (faster, plays longer).
   */
  private playSteps(chase: boolean): Step[] {
    const until = performance.now() + (chase ? rand(20, 35) : rand(12, 22)) * 1000;
    let round = 0;
    const more: Step = {
      name: 'play',
      dur: 0.01,
      start: () => {
        const tired = performance.now() > until || round >= 14;
        const ballSurf = this.yarnSurface();
        if (tired) {
          // had enough: groom or a nap
          this.queue.splice(1, 0, Math.random() < 0.6 ? this.stepAnim('groom_fur', rand(4, 7)) : this.stepSleep(rand(30, 60)));
          return;
        }
        round++;
        const steps: Step[] = [];
        if (!ballSurf) {
          // ball still rolling through the air: watch it land
          let waited = 0;
          steps.push({
            name: 'wait',
            anim: 'stand',
            start: () => (this.dir = this.yarn!.x > this.x ? 1 : -1),
            update: (dt) => (waited += dt) > 6 || (!!this.yarnSurface() && this.yarn!.speed < 220),
          });
        } else {
          if (ballSurf !== this.surf) steps.push(...this.jumpTo(ballSurf));
          // built once the cat is there (it may still have to jump)
          const keen = chase || round > 1;
          const first = round === 1;
          steps.push({ name: 'play', dur: 0.01, start: () => this.queue.splice(1, 0, ...this.playRound(keen, first)) });
        }
        this.queue.splice(1, 0, ...steps, more);
      },
    };
    return [more];
  }

  /** one round: go to the ball and play with it */
  private playRound(keen: boolean, first = false): Step[] {
    const y = this.yarn!;
    const list: Step[] = [];
    // the ball left the cat's surface (fell off a card ...): end the round, the next one follows it
    let lost = false;
    // the ball landed on a card: the cat knocks it off over the nearer edge
    const onCard = !this.surf.floor;
    const edge: 1 | -1 = y.x - this.surf.x0 < this.surf.x1 - y.x ? -1 : 1;
    const gone = () => lost || (lost = !!this.yarnSurface() && this.yarnSurface() !== this.surf);
    // go next to the ball (on the side it is coming from)
    const approach = (speed: number, px: number): Step => ({
      name: 'walk',
      anim: 'walk',
      start: () => (this.anim.speed = speed),
      update: (dt) => {
        if (y.held || gone()) return true;
        const side = onCard ? edge : y.x >= this.x ? 1 : -1;
        const target = y.x - side * this.reach();
        this.dir = target > this.x ? 1 : -1;
        const step = 2 * S;
        if (Math.abs(target - this.x) <= step * 1.5 && y.speed < 260) {
          this.dir = side as 1 | -1;
          return true;
        }
        this.x += this.dir * px * dt;
        this.x = Math.max(this.surf.x0 - 20, Math.min(this.surf.x1 + 20, this.x));
        return false;
      },
      end: () => (this.anim.speed = 1),
    });
    list.push(approach(keen ? 1.9 : 1.2, keen ? 150 : 80));
    // first round: straight at the ball, no pause to look;
    // on a card: always bat it down, the playing happens at the bottom
    const r = onCard ? 0 : first ? Math.random() * 0.8 : Math.random();
    if (r < 0.45) {
      // swat it away (sometimes twice in a row: tap-tap)
      const swats = !onCard && Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < swats; i++) {
        let kicked = false;
        list.push({
          name: 'swat',
          anim: 'play_swat',
          start: () => (kicked = false),
          update: () => {
            if (gone()) return true;
            if (!kicked && this.anim.index >= 1 && Math.abs(y.x - (this.x + this.dir * this.reach())) < this.reach() * 1.2) {
              kicked = true;
              // second tap only nudges, so the ball stays close
              if (onCard) y.kick(edge * rand(380, 520), -rand(60, 140));
              else y.kick(this.dir * (i === 0 && swats === 1 ? rand(220, 400) : rand(90, 160)), -rand(80, 220));
            }
            return this.anim.done;
          },
        });
      }
    } else if (r < 0.8) {
      // stalk: crouch, wiggle, leap onto the ball, maybe roll on the back with it
      list.push(this.stepAnim('stand', rand(0.4, 1.2)));
      let x0 = 0;
      list.push({
        name: 'pounce',
        anim: 'play_pounce',
        start: () => (x0 = this.x),
        update: () => {
          if (gone()) return true;
          if (this.anim.index === 2) this.x += (x0 + this.dir * 26 * S - this.x) * 0.25;
          if (this.anim.index === 3 && !this.yarnHeld) this.holdYarn();
          return this.anim.done;
        },
      });
      if (Math.random() < 0.55) {
        const back = this.set!.animations.play_back;
        list.push(this.stepAnim('play_back', (animSteps(back).length / back.fps) * (Math.random() < 0.5 ? 2 : 3)));
      }
      list.push({ name: 'release', dur: 0.01, start: () => this.releaseYarn() });
      // ... and bat it away again
      list.push({
        name: 'swat',
        anim: 'play_swat',
        update: () => {
          if (this.anim.index === 1 && y.speed < 50 && !y.held) y.kick(this.dir * rand(200, 360), -rand(100, 220));
          return this.anim.done;
        },
      });
    } else {
      // a short look at it (sit, watch), then on
      list.push(this.stepAnim(Math.random() < 0.5 ? 'sit' : 'stand', rand(1, 2.5), { start: () => (this.dir = y.x > this.x ? 1 : -1) }));
    }
    return list;
  }

  private holdYarn(): void {
    this.yarnHeld = true;
    if (this.yarn) this.yarn.held = true;
  }

  private releaseYarn(): void {
    if (!this.yarnHeld || !this.yarn) return;
    this.yarnHeld = false;
    this.yarn.held = false;
    this.yarn.x = this.x + this.dir * this.reach();
    this.yarn.y = this.surf.y - this.yarn.r - 2;
    this.yarn.vx = this.dir * 60;
    this.yarn.vy = 0;
  }

  // ---------- reactions ----------

  private onFlip = (e: Event) => {
    if (this.surf?.floor || !this.set || this.hidden || performance.now() < this.calmUntil) return;
    const card = e.target as HTMLElement;
    const r = card.getBoundingClientRect();
    const v = this.view.getBoundingClientRect();
    const cx = this.x + v.left;
    const onIt = this.surf.el === card || (this.surf.id === 'board' && cx > r.left - 20 && cx < r.right + 20 && card.closest('.ab-row.main, .ab-date'));
    // the yarn on a flipping card falls down too
    const p = this.platforms.find((pl) => pl.id === this.surf.id);
    if (p && this.surf.el === card) {
      p.enabled = false;
      setTimeout(() => (p.enabled = true), 700);
    }
    const cur = this.queue[0];
    if (onIt && cur?.calm && Date.now() - this.lastTumble > 20_000) this.tumble();
  };

  private local(e: PointerEvent): [number, number] {
    const r = this.view.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private catBox(): [number, number, number, number] | null {
    if (!this.set) return null;
    const f = this.anim.frame;
    return [this.x - (f.w * S) / 2, this.y - f.h * S, this.x + (f.w * S) / 2, this.y];
  }

  private onDown = (e: PointerEvent) => {
    if (!this.set || this.hidden) return;
    const [px, py] = this.local(e);
    if (this.yarn && !this.yarnHeld && this.yarn.contains(px, py)) {
      this.dragging = true;
      this.yarn.grab(px, py, e.timeStamp);
      this.view.setPointerCapture(e.pointerId);
      this.noDoubleTap();
      e.preventDefault();
      return;
    }
    const b = this.catBox();
    if (b && px > b[0] && px < b[2] && py > b[1] && py < b[3]) {
      this.noDoubleTap();
      this.pet();
      return;
    }
    // the bowl: tap fills it
    if (px > this.bowlX - 20 * S && px < this.bowlX + 20 * S && py > this.floor.y - 26 * S && py < this.floor.y + 6) {
      this.noDoubleTap();
      this.mem.bowl = 2;
      this.saveMem();
      this.showLabel('Futter! 🐟');
      if (this.mem.hunger > 0.15 && !getSettings().catQuiet && this.queue[0]?.name !== 'eat') {
        this.interrupt([]);
        this.goEat();
      }
    }
  };

  private onMove = (e: PointerEvent) => {
    if (this.dragging && this.yarn) {
      const [px, py] = this.local(e);
      this.yarn.drag(px, py, e.timeStamp);
      return;
    }
    // stroking: moving over the cat with the finger down / mouse button pressed
    if (!e.buttons || !this.set) return;
    const [px, py] = this.local(e);
    const b = this.catBox();
    if (b && px > b[0] && px < b[2] && py > b[1] && py < b[3]) {
      this.stroke += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.stroke > 120) {
        this.stroke = 0;
        if (this.queue[0]?.name !== 'purr') this.pet();
      }
    }
  };

  private onUp = (e: PointerEvent) => {
    if (!this.dragging || !this.yarn) return;
    this.dragging = false;
    this.yarn.release(e.timeStamp);
    // thrown: the cat runs after it (not in quiet mode, not when asleep)
    const cur = this.queue[0];
    if (getSettings().catQuiet || cur?.anim === 'sleep') {
      if (cur?.anim !== 'sleep') this.interrupt([this.stepAnim('stand', 2, { start: () => (this.dir = this.yarn!.x > this.x ? 1 : -1) })]);
      return;
    }
    if (this.yarn.speed > 150 && !['eat', 'air'].includes(cur?.name ?? '')) {
      // a play session: watches it land, follows it, plays for a while
      this.interrupt(this.playSteps(true));
    }
  };

  private noDoubleTap(): void {
    this.view.dataset.catTap = String(Date.now());
  }

  private pet(): void {
    const name = getSettings().catName.trim() || 'Mieze';
    this.showLabel(`♥ ${name}`);
    const cur = this.queue[0];
    if (cur && !cur.calm && cur.name !== 'purr') return; // busy: only the heart
    void purr(4, 0.45);
    this.interrupt([this.stepAnim('purr', 4, { name: 'purr', calm: true }), this.stepAnim('sit', 3)]);
  }

  private showLabel(text: string): void {
    this.label = { text, until: performance.now() + 2600 };
  }

  private saveMem(): void {
    this.mem.at = Date.now();
    try {
      localStorage.setItem(MEM_KEY, JSON.stringify(this.mem));
    } catch {
      // storage disabled
    }
  }

  // ---------- loop ----------

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (document.hidden || !this.set) return;
    // the clock may rebuild its cards (stopwatch gets hours ...): look again now and then
    if (now - this.lastLayout > 1000) {
      this.lastLayout = now;
      this.layout();
    }
    this.mem.hunger = Math.min(1, this.mem.hunger + dt / (4 * 3600));

    if (!this.queue.length) this.plan();
    const cur = this.queue[0];
    if (cur) {
      if (!this.started) {
        this.started = true;
        this.stepT = 0;
        if (cur.anim) this.anim.play(cur.anim, true);
        cur.start?.();
      }
      this.stepT += dt;
      if (cur.anim) this.anim.update(dt);
      const done = cur.update?.(dt, this.stepT) || (cur.dur !== undefined && this.stepT >= cur.dur) || (!cur.update && cur.dur === undefined && this.anim.done);
      if (done) {
        cur.end?.();
        this.queue.shift();
        this.started = false;
      }
    }
    if (this.yarn && !this.yarnHeld) {
      this.yarn.update(dt, this.platforms, { left: 0, right: this.W, floor: this.floor.y });
    }
    this.draw(now);
  };

  private draw(now: number): void {
    const ctx = this.ctx;
    const set = this.set!;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.imageSmoothingEnabled = false;
    // bowl
    if (!this.bowlHidden) {
      const bowl = set.animations.bowl_blue?.frames[Math.min(2, this.mem.bowl)];
      if (bowl) drawFrame(ctx, set, bowl, this.bowlX, this.floor.y, S);
    }
    if (this.hidden) return;
    // the cat
    const f = this.anim.frame;
    const anim = this.anim.name;
    const flip = this.dir !== facing(anim);
    drawFrame(ctx, set, f, Math.round(this.x), Math.round(this.y), S, flip);
    // sleeping: Zzz
    if (anim === 'sleep') {
      const t = now / 1000;
      ctx.fillStyle = 'rgba(220,220,230,0.75)';
      ctx.font = '700 16px Inter, system-ui, sans-serif';
      for (let i = 0; i < 2; i++) {
        const k = (t * 0.5 + i * 0.5) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI);
        ctx.fillText('z', this.x + this.dir * -10 + 20 + k * 18, this.y - f.h * S * 0.8 - k * 30);
      }
      ctx.globalAlpha = 1;
    }
    // the yarn ball
    if (this.yarn) {
      const y = this.yarn;
      const inFrame = this.yarnHeld || (anim.startsWith('play_') && f.yarnInFrame);
      if (!inFrame) {
        const img = set.images.get(set.animations[y.unwound ? 'yarn_unwound' : 'yarn_round'].frames[0].file)!;
        ctx.save();
        ctx.translate(Math.round(y.x), Math.round(y.y));
        if (y.unwound) {
          if (y.vx < 0) ctx.scale(-1, 1);
          ctx.drawImage(img, -y.r, -img.height * S + y.r, img.width * S, img.height * S);
        } else {
          ctx.rotate(Math.round(y.angle / (Math.PI / 4)) * (Math.PI / 4));
          ctx.drawImage(img, (-img.width * S) / 2, (-img.height * S) / 2, img.width * S, img.height * S);
        }
        ctx.restore();
      }
    }
    // name / hint above the cat
    if (this.label && now < this.label.until) {
      const a = Math.min(1, (this.label.until - now) / 400);
      ctx.globalAlpha = a;
      ctx.font = '700 15px Inter, system-ui, sans-serif';
      const w = ctx.measureText(this.label.text).width + 16;
      const lx = Math.round(this.x - w / 2);
      const ly = Math.round(this.y - f.h * S - 34);
      ctx.fillStyle = 'rgba(12,12,14,0.85)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, w, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#ffd6e4';
      ctx.fillText(this.label.text, lx + 8, ly + 18);
      ctx.globalAlpha = 1;
    }
  }
}
