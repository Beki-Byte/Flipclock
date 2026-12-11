// One split-flap cell with a real 3D flip.
//
//   .top     static upper half  – shows the NEXT character
//   .bottom  static lower half  – shows the CURRENT character until the flip is done
//   .leaf-top     upper half of the CURRENT character, falls down (0° -> -90°)
//   .leaf-bottom  lower half of the NEXT character, lands (90° -> 0°)
//
// set(target, steps) flips through `steps` (e.g. random characters on the
// airport board) and stops at `target`. A new set() replaces what is still
// queued, the running flip finishes first.

export interface FlapCellOptions {
  /** ms for one complete flip (both halves) */
  duration: number;
  /** called when a leaf lands – for the "klack" */
  onLand?: () => void;
  className?: string;
}

function half(cls: string): [HTMLDivElement, HTMLSpanElement] {
  const d = document.createElement('div');
  d.className = cls;
  const s = document.createElement('span');
  d.append(s);
  return [d, s];
}

export class FlapCell {
  readonly el: HTMLDivElement;
  private cur: string;
  private queue: string[] = [];
  private running = false;
  private top: HTMLSpanElement;
  private bottom: HTMLSpanElement;
  private leafTop: HTMLDivElement;
  private leafTopText: HTMLSpanElement;
  private leafBottom: HTMLDivElement;
  private leafBottomText: HTMLSpanElement;

  constructor(initial: string, private opts: FlapCellOptions) {
    this.cur = initial;
    this.el = document.createElement('div');
    this.el.className = 'flap' + (opts.className ? ' ' + opts.className : '');
    const [top, topText] = half('half top');
    const [bottom, bottomText] = half('half bottom');
    const [leafTop, leafTopText] = half('leaf leaf-top');
    const [leafBottom, leafBottomText] = half('leaf leaf-bottom');
    this.top = topText;
    this.bottom = bottomText;
    this.leafTop = leafTop;
    this.leafTopText = leafTopText;
    this.leafBottom = leafBottom;
    this.leafBottomText = leafBottomText;
    this.el.append(top, bottom, leafTop, leafBottom);
    this.show(initial);
  }

  get value(): string {
    return this.cur;
  }

  /** where the cell ends up once all queued flips are done */
  get target(): string {
    return this.queue.length ? this.queue[this.queue.length - 1] : this.cur;
  }

  set duration(ms: number) {
    this.opts.duration = ms;
  }

  /** Show a character at once, without animation. */
  show(ch: string): void {
    this.queue = [];
    this.cur = ch;
    this.top.textContent = ch;
    this.bottom.textContent = ch;
    this.el.classList.remove('flipping');
  }

  /** Flip through `steps`, then stop at `target`. */
  set(target: string, steps: string[] = []): void {
    if (document.hidden) {
      // no animations in a hidden tab – just be right when it comes back
      if (!this.running) this.show(target);
      else this.queue = [target];
      return;
    }
    this.queue = [...steps, target];
    if (!this.running) void this.run();
  }

  private async run(): Promise<void> {
    this.running = true;
    while (this.queue.length) {
      const next = this.queue.shift()!;
      if (next !== this.cur) await this.flipTo(next);
    }
    this.running = false;
  }

  private async flipTo(next: string): Promise<void> {
    const d = this.opts.duration;
    this.top.textContent = next;
    this.bottom.textContent = this.cur;
    this.leafTopText.textContent = this.cur;
    this.leafBottomText.textContent = next;
    this.el.classList.add('flipping');
    // tell the clock cat (a cat sitting on this card tumbles down)
    if (!this.el.classList.contains('mini')) this.el.dispatchEvent(new CustomEvent('flapflip', { bubbles: true }));
    try {
      await this.leafTop.animate(
        [
          { transform: 'rotateX(0deg)', filter: 'brightness(1)' },
          { transform: 'rotateX(-90deg)', filter: 'brightness(0.55)' },
        ],
        { duration: d * 0.5, easing: 'cubic-bezier(.45,0,.9,.6)', fill: 'forwards' },
      ).finished;
      await this.leafBottom.animate(
        [
          { transform: 'rotateX(90deg)', filter: 'brightness(0.6)' },
          { transform: 'rotateX(0deg)', filter: 'brightness(1)' },
        ],
        { duration: d * 0.5, easing: 'cubic-bezier(.2,.7,.4,1.25)', fill: 'forwards' },
      ).finished;
    } catch {
      // animation cancelled (element removed) – just finish
    }
    this.bottom.textContent = next;
    this.cur = next;
    this.el.classList.remove('flipping');
    this.leafTop.getAnimations().forEach((a) => a.cancel());
    this.leafBottom.getAnimations().forEach((a) => a.cancel());
    this.opts.onLand?.();
  }
}
