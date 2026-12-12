// Stopwatch in the chosen theme. Space = start/pause, L = lap, R = reset.
import { FlapCell } from '../flap/FlapCell';
import { setAirportRow } from '../flap/board';
import { Readout } from '../flap/Readout';
import { clack } from '../audio/synth';
import { getSettings, onSettings, type Settings } from '../settings';
import { elapsed, formatStopwatch, lap, onStopwatch, resetStopwatch, stopwatch, toggleStopwatch } from '../services/stopwatch';
import { mountCat, toolButton, toolHeader } from './tool';
import type { ClockCat } from '../cat/ClockCat';

const LAP_ROWS = 5;

export class StopwatchView {
  readonly el: HTMLElement;
  private board!: HTMLElement;
  private readout!: Readout;
  private lapCells: FlapCell[][] = [];
  private lapList: HTMLElement | null = null;
  private startBtn!: HTMLButtonElement;
  private lapBtn!: HTMLButtonElement;
  private timer = 0;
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
      onStopwatch(() => this.update(true)),
    );
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.el);
    this.timer = window.setInterval(() => this.update(false), 50);
    window.addEventListener('keydown', this.onKey);
  }

  destroy(): void {
    clearInterval(this.timer);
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
      toggleStopwatch();
    } else if (e.key === 'l' || e.key === 'L') lap();
    else if (e.key === 'r' || e.key === 'R') resetStopwatch();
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
    this.lapCells = [];
    this.lapList = null;
    this.board = document.createElement('div');
    this.board.className = `board tool ${s.theme}` + (s.theme === 'airport' && s.airportColor === 'white' ? ' white' : '');
    this.board.append(toolHeader(s.theme, 'STOPPUHR', 'STOPWATCH', 'stopwatch'));
    this.readout = new Readout(s.theme, this.land, true);
    this.board.append(this.readout.el);

    if (s.theme === 'airport') {
      // laps as board rows: NR | RUNDE | GESAMT
      const table = document.createElement('div');
      table.className = 'ab-table laps';
      const heads = document.createElement('div');
      heads.className = 'ab-heads';
      const cols: [string, string, number][] = [
        ['NR', 'LAP', 2],
        ['RUNDE', 'SPLIT', 7],
        ['GESAMT', 'TOTAL', 7],
      ];
      for (const [de, en, n] of cols) {
        const h = document.createElement('div');
        h.className = 'ab-colhead';
        h.style.setProperty('--n', String(n));
        h.innerHTML = `<b>${de}</b><small>${en}</small>`;
        heads.append(h);
      }
      table.append(heads);
      for (let r = 0; r < LAP_ROWS; r++) {
        const row = document.createElement('div');
        row.className = 'ab-row';
        const cells: FlapCell[] = [];
        for (const [, , n] of cols) {
          const field = document.createElement('div');
          field.className = 'ab-field';
          field.style.setProperty('--n', String(n));
          const flaps = document.createElement('div');
          flaps.className = 'ab-flaps';
          for (let i = 0; i < n; i++) {
            const c = new FlapCell(' ', { duration: 70, onLand: this.land });
            cells.push(c);
            flaps.append(c.el);
          }
          field.append(flaps);
          row.append(field);
        }
        this.lapCells.push(cells);
        table.append(row);
      }
      this.board.append(table);
    } else {
      this.lapList = document.createElement('ol');
      this.lapList.className = 'cl-laps';
      this.board.append(this.lapList);
    }

    const controls = document.createElement('div');
    controls.className = 'tool-controls';
    this.startBtn = toolButton('START', () => toggleStopwatch(), 'primary');
    this.lapBtn = toolButton('RUNDE', () => lap());
    controls.append(this.startBtn, this.lapBtn, toolButton('ZURÜCK', () => resetStopwatch()));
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
    const s = getSettings();
    const portrait = H > W * 1.1;
    if (s.theme === 'airport') {
      // height budget: header ~2 rows, read-out 24 %, lap table (heads + 5 rows) ~30 %, buttons
      this.readout.layout(Math.min(W * 0.86, 1100), H * (portrait ? 0.18 : 0.24));
      const byW = (W * 0.86) / (16 + 13 * 0.08 + 2 * 0.9 + 1.2);
      const byH = ((H * (portrait ? 0.28 : 0.3)) / (LAP_ROWS * 1.25 + 1.6)) * 0.66;
      const cw = Math.min(byW, byH);
      this.board.style.setProperty('--cw', `${cw.toFixed(2)}px`);
      this.board.style.setProperty('--ch', `${(cw / 0.66).toFixed(2)}px`);
    } else {
      this.readout.layout(W * 0.9, H * (portrait ? 0.3 : 0.5));
    }
  }

  private update(force: boolean): void {
    const st = stopwatch();
    if (!force && !st.running) return;
    const ms = elapsed();
    const text = formatStopwatch(ms);
    if (getSettings().theme === 'airport') this.readout.set(text, []);
    else {
      // classic: cards for minutes and seconds (hours: H, MM, SS), tenths as mini flap
      const parts = text.split(/[:.]/);
      if (text.includes('.')) this.readout.set(text, [parts[0], parts[1]], parts[2]);
      else this.readout.set(text, parts);
    }
    if (!force) return;
    this.startBtn.textContent = st.running ? 'PAUSE' : ms ? 'WEITER' : 'START';
    this.lapBtn.disabled = !st.running;
    const laps = st.laps.map((t, i) => ({ nr: i + 1, total: t, split: t - (st.laps[i - 1] ?? 0) })).reverse();
    if (this.lapCells.length) {
      this.lapCells.forEach((cells, r) => {
        const l = laps[r];
        const text = l ? `${String(l.nr).padStart(2, '0')}${formatStopwatch(l.split)}${formatStopwatch(l.total)}` : ' '.repeat(16);
        setAirportRow(cells, text, false);
      });
    } else if (this.lapList) {
      this.lapList.textContent = '';
      laps.slice(0, 6).forEach((l) => {
        const li = document.createElement('li');
        li.innerHTML = `<span>Runde ${l.nr}</span><b>${formatStopwatch(l.split)}</b><span>${formatStopwatch(l.total)}</span>`;
        this.lapList!.append(li);
      });
    }
  }
}
