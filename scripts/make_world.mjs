#!/usr/bin/env node
// Data for the world clock (stage 6).
//
// - countries: Natural Earth 1:50m borders (npm world-atlas, public domain),
//   German names (i18n-iso-countries) and capitals (countries-list),
//   coordinates rounded to 0.02° (enough for a globe, much smaller file)
// - textures: NASA Blue Marble (day) and Earth at Night (city lights) and a
//   water mask for the sun glint, taken from the npm package three-globe
//   (MIT; the images are NASA public domain)
//
// Usage: node scripts/make_world.mjs <path to an unpacked three-globe package>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const iso = require('i18n-iso-countries');
iso.registerLocale(require('i18n-iso-countries/langs/de.json'));
const { countries: info } = require('countries-list');

const root = new URL('..', import.meta.url).pathname;
const out = root + 'public/world/';
mkdirSync(out, { recursive: true });

const topo = JSON.parse(readFileSync(root + 'node_modules/world-atlas/countries-50m.json', 'utf8'));
const geo = feature(topo, topo.objects.countries);

// countries without an ISO number in Natural Earth
const EXTRA = { Kosovo: 'XK', 'N. Cyprus': 'CY', Somaliland: 'SO' };
const r = (v) => Math.round(v * 50) / 50;

const list = [];
for (const f of geo.features) {
  if (!f.geometry) continue;
  const name = f.properties.name;
  const a2 = iso.numericToAlpha2(f.id) ?? EXTRA[name] ?? '';
  const de = (a2 && iso.getName(a2, 'de')) || name;
  const capital = (a2 && info[a2]?.capital) || '';
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const rings = polys.map((poly) =>
    poly
      .map((ring) => {
        const pts = [];
        for (const [lon, lat] of ring) {
          const p = [r(lon), r(lat)];
          const last = pts[pts.length - 1];
          if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
        }
        return pts;
      })
      .filter((ring) => ring.length >= 4),
  ).filter((poly) => poly.length);
  if (!rings.length) continue;
  list.push({ id: String(f.id ?? name), a2, n: de, en: name, c: capital, p: rings });
}
list.sort((a, b) => a.n.localeCompare(b.n, 'de'));
writeFileSync(out + 'countries.json', JSON.stringify(list));
console.log(`${list.length} countries -> ${(readFileSync(out + 'countries.json').length / 1e6).toFixed(2)} MB`);

const tg = process.argv[2];
if (tg && existsSync(tg + '/example/img')) {
  copyFileSync(tg + '/example/img/earth-blue-marble.jpg', out + 'earth-day.jpg');
  copyFileSync(tg + '/example/img/earth-night.jpg', out + 'earth-night.jpg');
  copyFileSync(tg + '/example/img/earth-water.png', out + 'earth-water.png');
  console.log('textures copied');
}
