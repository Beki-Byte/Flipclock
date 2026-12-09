// Theme "Klassische Flipclock" (reference: two big cards on black).
//            12 / 09 / Mi.
//   [  16  ]   [  05  ]      seconds: two mini flaps bottom right in the minute card
//      KORNWESTHEIM · BEWÖLKT · 4 °C
import { FlapCell } from '../flap/FlapCell';
import { WEEKDAYS_SHORT } from '../flap/text';
import { getInfo, onInfo, type Info } from '../services/info';
import { type Settings } from '../settings';

const pad = (n: number) => String(n).padStart(2, '0');

export class ClassicClock {
  readonly el: HTMLElement;
  private hours: FlapCell;
  private minutes: FlapCell;
  private secs: FlapCell[] = [];
  private date: HTMLElement;
  private info: HTMLElement;
  private unsub: () => void;

  constructor(private s: Settings, private land: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'board classic';
    this.date = document.createElement('div');
    this.date.className = 'cl-date';
    const row = document.createElement('div');
    row.className = 'row';
    this.hours = new FlapCell('', { duration: 640, onLand: this.land });
    this.minutes = new FlapCell('', { duration: 640, onLand: this.land });
    if (s.showSeconds) {
      const box = document.createElement('div');
      box.className = 'cl-secs';
      for (let i = 0; i < 2; i++) {
        const c = new FlapCell('', { duration: 360, onLand: () => undefined, className: 'mini' });
        this.secs.push(c);
        box.append(c.el);
      }
      this.minutes.el.append(box);
    }
    row.append(this.hours.el, this.minutes.el);
    this.info = document.createElement('div');
    this.info.className = 'cl-info';
    this.info.addEventListener('click', () => window.dispatchEvent(new CustomEvent('open-settings', { detail: 'place' })));
    this.el.append(this.date, row, this.info);
    this.unsub = onInfo((i) => this.showInfo(i));
  }

  destroy(): void {
    this.unsub();
  }

  start(): void {
    this.tick(new Date());
    this.showInfo(getInfo());
  }

  tick(d: Date): void {
    const h = pad(d.getHours());
    const m = pad(d.getMinutes());
    if (this.hours.target !== h) this.hours.set(h);
    if (this.minutes.target !== m) this.minutes.set(m);
    if (this.secs.length) {
      const s = pad(d.getSeconds());
      this.secs.forEach((c, i) => c.target !== s[i] && c.set(s[i]));
    }
    const a = pad(d.getMonth() + 1);
    const b = pad(d.getDate());
    const [first, second] = this.s.dateOrder === 'md' ? [a, b] : [b, a];
    const text = `${first} / ${second} / ${WEEKDAYS_SHORT[d.getDay()]}`;
    if (this.date.dataset.text !== text) {
      this.date.dataset.text = text;
      this.date.innerHTML = '';
      text.split(' / ').forEach((part, i) => {
        if (i) {
          const sl = document.createElement('i');
          sl.textContent = '/';
          this.date.append(sl);
        }
        const sp = document.createElement('span');
        sp.textContent = part;
        this.date.append(sp);
      });
    }
  }

  private showInfo(i: Info): void {
    this.info.hidden = !this.s.classicInfo;
    const parts: string[] = [];
    if (i.place) parts.push(i.place.name);
    else parts.push(i.locationState === 'locating' ? 'Ort wird gesucht …' : 'Ort wählen');
    if (i.weather) parts.push(`${i.weather.text.charAt(0)}${i.weather.text.slice(1).toLowerCase()}`, `${Math.round(i.weather.temp)} °C`);
    this.info.textContent = parts.join('  ·  ');
  }

  layout(W: number, H: number): void {
    const stacked = H > W * 1.1;
    this.el.classList.toggle('stacked', stacked);
    let c: number;
    if (stacked) c = Math.min(W * 0.86, (H * 0.8) / 2.06);
    else c = Math.min((W * 0.92) / 2.05, H * 0.72);
    this.el.style.setProperty('--cw', `${Math.floor(c)}px`);
    this.el.style.setProperty('--ch', `${Math.floor(c)}px`);
  }
}
