// Current weather from Open-Meteo (free, no key), refreshed every 15 minutes.
import { getInfo, onInfo, setInfo, type Place, type Weather } from './info';

/** WMO weather code -> short German text for the board (max 10 characters). */
export function weatherText(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? 'SONNIG' : 'KLAR';
  if (code === 1) return 'HEITER';
  if (code === 2) return 'BEWÖLKT';
  if (code === 3) return 'BEDECKT';
  if (code === 45 || code === 48) return 'NEBEL';
  if (code >= 51 && code <= 57) return 'NIESELN';
  if (code === 65 || code === 67) return 'STARKREGEN';
  if (code >= 61 && code <= 67) return 'REGEN';
  if (code >= 71 && code <= 77) return 'SCHNEE';
  if (code >= 80 && code <= 82) return 'SCHAUER';
  if (code === 85 || code === 86) return 'SCHNEE';
  if (code >= 95) return 'GEWITTER';
  return 'WETTER ?';
}

export async function fetchWeather(p: Place): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(4)}&longitude=${p.lon.toFixed(4)}` +
    '&current=temperature_2m,weather_code,is_day&timezone=auto';
  const res = await fetch(url);
  if (!res.ok) throw new Error('Wetter nicht erreichbar');
  const d = (await res.json()) as { current: { temperature_2m: number; weather_code: number; is_day: number } };
  const isDay = d.current.is_day === 1;
  return {
    code: d.current.weather_code,
    temp: d.current.temperature_2m,
    isDay,
    text: weatherText(d.current.weather_code, isDay),
    at: Date.now(),
  };
}

const EVERY = 15 * 60 * 1000;
let timer = 0;
let lastKey = '';

async function refresh(): Promise<void> {
  const p = getInfo().place;
  if (!p) return;
  try {
    setInfo({ weather: await fetchWeather(p) });
  } catch {
    // offline: keep showing the last known weather
  }
}

export function initWeather(): void {
  const schedule = () => {
    clearInterval(timer);
    void refresh();
    timer = window.setInterval(refresh, EVERY);
  };
  // new place -> fetch at once
  onInfo((i) => {
    const key = i.place ? `${i.place.lat.toFixed(3)},${i.place.lon.toFixed(3)}` : '';
    if (key && key !== lastKey) {
      lastKey = key;
      schedule();
    }
  });
  const p = getInfo().place;
  if (p) {
    lastKey = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
    const w = getInfo().weather;
    // fresh enough from last time? then just wait for the next round
    if (w && Date.now() - w.at < EVERY) {
      timer = window.setInterval(refresh, EVERY);
    } else schedule();
  }
  // back online / tab visible again after a long time
  window.addEventListener('online', () => void refresh());
  document.addEventListener('visibilitychange', () => {
    const w = getInfo().weather;
    if (!document.hidden && (!w || Date.now() - w.at > EVERY)) void refresh();
  });
}
