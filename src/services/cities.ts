// Favourite cities: shown as extra rows on the departure board (later also
// on the world clock). Weather for all of them comes in ONE Open-Meteo request.
import { weatherText } from './weather';
import type { Weather } from './info';

export interface City {
  /** Open-Meteo geocoding id (or lat/lon) – unique key */
  id: string;
  name: string;
  /** e.g. "Türkei" or "Baden-Württemberg, Deutschland" */
  country: string;
  lat: number;
  lon: number;
  /** IANA time zone, e.g. Europe/Istanbul */
  timezone: string;
}

const KEY = 'flipclock.cities.v1';
const WKEY = 'flipclock.citiesWeather.v1';
const EVERY = 15 * 60 * 1000;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

let cities: City[] = read<City[]>(KEY, []);
let weather: Record<string, Weather> = read<Record<string, Weather>>(WKEY, {});
const listeners = new Set<() => void>();

function emit(save = true): void {
  if (save) {
    try {
      localStorage.setItem(KEY, JSON.stringify(cities));
      localStorage.setItem(WKEY, JSON.stringify(weather));
    } catch {
      // storage disabled
    }
  }
  listeners.forEach((fn) => fn());
}

export function getCities(): readonly City[] {
  return cities;
}

export function cityWeather(id: string): Weather | undefined {
  return weather[id];
}

export function onCities(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function addCity(c: City): void {
  if (cities.some((x) => x.id === c.id)) return;
  cities = [...cities, c];
  emit();
  void refreshWeather();
}

export function removeCity(id: string): void {
  cities = cities.filter((c) => c.id !== id);
  emit();
}

export function moveCity(id: string, dir: -1 | 1): void {
  const i = cities.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cities.length) return;
  const next = [...cities];
  [next[i], next[j]] = [next[j], next[i]];
  cities = next;
  emit();
}

export async function refreshWeather(): Promise<void> {
  if (!cities.length) return;
  const lat = cities.map((c) => c.lat.toFixed(4)).join(',');
  const lon = cities.map((c) => c.lon.toFixed(4)).join(',');
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`,
    );
    if (!res.ok) return;
    const data = (await res.json()) as unknown;
    // one location -> an object, several -> a list (same order as asked)
    const list = (Array.isArray(data) ? data : [data]) as { current: { temperature_2m: number; weather_code: number; is_day: number } }[];
    const asked = [...cities];
    list.forEach((d, i) => {
      const c = asked[i];
      if (!c || !d?.current) return;
      const isDay = d.current.is_day === 1;
      weather[c.id] = { code: d.current.weather_code, temp: d.current.temperature_2m, isDay, text: weatherText(d.current.weather_code, isDay), at: Date.now() };
    });
    emit();
  } catch {
    // offline: keep the last values
  }
}

export function initCities(): void {
  const oldest = Math.min(...cities.map((c) => weather[c.id]?.at ?? 0));
  if (!cities.length || Date.now() - oldest > EVERY) void refreshWeather();
  window.setInterval(refreshWeather, EVERY);
  window.addEventListener('online', () => void refreshWeather());
}

// ---------- time helpers ----------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('de-DE', { timeZone: tz, ...opts });
    fmtCache.set(key, f);
  }
  return f;
}

/** "HH:MM" (or "HH:MM:SS") in the city's time zone */
export function cityTime(tz: string, d: Date, seconds = false): string {
  try {
    return fmt(tz, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }).format(d);
  } catch {
    return '--:--';
  }
}

/** UTC offset of a time zone at a moment, in minutes */
export function tzOffset(tz: string, d: Date): number {
  try {
    const parts = fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    return Math.round((asUtc - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  } catch {
    return -d.getTimezoneOffset();
  }
}

/** "+2 STD", "-5:30 STD", "GLEICH" relative to this device */
export function timeDiffText(tz: string, d: Date): string {
  const diff = tzOffset(tz, d) - -d.getTimezoneOffset();
  if (diff === 0) return 'GLEICH';
  const sign = diff > 0 ? '+' : '-';
  const a = Math.abs(diff);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''} STD`;
}

/** is it day there? weather knows best, otherwise 6-20 h local time */
export function isDayThere(c: City, d: Date): boolean {
  const w = weather[c.id];
  if (w && Date.now() - w.at < 2 * EVERY) return w.isDay;
  const h = Number(cityTime(c.timezone, d).slice(0, 2));
  return h >= 6 && h < 20;
}
