// Helpers to drive rows of flap cells the way each theme wants it.
import { FlapCell } from './FlapCell';

/** Characters on the airport board (order = the drum inside a real flap). */
export const AIRPORT_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.-:/°%';

function randomChars(n: number): string[] {
  return Array.from({ length: n }, () => AIRPORT_CHARS[1 + Math.floor(Math.random() * (AIRPORT_CHARS.length - 1))]);
}

/**
 * Airport board: every cell that changes flips wildly through random
 * characters and the cells stop one after another from left to right.
 * `start` = first appearance: much longer wild phase.
 * `quick` = only a short flip (for the running clock).
 * `order` = position of the first cell in the whole row, so several fields
 * of one row stop in one sweep from left to right.
 */
export function setAirportRow(cells: FlapCell[], text: string, start = false, order = 0, quick = false): void {
  let k = 0;
  cells.forEach((cell, i) => {
    const target = text[i] ?? ' ';
    if (target === cell.target && !start) return;
    const pos = order + (start ? i : k);
    // a short wild phase per cell, a little longer further right -> they stop left to right
    // quick: the running clock – only 1-2 characters in between, stays readable
    if (quick && !start) {
      cell.set(target, randomChars(1 + Math.floor(Math.random() * 2)));
      k++;
      return;
    }
    const wild = start ? 5 + Math.round(pos * 0.45) + Math.floor(Math.random() * 3) : 3 + Math.round(pos * 0.6) + Math.floor(Math.random() * 3);
    cell.set(target, randomChars(wild));
    k++;
  });
}
