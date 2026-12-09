// Shared live info for the start page: place, weather, status.
// Views subscribe; the services below fill it.

export interface Place {
  name: string;
  lat: number;
  lon: number;
  country?: string;
  /** 'gps' = from the browser location, 'manual' = typed in */
  source: 'gps' | 'manual';
  /** IANA time zone (from the city search) */
  timezone?: string;
  /** geocoding id (from the city search) */
  id?: number;
}

export interface Weather {
  /** WMO weather code from Open-Meteo */
  code: number;
  temp: number;
  isDay: boolean;
  /** short German text for the board, e.g. BEWÖLKT */
  text: string;
  /** ms timestamp of the measurement fetch */
  at: number;
}

export type LocationState = 'idle' | 'locating' | 'denied' | 'error' | 'ok';

export interface Info {
  place: Place | null;
  weather: Weather | null;
  locationState: LocationState;
  /** board status, e.g. PÜNKTLICH */
  status: { text: string; tone: 'ok' | 'warn' | 'alert' | 'info' };
}

const PLACE_KEY = 'flipclock.place.v1';
const WEATHER_KEY = 'flipclock.weather.v1';

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

let info: Info = {
  place: read<Place>(PLACE_KEY),
  weather: read<Weather>(WEATHER_KEY),
  locationState: 'idle',
  status: { text: 'PÜNKTLICH', tone: 'ok' },
};

const listeners = new Set<(i: Info) => void>();

export function getInfo(): Readonly<Info> {
  return info;
}

export function setInfo(patch: Partial<Info>): void {
  info = { ...info, ...patch };
  try {
    if ('place' in patch) localStorage.setItem(PLACE_KEY, JSON.stringify(info.place));
    if ('weather' in patch) localStorage.setItem(WEATHER_KEY, JSON.stringify(info.weather));
  } catch {
    // storage disabled
  }
  listeners.forEach((fn) => fn(info));
}

export function onInfo(fn: (i: Info) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
