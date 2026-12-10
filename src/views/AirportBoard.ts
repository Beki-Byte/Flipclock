// Theme "Flughafentafel": a departure board.
//   ABFLUG / DEPARTURES                                   MI 09 DEZ
//   ZEIT    ORT            WETTER       TEMP    STATUS
//   16:05   KORNWESTHEIM   BEWÖLKT      4°C     PÜNKTLICH
//   09:05   ISTANBUL       SONNIG       12°C    +2 STD     <- favourite cities
//   (remaining rows: empty flap raster)
import { FlapCell } from '../flap/FlapCell';
import { setAirportRow } from '../flap/board';
import { boardText, fit, MONTHS_BOARD, WEEKDAYS_BOARD } from '../flap/text';
import { getInfo, onInfo, type Info } from '../services/info';
import { cityTime, cityWeather, getCities, isDayThere, onCities, timeDiffText, type City } from '../services/cities';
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
const COMPACT = 0.75; // cell size of the compact city list on upright phones

interface CityRow {
  city: City;
  cells: Map<Field['key'], FlapCell[]>;
  texts: Map<string, string>;
  status: HTMLElement | null;
}

export class AirportBoard {
  readonly el: HTMLElement;
  private fields: Field[];
  private cells = new Map<Field['key'], FlapCell[]>();
  private dateCells: FlapCell[] = [];
  private extraRows: HTMLElement;
  private unsub: () => void;
  private texts = new Map<string, string>();
  private cityRows: CityRow[] = [];
  private unsubCities: () => void;
  private size = { W: 0, H: 0 };

  constructor(private s: Settings, private land: () => void) {
    this.fields = [
      { key: 'time', label: 'ZEIT', en: 'TIME', n: s.showSeconds ? 8 : 5, align: 'left' },
      { key: 'place', label: 'ORT', en: 'DESTINATION', n: 14, align: 'left' },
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
    // cities added / removed / moved: rebuild the rows and flip them in;
    // only new weather: flip just the fields that changed
    let ids = getCities().map((c) => c.id).join();
    this.unsubCities = onCities(() => {
      const now = getCities().map((c) => c.id).join();
      if (now !== ids) {
        const known = new Set(ids.split(','));
        ids = now;
        // rows of cities that were already there appear at once,
        // only a newly added city flips in
        this.layout(this.size.W, this.size.H, known);
        this.fillCities('wild', (id) => !known.has(id));
      } else this.fillCities('change');
    });
  }

  destroy(): void {
    this.unsub();
    this.unsubCities();
  }

  start(): void {
    const now = new Date();
    this.setField('time', this.timeText(now), true, 0);
    this.showInfo(getInfo(), true);
    setAirportRow(this.dateCells, this.dateText(now), true, 4);
    this.fillCities('wild');
  }

  tick(now: Date): void {
    this.setField('time', this.timeText(now), false, 0);
    const d = this.dateText(now);
    if (this.texts.get('date') !== d) {
      this.texts.set('date', d);
      setAirportRow(this.dateCells, d, false, 0);
    }
    this.fillCities('tick');
  }

  /** the texts of one city row */
  private cityTexts(c: City, now: Date): Record<Field['key'], string> {
    const w = cityWeather(c.id);
    const status = this.s.cityStatus === 'daynight' ? (isDayThere(c, now) ? 'TAG' : 'NACHT') : timeDiffText(c.timezone, now);
    return {
      time: cityTime(c.timezone, now, this.s.showSeconds),
      place: c.name,
      weather: w?.text ?? '',
      temp: w ? `${Math.round(w.temp)}°C` : '',
      status,
    };
  }

  /**
   * Put the cities on their rows.
   * wild = new rows (flip in), change = data changed (flip what changed),
   * tick = every second (short flips), instant = after a resize (no animation)
   */
  private fillCities(mode: 'wild' | 'change' | 'tick' | 'instant', only?: (id: string) => boolean): void {
    const now = new Date();
    this.cityRows.forEach((row, r) => {
      if (only && !only(row.city.id)) return;
      const t = this.cityTexts(row.city, now);
      for (const f of this.fields) {
        const cells = row.cells.get(f.key);
        if (!cells) continue;
        const n = cells.length;
        const text = fit(boardText(t[f.key]), n, f.align);
        if (mode !== 'wild' && mode !== 'instant' && row.texts.get(f.key) === text) continue;
        row.texts.set(f.key, text);
        if (mode === 'instant') cells.forEach((c, i) => c.show(text[i] ?? ' '));
        else setAirportRow(cells, text, mode === 'wild', mode === 'wild' ? this.orderOf(f.key) + r * 3 : 0);
      }
      if (row.status) {
        const day = isDayThere(row.city, now);
        row.status.setAttribute('data-tone', this.s.cityStatus === 'daynight' ? (day ? 'ok' : 'info') : day ? 'ok' : 'info');
      }
    });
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

  private setField(key: Field['key'], text: string, start: boolean, order = this.orderOf(key)): void {
    const f = this.fields.find((x) => x.key === key)!;
    const t = fit(boardText(text), f.n, f.align);
    if (!start && this.texts.get(key) === t) return;
    this.texts.set(key, t);
    setAirportRow(this.cells.get(key)!, t, start, start ? order : 0);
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

  /** Size the cells; city rows and empty rows fill the rest of the board. */
  layout(W: number, H: number, known?: Set<string>): void {
    if (!W || !H) return;
    this.size = { W, H };
    const stacked = H > W * 1.1;
    this.el.classList.toggle('stacked', stacked);
    const cities = getCities();
    let cw: number;
    if (stacked) {
      const n = Math.max(...this.fields.map((f) => f.n));
      const byW = (W * 0.9) / (n + (n - 1) * GAP + 1.6);
      // header ~2.2 rows, each field: label 0.55 + cells 1 + gap 0.35,
      // compact city list: title 0.8 + 0.95 per city (max 6)
      const listH = cities.length ? 0.8 + Math.min(6, cities.length) * 0.95 : 0;
      const byH = ((H * 0.9) / (2.2 + this.fields.length * 1.9 + listH)) * RATIO;
      cw = Math.min(byW, byH);
    } else {
      const cells = this.fields.reduce((a, f) => a + f.n + (f.n - 1) * GAP, 0);
      const byW = (W * 0.95) / (cells + (this.fields.length - 1) * COL + 1.2);
      const byH = ((H * 0.9) / (4.6 + Math.min(3, cities.length) * 1.25)) * RATIO;
      cw = Math.min(byW, byH);
    }
    const ch = cw / RATIO;
    this.el.style.setProperty('--cw', `${cw.toFixed(2)}px`);
    this.el.style.setProperty('--ch', `${ch.toFixed(2)}px`);

    this.extraRows.textContent = '';
    this.cityRows = [];
    const mk = (n: number, list?: FlapCell[]) => {
      const flaps = document.createElement('div');
      flaps.className = 'ab-flaps';
      for (let i = 0; i < n; i++) {
        const c = new FlapCell(' ', { duration: 70, onLand: list ? this.land : undefined });
        list?.push(c);
        flaps.append(c.el);
      }
      return flaps;
    };

    if (stacked) {
      // compact list: time, city, temperature
      if (!cities.length) return;
      const title = document.createElement('div');
      title.className = 'ab-fieldlabel ab-listtitle';
      title.innerHTML = '<b>WEITERE STÄDTE</b><small>OTHER CITIES</small>';
      this.extraRows.append(title);
      const fit = Math.max(1, Math.floor((H * 0.92 - this.el.getBoundingClientRect().height + this.extraRows.getBoundingClientRect().height) / (ch * COMPACT * 1.25)));
      const compact: [Field['key'], number][] = [
        ['time', this.s.showSeconds ? 8 : 5],
        ['place', 9],
        ['temp', 4],
      ];
      for (const city of cities.slice(0, Math.min(6, fit))) {
        const row = document.createElement('div');
        row.className = 'ab-row compact';
        const cells = new Map<Field['key'], FlapCell[]>();
        for (const [key, n] of compact) {
          const list: FlapCell[] = [];
          const field = document.createElement('div');
          field.className = `ab-field f-${key}`;
          field.style.setProperty('--n', String(n));
          field.append(mk(n, list));
          cells.set(key, list);
          row.append(field);
        }
        this.cityRows.push({ city, cells, texts: new Map(), status: null });
        this.extraRows.append(row);
      }
      this.fillCities('instant', known ? (id) => known.has(id) : undefined);
      return;
    }

    const used = ch * (1.9 + 0.9 + 1.25) + cw * 1.2; // header, column heads, first row, padding
    const rows = Math.max(Math.min(cities.length, 7), Math.min(7, Math.floor((H * 0.92 - used) / (ch * 1.25))));
    for (let r = 0; r < rows; r++) {
      const city = cities[r];
      const row = document.createElement('div');
      row.className = 'ab-row';
      const cells = new Map<Field['key'], FlapCell[]>();
      let status: HTMLElement | null = null;
      for (const f of this.fields) {
        const field = document.createElement('div');
        field.className = `ab-field${city ? ' f-' + f.key : ''}`;
        field.style.setProperty('--n', String(f.n));
        const list: FlapCell[] = [];
        field.append(mk(f.n, city ? list : undefined));
        if (city) cells.set(f.key, list);
        if (city && f.key === 'status') status = field;
        row.append(field);
      }
      if (city) this.cityRows.push({ city, cells, texts: new Map(), status });
      this.extraRows.append(row);
    }
    this.fillCities('instant', known ? (id) => known.has(id) : undefined);
  }
}
