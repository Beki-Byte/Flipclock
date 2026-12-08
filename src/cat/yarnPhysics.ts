// Very small physics for the red yarn ball: gravity, bouncing, rolling,
// one-way platforms (the tops of the flap tiles) and throwing by pointer.

export interface Platform {
  x: number;
  y: number; // top surface
  w: number;
  enabled?: boolean; // false while the tile is flipping -> ball falls through
}

export interface Bounds {
  left: number;
  right: number;
  floor: number;
}

const GRAVITY = 1800; // px/s²
const RESTITUTION = 0.5; // bounce energy kept
const ROLL_FRICTION = 1.6; // 1/s, exponential slow-down while rolling
const AIR_FRICTION = 0.15;
const MAX_THROW = 2600; // px/s

export class Yarn {
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  angle = 0;
  held = false;
  onGround = false;
  /** true after fast rolling – show the unwound sprite for a while */
  unwound = false;
  private fastRollTime = 0;
  private restTime = 0;
  private samples: { x: number; y: number; t: number }[] = [];

  constructor(x: number, y: number, public r: number) {
    this.x = x;
    this.y = y;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** Kick the ball, e.g. from a cat paw swat. */
  kick(vx: number, vy: number): void {
    this.vx += vx;
    this.vy += vy;
    this.onGround = false;
  }

  update(dt: number, platforms: Platform[], b: Bounds): void {
    if (this.held) return;
    dt = Math.min(dt, 1 / 30);
    const prevBottom = this.y + this.r;

    this.vy += GRAVITY * dt;
    this.vx *= Math.exp(-(this.onGround ? ROLL_FRICTION : AIR_FRICTION) * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // walls
    if (this.x - this.r < b.left) {
      this.x = b.left + this.r;
      this.vx = Math.abs(this.vx) * RESTITUTION;
    } else if (this.x + this.r > b.right) {
      this.x = b.right - this.r;
      this.vx = -Math.abs(this.vx) * RESTITUTION;
    }

    // surfaces: floor + one-way platforms (only when coming from above)
    this.onGround = false;
    let surface = b.floor;
    for (const p of platforms) {
      if (p.enabled === false) continue;
      if (this.x < p.x || this.x > p.x + p.w) continue;
      if (prevBottom <= p.y + 1 && this.y + this.r >= p.y && p.y < surface) surface = p.y;
    }
    if (this.y + this.r >= surface) {
      this.y = surface - this.r;
      if (this.vy > 120) {
        this.vy = -this.vy * RESTITUTION;
      } else {
        this.vy = 0;
        this.onGround = true;
      }
    }

    // rolling: the ball turns with its horizontal movement
    this.angle += (this.vx * dt) / this.r;

    // unwound look after a fast roll, rolls back up after resting
    if (this.onGround && Math.abs(this.vx) > 500) this.fastRollTime += dt;
    if (this.fastRollTime > 0.25) this.unwound = true;
    if (this.speed < 15) {
      this.restTime += dt;
      if (this.restTime > 4) {
        this.unwound = false;
        this.fastRollTime = 0;
      }
    } else this.restTime = 0;
  }

  contains(px: number, py: number): boolean {
    return Math.hypot(px - this.x, py - this.y) <= this.r * 1.6;
  }

  grab(px: number, py: number, t: number): void {
    this.held = true;
    this.vx = this.vy = 0;
    this.samples = [{ x: px, y: py, t }];
  }

  drag(px: number, py: number, t: number): void {
    if (!this.held) return;
    this.x = px;
    this.y = py;
    this.samples.push({ x: px, y: py, t });
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift();
  }

  /** Release: throw with the pointer speed of the last ~100 ms. */
  release(t: number): void {
    if (!this.held) return;
    this.held = false;
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const span = Math.max(16, last.t - first.t) / 1000;
    if (t - last.t > 120) {
      this.vx = this.vy = 0; // held still before letting go
    } else {
      this.vx = (last.x - first.x) / span;
      this.vy = (last.y - first.y) / span;
      const s = Math.hypot(this.vx, this.vy);
      if (s > MAX_THROW) {
        this.vx *= MAX_THROW / s;
        this.vy *= MAX_THROW / s;
      }
    }
    this.samples = [];
  }
}
