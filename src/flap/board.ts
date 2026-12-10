// Helpers to drive rows of flap cells the way each theme wants it.
import { FlapCell } from './FlapCell';

/** Characters on the airport board (order = the drum inside a real flap). */
export const AIRPORT_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.+-:/°%';

function randomChars(n: number): string[] {
  return Array.from({ length: n }, () => AIRPORT_CHARS[1 + Math.floor(Math.random() * (AIRPORT_CHARS.length - 1))]);
}

/**
 * Airport board.
 * `start` (first appearance, or a new row): every cell flips wildly through
 * random characters and they stop one after another from left to right.
 * Later changes (45 -> 46, new weather …): only the cells that change flip,
 * straight to the new character – no random characters in between.
 * `order` = position of the first cell in the whole row, so several fields
 * of one row stop in one sweep from left to right.
 */
export function setAirportRow(cells: FlapCell[], text: string, start = false, order = 0): void {
  cells.forEach((cell, i) => {
    const target = text[i] ?? ' ';
    if (!start) {
      if (target !== cell.target) cell.set(target);
      return;
    }
    const pos = order + i;
    const wild = 4 + Math.round(pos * 0.3) + Math.floor(Math.random() * 3);
    cell.set(target, randomChars(wild));
  });
}
