// Start page: the time in the chosen theme.
import { FlapCell } from '../flap/FlapCell';
import { setAirportRow, setClassic } from '../flap/board';
import { clack } from '../audio/synth';
import { getSettings, onSettings, type Settings } from '../settings';

const pad = (n: number) => String(n).padStart(2, '0');

export class ClockView {
  readonly el: HTMLElement;
  private cells: FlapCell[] = [];
  private timer = 0;
  private unsub: () => void;
  private ro: ResizeObserver;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'view clock-view';
    this.build(getSettings(), true);
    this.unsub = onSettings((s, changed) => {
      if (changed.some((k) => k === 'theme' || k === 'showSeconds')) this.build(s, true);
      if (changed.includes('airportColor')) this.el.querySelector('.board')?.classList.toggle('white', s.airportColor === 'white');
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
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    if (!document.hidden) this.update(false);
  };

  private land = () => {
    if (getSettings().flapSound) clack(getSettings().theme === 'classic' ? 1.3 : 0.8);
  };

  private build(s: Settings, start: boolean): void {
    this.el.textContent = '';
    this.cells = [];
    const board = document.createElement('div');
    board.className = `board ${s.theme}` + (s.theme === 'airport' && s.airportColor === 'white' ? ' white' : '');
    const row = document.createElement('div');
    row.className = 'row';

    const sep = () => {
      const d = document.createElement('div');
      d.className = 'sep';
      d.innerHTML = '<i></i><i></i>';
      return d;
    };
    const groups = s.showSeconds ? 3 : 2;

    if (s.theme === 'airport') {
      const label = document.createElement('div');
      label.className = 'board-label';
      label.innerHTML = '<span>UHRZEIT</span><span class="sub">ORTSZEIT</span>';
      board.append(label);
    }
    for (let g = 0; g < groups; g++) {
      if (g) row.append(sep());
      const group = document.createElement('div');
      group.className = 'group';
      if (s.theme === 'airport') {
        for (let k = 0; k < 2; k++) {
          const c = new FlapCell(' ', { duration: 70, onLand: this.land });
          this.cells.push(c);
          group.append(c.el);
        }
      } else {
        const c = new FlapCell('', { duration: 620, onLand: this.land, className: g === 2 ? 'small' : '' });
        this.cells.push(c);
        group.append(c.el);
      }
      row.append(group);
    }
    board.append(row);
    this.el.append(board);
    this.layout();
    this.update(start);
  }

  /** Size the cells so the row fills the screen in any orientation. */
  private layout(): void {
    const board = this.el.querySelector<HTMLElement>('.board');
    if (!board) return;
    const W = this.el.clientWidth || window.innerWidth;
    const H = this.el.clientHeight || window.innerHeight;
    const s = getSettings();
    const groups = s.showSeconds ? 3 : 2;
    // phone upright: hours above minutes, much bigger digits
    const stacked = H > W * 1.15;
    board.classList.toggle('stacked', stacked);
    let cw: number;
    let ch: number;
    if (s.theme === 'airport') {
      const ratio = 0.68; // cell width / height
      // board padding (0.35 cw each side) and label + padding above/below (~0.95 ch)
      if (stacked) {
        const byW = (W * 0.92) / (2 + 0.07 + 0.7);
        const byH = ((H * 0.86) / (groups + 0.12 * (groups - 1) + 0.95)) * ratio;
        cw = Math.min(byW, byH);
      } else {
        const n = groups * 2;
        const byW = (W * 0.94) / (n + 0.45 * (groups - 1) + 0.07 * (n - 1) + 0.7);
        const byH = ((H * 0.9) / 1.95) * ratio;
        cw = Math.min(byW, byH);
      }
      ch = cw / ratio;
    } else {
      const ratio = 1.05;
      if (stacked) {
        const hUnits = 2 + (s.showSeconds ? 0.6 : 0) + 0.1 * (groups - 1);
        cw = Math.min(W * 0.82, ((H * 0.86) / hUnits) * ratio);
      } else {
        const units = 2 + (s.showSeconds ? 0.6 : 0) + 0.3 * (groups - 1);
        cw = Math.min((W * 0.92) / units, H * 0.7 * ratio);
      }
      ch = cw / ratio;
    }
    board.style.setProperty('--cw', `${Math.floor(cw)}px`);
    board.style.setProperty('--ch', `${Math.floor(ch)}px`);
  }

  private update(start: boolean): void {
    const s = getSettings();
    const d = new Date();
    const parts = [pad(d.getHours()), pad(d.getMinutes())];
    if (s.showSeconds) parts.push(pad(d.getSeconds()));
    if (s.theme === 'airport') {
      setAirportRow(this.cells, parts.join(''), start);
    } else {
      parts.forEach((p, i) => (start ? this.cells[i].set(p) : setClassic(this.cells[i], p)));
    }
  }

  private tick = () => {
    this.update(false);
    // wake up right after the next full second
    this.timer = window.setTimeout(this.tick, 1000 - (Date.now() % 1000) + 15);
  };
}
