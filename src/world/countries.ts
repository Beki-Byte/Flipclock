// Country borders (Natural Earth) with German names and capitals.
import { asset } from '../lib/paths';

export interface Country {
  id: string;
  /** ISO alpha-2, e.g. DE */
  a2: string;
  /** German name */
  n: string;
  /** English name */
  en: string;
  /** capital (English spelling, the search returns the German one) */
  c: string;
  /** polygons -> rings -> [lon, lat] */
  p: [number, number][][][];
  /** computed: bounding box per polygon */
  box?: [number, number, number, number][];
}

let cache: Promise<Country[]> | null = null;

export function loadCountries(): Promise<Country[]> {
  if (!cache) {
    cache = fetch(asset('world/countries.json'))
      .then((r) => r.json() as Promise<Country[]>)
      .then((list) => {
        for (const c of list) {
          c.box = c.p.map((poly) => {
            let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
            for (const [x, y] of poly[0]) {
              x0 = Math.min(x0, x); x1 = Math.max(x1, x);
              y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
            return [x0, y0, x1, y1];
          });
        }
        return list;
      });
  }
  return cache;
}

function inRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Which country is at lon/lat? (outer ring minus holes) */
export function countryAt(list: Country[], lon: number, lat: number): Country | null {
  for (const c of list) {
    for (let k = 0; k < c.p.length; k++) {
      const [x0, y0, x1, y1] = c.box![k];
      if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
      const poly = c.p[k];
      if (inRing(lon, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lon, lat, hole))) return c;
    }
  }
  return null;
}

/** centre of the largest polygon (for places without a capital) */
export function centerOf(c: Country): { lat: number; lon: number } {
  let best = 0;
  let size = -1;
  c.box!.forEach(([x0, y0, x1, y1], i) => {
    const s = (x1 - x0) * (y1 - y0);
    if (s > size) {
      size = s;
      best = i;
    }
  });
  const [x0, y0, x1, y1] = c.box![best];
  return { lat: (y0 + y1) / 2, lon: (x0 + x1) / 2 };
}
