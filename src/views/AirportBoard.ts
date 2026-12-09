// Theme "Flughafentafel": a departure board.
//   ABFLUG / DEPARTURES                                   MI 09 DEZ
//   ZEIT    ORT            WETTER       TEMP    STATUS
//   16:05   KORNWESTHEIM   BEWÖLKT      4°C     PÜNKTLICH
//   (more rows with an empty flap raster, later: favourite cities)
import { FlapCell } from '../flap/FlapCell';
import { setAirportRow } from '../flap/board';
import { boardText, fit, MONTHS_BOARD, WEEKDAYS_BOARD } from '../flap/text';
import { getInfo, onInfo, type Info } from '../services/info';
import { type Settings } from '../settings';

interface Field {
  key: 'time' | 'place' | 'weather' | 'temp' | 'status';
  label: string;
  en: string;
  n: number;
  align: 'left' | 'right';
}

const pad = (n: number) => String(n).padStart(2, '0');
const GAP = 0.08; // gap between cells of a field, in cell widths
const COL = 0.9; // gap between fields
const RATIO = 0.66; // cell width / height

export class AirportBoard {
  readonly el: HTMLElement;
  private fields: Field[];
  private cells = new Map<Field['key'], FlapCell[]>();
  private dateCells: FlapCell[] = [];
  private extraRows: HTMLElement;
  private unsub: () => void;
  private texts = new Map<string, string>();

  constructor(private s: Settings, private land: () => void) {
    this.fields = [
      { key: 'time', label: 'ZEIT', en: 'TIME', n: s.showSeconds ? 8 : 5, align: 'left' },
      { key: 'place', label: 'ORT', en: 'DESTINATION', n: 12, align: 'left' },
      { key: 'weather', label: 'WETTER', en: 'WEATHER', n: 10, align: 'left' },
      { key: 'temp', label: 'TEMP', en: 'TEMP.', n: 5, align: 'right' },
      { key: 'status', label: 'STATUS', en: 'REMARKS', n: 9, align: 'left' },
    ];
    this.el = document.createElement('div');
    this.el.className = 'board airport' + (s.airportColor === 'white' ? ' white' : '');

    // header
    const head = document.createElement('header');
    head.className = 'ab-head';
    head.innerHTML =
      '<svg class="ab-plane" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>' +
      '<div class="ab-title"><b>ABFLUG</b><small>DEPARTURES</small></div>';
    const date = document.createElement('div');
    date.className = 'ab-date';
    for (let i = 0; i < 9; i++) {
      const c = new FlapCell(' ', { duration: 70, onLand: this.land });
      this.dateCells.push(c);
      date.append(c.el);
    }
    head.append(date);

    // column heads + the first row
    const table = document.createElement('div');
    table.className = 'ab-table';
    const heads = document.createElement('div');
    heads.className = 'ab-heads';
    const row = document.createElement('div');
    row.className = 'ab-row main';
    for (const f of this.fields) {
      const h = document.createElement('div');
      h.className = 'ab-colhead';
      h.style.setProperty('--n', String(f.n));
      h.innerHTML = `<b>${f.label}</b><small>${f.en}</small>`;
      heads.append(h);

      const cell = document.createElement('div');
      cell.className = `ab-field f-${f.key}`;
      cell.style.setProperty('--n', String(f.n));
      // in the upright layout every field gets its own label
      const lab = document.createElement('div');
      lab.className = 'ab-fieldlabel';
      lab.innerHTML = `<b>${f.label}</b><small>${f.en}</small>`;
      const flaps = document.createElement('div');
      flaps.className = 'ab-flaps';
      const list: FlapCell[] = [];
      for (let i = 0; i < f.n; i++) {
        const c = new FlapCell(' ', { duration: 70, onLand: this.land });
        list.push(c);
        flaps.append(c.el);
      }
      this.cells.set(f.key, list);
      cell.append(lab, flaps);
      if (f.key === 'place') {
        cell.title = 'Ort ändern';
        cell.addEventListener('click', () => window.dispatchEvent(new CustomEvent('open-settings', { detail: 'place' })));
      }
      row.append(cell);
    }
    this.extraRows = document.createElement('div');
    this.extraRows.className = 'ab-extra';
    table.append(heads, row, this.extraRows);
    this.el.append(head, table);

    this.unsub = onInfo((i) => this.showInfo(i, false));
  }

  destroy(): void {
    this.unsub();
  }

  start(): void {
    const now = new Date();
    this.setField('time', this.timeText(now), true, 0);
    this.showInfo(getInfo(), true);
    setAirportRow(this.dateCells, this.dateText(now), true, 4);
  }

  tick(now: Date): void {
    this.setField('time', this.timeText(now), false, 0, true);
    const d = this.dateText(now);
    if (this.texts.get('date') !== d) {
      this.texts.set('date', d);
      setAirportRow(this.dateCells, d, false, 0);
    }
  }

  private timeText(d: Date): string {
    const t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return this.s.showSeconds ? `${t}:${pad(d.getSeconds())}` : t;
  }

  private dateText(d: Date): string {
    return `${WEEKDAYS_BOARD[d.getDay()]} ${pad(d.getDate())} ${MONTHS_BOARD[d.getMonth()]}`;
  }

  /** order = where the field starts in the row, so the whole row stops left to right */
  private orderOf(key: Field['key']): number {
    let o = 0;
    for (const f of this.fields) {
      if (f.key === key) return o;
      o += f.n;
    }
    return o;
  }

  private setField(key: Field['key'], text: string, start: boolean, order = this.orderOf(key), quick = false): void {
    const f = this.fields.find((x) => x.key === key)!;
    const t = fit(boardText(text), f.n, f.align);
    if (!start && this.texts.get(key) === t) return;
    this.texts.set(key, t);
    setAirportRow(this.cells.get(key)!, t, start, start ? order : 0, quick);
  }

  private showInfo(i: Info, start: boolean): void {
    let place = i.place?.name ?? '';
    if (!i.place) place = i.locationState === 'locating' ? 'ORTUNG ...' : 'ORT WÄHLEN';
    this.setField('place', place, start);
    this.setField('weather', i.weather?.text ?? (i.place ? 'LÄDT ...' : ''), start);
    this.setField('temp', i.weather ? `${Math.round(i.weather.temp)}°C` : '', start);
    this.setField('status', i.status.text, start);
    const st = this.el.querySelector('.f-status');
    st?.setAttribute('data-tone', i.status.tone);
  }

  /** Size the cells and add as many empty rows as fit. */
  layout(W: number, H: number): void {
    const stacked = H > W * 1.1;
    this.el.classList.toggle('stacked', stacked);
    let cw: number;
    if (stacked) {
      const n = Math.max(...this.fields.map((f) => f.n));
      const byW = (W * 0.9) / (n + (n - 1) * GAP + 1.6);
      // header ~2.2 rows, each field: label 0.55 + cells 1 + gap 0.35
      const byH = ((H * 0.9) / (2.2 + this.fields.length * 1.9)) * RATIO;
      cw = Math.min(byW, byH);
    } else {
      const cells = this.fields.reduce((a, f) => a + f.n + (f.n - 1) * GAP, 0);
      const byW = (W * 0.95) / (cells + (this.fields.length - 1) * COL + 1.2);
      const byH = ((H * 0.9) / 4.6) * RATIO;
      cw = Math.min(byW, byH);
    }
    const ch = cw / RATIO;
    this.el.style.setProperty('--cw', `${cw.toFixed(2)}px`);
    this.el.style.setProperty('--ch', `${ch.toFixed(2)}px`);

    // empty rows below (the flap raster of a real board)
    this.extraRows.textContent = '';
    if (stacked) return;
    const used = ch * (1.9 + 0.9 + 1.25) + cw * 1.2; // header, column heads, first row, padding
    const rows = Math.max(0, Math.min(7, Math.floor((H * 0.92 - used) / (ch * 1.25))));
    for (let r = 0; r < rows; r++) {
      const row = document.createElement('div');
      row.className = 'ab-row';
      for (const f of this.fields) {
        const field = document.createElement('div');
        field.className = 'ab-field';
        field.style.setProperty('--n', String(f.n));
        const flaps = document.createElement('div');
        flaps.className = 'ab-flaps';
        for (let i = 0; i < f.n; i++) flaps.append(new FlapCell(' ', { duration: 70 }).el);
        field.append(flaps);
        row.append(field);
      }
      this.extraRows.append(row);
    }
  }
}
