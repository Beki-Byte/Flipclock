// Where am I? Browser location first; if that is refused, the user types a city.
import { getInfo, setInfo, type Place } from './info';

/** City search (Open-Meteo geocoding, no key). */
export async function searchCity(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=de&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Suche nicht erreichbar');
  const data = (await res.json()) as {
    results?: { id?: number; name: string; latitude: number; longitude: number; country?: string; admin1?: string; timezone?: string }[];
  };
  return (data.results ?? []).map((r) => ({
    name: r.name,
    lat: r.latitude,
    lon: r.longitude,
    country: [r.admin1 !== r.name ? r.admin1 : '', r.country].filter(Boolean).join(', '),
    source: 'manual' as const,
    timezone: r.timezone,
    id: r.id,
  }));
}

/** Name of the place at a coordinate (BigDataCloud client API, no key). */
async function placeName(lat: number, lon: number): Promise<string> {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=de`;
    const res = await fetch(url);
    if (res.ok) {
      const d = (await res.json()) as { city?: string; locality?: string; principalSubdivision?: string };
      return d.city || d.locality || d.principalSubdivision || 'MEIN ORT';
    }
  } catch {
    // offline: keep a neutral name
  }
  return 'MEIN ORT';
}

/** Ask the browser for the location. Resolves to false if refused / unavailable. */
export function locate(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      setInfo({ locationState: 'error' });
      return resolve(false);
    }
    setInfo({ locationState: 'locating' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        const name = await placeName(lat, lon);
        setInfo({ place: { name, lat, lon, source: 'gps' }, locationState: 'ok' });
        resolve(true);
      },
      (err) => {
        setInfo({ locationState: err.code === err.PERMISSION_DENIED ? 'denied' : 'error' });
        resolve(false);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 30 * 60 * 1000 },
    );
  });
}

export function setManualPlace(p: Place): void {
  setInfo({ place: { ...p, source: 'manual' }, locationState: 'ok' });
}

/** On start: use the saved place; only ask the browser if there is none yet. */
export function initPlace(): void {
  const p = getInfo().place;
  if (p) {
    setInfo({ locationState: 'ok' });
    // a GPS place is refreshed quietly (the user may have moved)
    if (p.source === 'gps') void locate();
  } else {
    void locate();
  }
}
