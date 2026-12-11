// Start page: shows the chosen theme and keeps it ticking.
import { clack } from '../audio/synth';
import { getSettings, onSettings, type Settings } from '../settings';
import { AirportBoard } from './AirportBoard';
import { ClassicClock } from './ClassicClock';
import { ClockCat } from '../cat/ClockCat';

type Face = AirportBoard | ClassicClock;

export class ClockView {
  readonly el: HTMLElement;
  private face!: Face;
  private cat: ClockCat | null = null;
  private timer = 0;
  private unsub: () => void;
  private ro: ResizeObserver;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'view clock-view';
    this.build(getSettings());
    this.unsub = onSettings((s, changed) => {
      if (changed.some((k) => ['theme', 'showSeconds', 'dateOrder', 'classicInfo', 'cityStatus', 'catEnabled', 'catKind'].includes(k))) this.build(s);
      if (changed.includes('airportColor')) this.face.el.classList.toggle('white', s.airportColor === 'white');
    });
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.el);
    this.tick();
    document.addEventListener('visibilitychange', this.onVisible);
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.unsub();
    this.ro.disconnect();
    this.face.destroy();
    this.cat?.destroy();
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    if (!document.hidden) this.face.tick(new Date());
  };

  private land = () => {
    const s = getSettings();
    if (s.flapSound) clack(s.theme === 'classic' ? 1.3 : 0.8);
  };

  private build(s: Settings): void {
    this.face?.destroy();
    this.cat?.destroy();
    this.cat = null;
    this.el.textContent = '';
    this.face = s.theme === 'airport' ? new AirportBoard(s, this.land) : new ClassicClock(s, this.land);
    this.el.append(this.face.el);
    this.layout();
    this.face.start();
    // the cat moves in once the clock has its size
    if (s.catEnabled) requestAnimationFrame(() => (this.cat = new ClockCat(this.el, this.face.el)));
  }

  /** for the crash overlay */
  get clockCat(): ClockCat | null {
    return this.cat;
  }

  private layout(): void {
    this.face.layout(this.el.clientWidth || window.innerWidth, this.el.clientHeight || window.innerHeight);
  }

  private tick = () => {
    this.face.tick(new Date());
    this.timer = window.setTimeout(this.tick, 1000 - (Date.now() % 1000) + 15);
  };
}
