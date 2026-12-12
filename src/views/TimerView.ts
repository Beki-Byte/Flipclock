// Countdown timer in the chosen theme. Space = start/pause.
import { Readout } from '../flap/Readout';
import { clack } from '../audio/synth';
import { getSettings, onSettings, type Settings } from '../settings';
import { formatTimer, onTimer, remaining, resetTimer, setDuration, startPause, timer } from '../services/timer';
import { mountCat, toolButton, toolHeader } from './tool';
import type { ClockCat } from '../cat/ClockCat';

const PRESETS = [1, 5, 10, 15, 25, 30, 45, 60];

export class TimerView {
  readonly el: HTMLElement;
  private board!: HTMLElement;
  private readout!: Readout;
  private startBtn!: HTMLButtonElement;
  private setup!: HTMLElement;
  private presetBtns: [number, HTMLButtonElement][] = [];
  private custom!: HTMLInputElement;
  private tickTimer = 0;
  private unsubs: (() => void)[] = [];
  private ro: ResizeObserver;
  private cat: ClockCat | null = null;
  private catFrame = 0;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'view tool-view';
    this.build(getSettings());
    this.unsubs.push(
      onSettings((s, changed) => {
        if (changed.some((k) => ['theme', 'catEnabled', 'catKind'].includes(k))) this.build(s);
        if (changed.includes('airportColor')) this.board.classList.toggle('white', s.airportColor === 'white');
      }),
      onTimer(() => this.update(true)),
    );
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.el);
    this.tickTimer = window.setInterval(() => this.update(false), 200);
    window.addEventListener('keydown', this.onKey);
  }

  destroy(): void {
    clearInterval(this.tickTimer);
    this.unsubs.forEach((u) => u());
    this.ro.disconnect();
    cancelAnimationFrame(this.catFrame);
    this.cat?.destroy();
    this.cat = null;
    window.removeEventListener('keydown', this.onKey);
  }

  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, .panel')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      startPause();
    }
  };

  private land = () => {
    const s = getSettings();
    if (s.flapSound) clack(s.theme === 'classic' ? 1.1 : 0.6);
  };

  get clockCat(): ClockCat | null {
    return this.cat;
  }

  private build(s: Settings): void {
    cancelAnimationFrame(this.catFrame);
    this.cat?.destroy();
    this.cat = null;
    this.el.textContent = '';
    this.board = document.createElement('div');
    this.board.className = `board tool ${s.theme}` + (s.theme === 'airport' && s.airportColor === 'white' ? ' white' : '');
    this.board.append(toolHeader(s.theme, 'TIMER', 'COUNTDOWN', 'timer'));
    this.readout = new Readout(s.theme, this.land);
    this.board.append(this.readout.el);

    // choose the time: presets, -1 / +1 minute, own value
    this.setup = document.createElement('div');
    this.setup.className = 'timer-setup';
    const presets = document.createElement('div');
    presets.className = 'chips';
    this.presetBtns = PRESETS.map((m) => {
      const b = toolButton(`${m} MIN`, () => setDuration(m * 60_000));
      b.classList.add('chip');
      presets.append(b);
      return [m, b] as [number, HTMLButtonElement];
    });
    const fine = document.createElement('div');
    fine.className = 'chips';
    const minus = toolButton('− 1 MIN', () => setDuration(timer().duration - 60_000));
    const plus = toolButton('+ 1 MIN', () => setDuration(timer().duration + 60_000));
    this.custom = document.createElement('input');
    this.custom.type = 'number';
    this.custom.min = '1';
    this.custom.max = '999';
    this.custom.inputMode = 'numeric';
    this.custom.placeholder = 'Minuten';
    this.custom.className = 'tool-input';
    this.custom.setAttribute('aria-label', 'Eigene Zeit in Minuten');
    this.custom.addEventListener('change', () => {
      const m = Number(this.custom.value);
      if (m > 0) setDuration(m * 60_000);
      this.custom.value = '';
    });
    [minus, plus].forEach((b) => b.classList.add('chip'));
    fine.append(minus, this.custom, plus);
    this.setup.append(presets, fine);
    this.board.append(this.setup);

    const controls = document.createElement('div');
    controls.className = 'tool-controls';
    this.startBtn = toolButton('START', () => startPause(), 'primary');
    controls.append(this.startBtn, toolButton('ZURÜCK', () => resetTimer()));
    this.board.append(controls);
    this.el.append(this.board);
    this.layout();
    // the cat moves in once the page has its size
    this.catFrame = requestAnimationFrame(() => (this.cat = mountCat(this.el, s.theme === 'airport' ? this.board : this.readout.el, null)));
    this.update(true);
  }

  private layout(): void {
    const W = this.el.clientWidth || window.innerWidth;
    const H = this.el.clientHeight || window.innerHeight;
    const portrait = H > W * 1.1;
    if (getSettings().theme === 'airport') {
      this.readout.layout(Math.min(W * 0.86, 1000), H * (portrait ? 0.2 : 0.34));
      const cw = Math.min(W / 40, 22);
      this.board.style.setProperty('--cw', `${cw}px`);
      this.board.style.setProperty('--ch', `${cw / 0.66}px`);
    } else this.readout.layout(W * 0.9, H * (portrait ? 0.32 : 0.5));
  }

  private update(force: boolean): void {
    const t = timer();
    if (!force && !t.running) return;
    const withHours = t.duration >= 3600 * 1000;
    const text = formatTimer(remaining(), withHours);
    if (getSettings().theme === 'airport') this.readout.set(text, []);
    else this.readout.set(text, text.split(':'));
    if (!force) return;
    const idle = !t.running && !t.ringing && t.left === t.duration;
    this.startBtn.textContent = t.running ? 'PAUSE' : idle ? 'START' : 'WEITER';
    this.startBtn.disabled = t.ringing;
    this.setup.classList.toggle('locked', !idle);
    this.presetBtns.forEach(([m, b]) => b.setAttribute('aria-pressed', String(t.duration === m * 60_000)));
    this.board.classList.toggle('ringing', t.ringing);
  }
}
