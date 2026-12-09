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
 */
export function setAirportRow(cells: FlapCell[], text: string, start = false): void {
  let k = 0;
  cells.forEach((cell, i) => {
    const target = text[i] ?? ' ';
    if (target === cell.value && !start) return;
    const wild = start ? 8 + i * 2 + Math.floor(Math.random() * 4) : 4 + k * 2 + Math.floor(Math.random() * 3);
    cell.set(target, randomChars(wild));
    k++;
  });
}

/** Classic flip clock: one flip from the old to the new value. */
export function setClassic(cell: FlapCell, value: string): void {
  if (cell.value !== value) cell.set(value);
}
