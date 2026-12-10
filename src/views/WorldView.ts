// World clock: 3D globe with live day/night, country borders, info board.
import { Globe, type Marker } from '../world/Globe';
import { centerOf, countryAt, loadCountries, type Country } from '../world/countries';
import { FlapCell } from '../flap/FlapCell';
import { setAirportRow } from '../flap/board';
import { boardText, fit } from '../flap/text';
import { clack } from '../audio/synth';
import { getSettings, onSettings } from '../settings';
import { getInfo, onInfo } from '../services/info';
import { addCity, cityTime, getCities, onCities, removeCity, tzOffset } from '../services/cities';
import { weatherText } from '../services/weather';
import { toolHeader } from './tool';

interface Details {
  country: Country;
  capital: string;
  lat: number;
  lon: number;
  timezone: string;
  geoId?: number;
  weather?: { text: string; temp: number };
  error?: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** capital (or centre) of a country: coordinates, time zone, weather – via Open-Meteo */
async function lookup(c: Country): Promise<Details> {
  let lat: number;
  let lon: number;
  let capital = c.c;
  let timezone = '';
  let geoId: number | undefined;
  if (c.c) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(c.c)}&count=10&language=de&format=json`;
    const data = (await (await fetch(url)).json()) as {
      results?: { id: number; name: string; latitude: number; longitude: number; country_code?: string; timezone?: string }[];
    };
    const hit = data.results?.find((r) => r.country_code === c.a2) ?? data.results?.[0];
    if (hit) {
      lat = hit.latitude;
      lon = hit.longitude;
      capital = hit.name;
      timezone = hit.timezone ?? '';
      geoId = hit.id;
    } else ({ lat, lon } = centerOf(c));
  } else ({ lat, lon } = centerOf(c));
  const w = (await (
    await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,is_day&timezone=auto`,
    )
  ).json()) as { timezone?: string; current?: { temperature_2m: number; weather_code: number; is_day: number } };
  return {
    country: c,
    capital,
    lat,
    lon,
    timezone: timezone || w.timezone || 'UTC',
    geoId,
    weather: w.current ? { text: weatherText(w.current.weather_code, w.current.is_day === 1), temp: w.current.temperature_2m } : undefined,
  };
}

export class WorldView {
  readonly el: HTMLElement;
  private globe: Globe;
  private countries: Country[] = [];
  private panel: HTMLElement;
  private tip: HTMLElement;
  private details: Details | null = null;
  private selected: Country | null = null;
  private hovered: Country | null = null;
  private timer = 0;
  private unsubs: (() => void)[] = [];
  private flaps = new Map<string, FlapCell[]>();
  private flapsStarted = false;
  private seq = 0;

  constructor() {
    const s = getSettings();
    this.el = el('section', `view world-view ${s.theme}`);
    const stage = el('div', 'globe-stage');
    this.el.append(stage);
    const head = el('div', `world-head board ${s.theme}` + (s.airportColor === 'white' ? ' white' : ''));
    head.append(toolHeader(s.theme, 'WELTUHR', 'WORLD CLOCK', 'globe'));
    head.append(el('p', 'world-hint', 'Ziehen zum Drehen · Zoomen mit Mausrad oder zwei Fingern · Land antippen'));
    this.el.append(head);
    this.tip = el('div', 'globe-tip');
    this.el.append(this.tip);
    this.panel = el('div', 'world-panel');
    this.el.append(this.panel);

    this.globe = new Globe(stage);
    const home = getInfo().place;
    this.globe.lookAt(home?.lat ?? 30, home?.lon ?? 10, 3.7);
    Object.assign(window, { __globe: this.globe }); // test hook
    this.globe.onPick = (lat, lon) => this.pick(lat, lon);
    this.globe.onHover = (lat, lon) => this.hover(lat, lon);

    void loadCountries()
      .then((list) => {
        this.countries = list;
        this.globe.setBorders(list);
      })
      .catch(() => this.showError('Länderkarte konnte nicht geladen werden (offline?).'));

    this.updateMarkers();
    this.unsubs.push(
      onCities(() => {
        this.updateMarkers();
        this.renderPanel(false);
      }),
      onInfo(() => this.updateMarkers()),
      onSettings((_, changed) => changed.some((k) => k === 'theme' || k === 'airportColor') && window.dispatchEvent(new HashChangeEvent('hashchange'))),
    );
    this.timer = window.setInterval(() => this.tickTime(), 1000);
    window.addEventListener('keydown', this.onKey);
  }

  destroy(): void {
    clearInterval(this.timer);
    this.unsubs.forEach((u) => u());
    window.removeEventListener('keydown', this.onKey);
    this.globe.destroy();
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.selected) this.close();
  };

  private updateMarkers(): void {
    const list: Marker[] = getCities().map((c) => ({ id: c.id, lat: c.lat, lon: c.lon, label: c.name }));
    const home = getInfo().place;
    if (home) list.unshift({ id: 'home', lat: home.lat, lon: home.lon, label: home.name, home: true });
    this.globe.setMarkers(list);
  }

  private hover(lat: number, lon: number): void {
    const c = Number.isNaN(lat) ? null : countryAt(this.countries, lon, lat);
    if (c === this.hovered) return;
    this.hovered = c;
    this.globe.setHighlight(c, this.selected);
    this.tip.textContent = c?.n ?? '';
    this.tip.classList.toggle('show', !!c);
  }

  private pick(lat: number, lon: number): void {
    const c = countryAt(this.countries, lon, lat);
    if (!c) {
      this.close();
      return;
    }
    this.selected = c;
    this.globe.setHighlight(this.hovered, c);
    this.details = null;
    this.renderPanel(true);
    const my = ++this.seq;
    lookup(c)
      .then((d) => {
        if (my !== this.seq) return;
        this.details = d;
        this.renderPanel(false);
      })
      .catch(() => {
        if (my !== this.seq) return;
        const { lat: la, lon: lo } = centerOf(c);
        this.details = { country: c, capital: c.c, lat: la, lon: lo, timezone: '', error: true };
        this.renderPanel(false);
      });
  }

  private close(): void {
    this.selected = null;
    this.details = null;
    this.seq++;
    this.globe.setHighlight(this.hovered, null);
    this.panel.classList.remove('show');
  }

  private showError(text: string): void {
    this.panel.textContent = text;
    this.panel.classList.add('show');
  }

  private land = () => {
    const s = getSettings();
    if (s.flapSound) clack(0.5);
  };

  private timeText(): string {
    const d = this.details;
    if (!d || !d.timezone) return d?.error ? '--:--' : '';
    return cityTime(d.timezone, new Date());
  }

  private diffText(): string {
    const d = this.details;
    if (!d?.timezone) return '';
    const now = new Date();
    const diff = tzOffset(d.timezone, now) + now.getTimezoneOffset();
    if (!diff) return 'wie bei dir';
    const h = Math.abs(diff) / 60;
    return `${diff > 0 ? '+' : '−'}${Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',')} Std. zu dir`;
  }

  /** the info board for the selected country; airport: flap rows, classic: a card */
  private renderPanel(fresh: boolean): void {
    if (!this.selected) return;
    const s = getSettings();
    const c = this.selected;
    const d = this.details;
    const loading = !d;
    const rows: [string, string, string, number][] = [
      ['land', 'LAND', 'COUNTRY', 16],
      ['capital', 'HAUPTSTADT', 'CAPITAL', 16],
      ['time', 'ORTSZEIT', 'LOCAL TIME', 5],
      ['weather', 'WETTER', 'WEATHER', 10],
      ['temp', 'TEMP', 'TEMP.', 5],
    ];
    const values: Record<string, string> = {
      land: c.n,
      capital: d ? d.capital || '—' : 'LÄDT ...',
      time: this.timeText(),
      weather: d?.weather?.text ?? (loading ? '' : d?.error ? 'OFFLINE' : ''),
      temp: d?.weather ? `${Math.round(d.weather.temp)}°C` : '',
    };
    const favId = d?.geoId ? String(d.geoId) : '';
    const isFav = !!favId && getCities().some((x) => x.id === favId);

    if (fresh || !this.panel.firstChild || this.panel.dataset.theme !== s.theme) {
      this.panel.textContent = '';
      this.panel.dataset.theme = s.theme;
      this.flaps.clear();
      const close = el('button', 'icon close-panel', '✕');
      close.type = 'button';
      close.setAttribute('aria-label', 'Schließen');
      close.onclick = () => this.close();
      if (s.theme === 'airport') {
        const board = el('div', 'board airport info-board' + (s.airportColor === 'white' ? ' white' : ''));
        for (const [key, de, en, n] of rows) {
          const row = el('div', 'info-row');
          const lab = el('div', 'ab-fieldlabel');
          lab.append(el('b', '', de), el('small', '', en));
          const flaps = el('div', 'ab-flaps');
          const cells: FlapCell[] = [];
          for (let i = 0; i < n; i++) {
            const f = new FlapCell(' ', { duration: 70, onLand: this.land });
            cells.push(f);
            flaps.append(f.el);
          }
          this.flaps.set(key, cells);
          row.append(lab, flaps);
          board.append(row);
        }
        this.panel.append(board);
      } else {
        const card = el('div', 'info-card');
        card.append(el('div', 'ic-country'), el('div', 'ic-capital'), el('div', 'ic-time'), el('div', 'ic-diff'), el('div', 'ic-weather'));
        this.panel.append(card);
      }
      const fav = el('button', 'tool-btn fav');
      fav.type = 'button';
      this.panel.append(fav, close);
      this.panel.classList.add('show');
    }

    if (s.theme === 'airport') {
      const start = !this.flapsStarted;
      for (const [key, , , n] of rows) {
        const cells = this.flaps.get(key)!;
        setAirportRow(cells, fit(boardText(values[key]), n, key === 'temp' ? 'right' : 'left'), start);
      }
      this.flapsStarted = true;
    } else {
      const q = (cls: string) => this.panel.querySelector<HTMLElement>(cls)!;
      q('.ic-country').textContent = c.n;
      q('.ic-capital').textContent = d ? (d.capital ? `Hauptstadt: ${d.capital}` : '') : 'lädt …';
      q('.ic-time').textContent = values.time;
      q('.ic-diff').textContent = this.diffText();
      q('.ic-weather').textContent = d?.weather ? `${d.weather.text.charAt(0)}${d.weather.text.slice(1).toLowerCase()} · ${Math.round(d.weather.temp)} °C` : d?.error ? 'Wetter gerade nicht erreichbar' : '';
    }

    const fav = this.panel.querySelector<HTMLButtonElement>('.fav')!;
    fav.disabled = !d || !d.timezone || !d.capital;
    fav.textContent = isFav ? '★ GEMERKT' : '☆ STADT MERKEN';
    fav.title = isFav ? 'Aus deinen Städten entfernen' : 'Zu deinen Städten (Flughafentafel) hinzufügen';
    fav.onclick = () => {
      if (!d || !d.capital) return;
      if (isFav) removeCity(favId);
      else
        addCity({
          id: favId || `${d.lat.toFixed(3)},${d.lon.toFixed(3)}`,
          name: d.capital,
          country: c.n,
          lat: d.lat,
          lon: d.lon,
          timezone: d.timezone,
        });
    };
  }

  private tickTime(): void {
    if (!this.selected || !this.details) return;
    const t = this.timeText();
    const cells = this.flaps.get('time');
    if (cells) setAirportRow(cells, fit(boardText(t), 5), false);
    const ic = this.panel.querySelector<HTMLElement>('.ic-time');
    if (ic) ic.textContent = t;
  }
}
