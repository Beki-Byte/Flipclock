// Text helpers for the split-flap board: only capitals, digits and a few signs.

/** Upper case, keep ÄÖÜ, ß -> SS, strip other accents (é -> E). */
export function boardText(s: string): string {
  const keep: Record<string, string> = { Ä: '\u0001', Ö: '\u0002', Ü: '\u0003' };
  const back: Record<string, string> = { '\u0001': 'Ä', '\u0002': 'Ö', '\u0003': 'Ü' };
  return s
    .toUpperCase()
    .replace(/ß/g, 'SS')
    .replace(/[ÄÖÜ]/g, (c) => keep[c]) // protect the umlauts from the accent stripping
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0001-\u0003]/g, (c) => back[c])
    .replace(/[^A-Z0-9ÄÖÜ .+\-:/°%]/g, ' ');
}

/** Fit to exactly n cells: cut, then pad (left-aligned or right-aligned). */
export function fit(s: string, n: number, align: 'left' | 'right' = 'left'): string {
  const t = s.length > n ? s.slice(0, n) : s;
  return align === 'left' ? t.padEnd(n, ' ') : t.padStart(n, ' ');
}

export const WEEKDAYS_SHORT = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
export const WEEKDAYS_BOARD = ['SO', 'MO', 'DI', 'MI', 'DO', 'FR', 'SA'];
export const MONTHS_BOARD = ['JAN', 'FEB', 'MÄR', 'APR', 'MAI', 'JUN', 'JUL', 'AUG', 'SEP', 'OKT', 'NOV', 'DEZ'];
