// Where is the sun right now? The subsolar point (the place on earth where
// the sun stands straight overhead), from the real current time.
// Low-precision solar coordinates (Astronomical Almanac), accurate to ~0.1°.

const RAD = Math.PI / 180;

export function subsolarPoint(d: Date): { lat: number; lon: number } {
  const n = d.getTime() / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000
  const L = (280.46 + 0.9856474 * n) % 360; // mean longitude
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD; // mean anomaly
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * RAD; // tilt of the earth axis
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda)); // declination = latitude of the sun
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)); // right ascension
  const gmst = (280.46061837 + 360.98564736629 * n) % 360; // earth rotation (sidereal time)
  let lon = ra / RAD - gmst;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lat: decl / RAD, lon };
}

/**
 * lat/lon -> point on the unit sphere, matching the UV mapping of
 * THREE.SphereGeometry (equirectangular texture, u = 0 at -180°).
 */
export function latLonToXYZ(lat: number, lon: number): [number, number, number] {
  const phi = (lon + 180) * RAD;
  const theta = (90 - lat) * RAD;
  return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
}

/** point on the sphere (any length) -> lat/lon */
export function xyzToLatLon(x: number, y: number, z: number): { lat: number; lon: number } {
  const r = Math.hypot(x, y, z) || 1;
  const theta = Math.acos(Math.max(-1, Math.min(1, y / r)));
  const phi = Math.atan2(z, -x);
  let lon = phi / RAD - 180;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lat: 90 - theta / RAD, lon };
}
