// A big flap read-out for numbers (stopwatch, timer) in both themes.
//   airport: one flap per character, separators are flaps too
//   classic: one big card per 2-digit group, an optional mini flap in the
//            corner of the last card (tenths of the stopwatch)
import { FlapCell } from './FlapCell';
import { setAirportRow } from './board';
import type { Theme } from '../settings';

export class Readout {
  readonly el: HTMLElement;
  private cells: FlapCell[] = [];
  private cards: FlapCell[] = [];
  private mini: FlapCell | null = null;
  private shape = '';
  private box = { w: 0, h: 0 };

  constructor(
    private theme: Theme,
    private land: () => void,
    private fast = false,
  ) {
    this.el = document.createElement('div');
    this.el.className = `readout ${theme}`;
  }

  /**
   * airport: text like "12:34.5"
   * classic: groups like ["12", "34"] + mini "5"
   */
  set(text: string, groups: string[], mini?: string): void {
    const shape = this.theme === 'airport' ? `a${text.length}` : `c${groups.length}${mini !== undefined ? 'm' : ''}`;
    const first = shape !== this.shape;
    if (first) this.build(shape, text, groups, mini);
    if (this.theme === 'airport') setAirportRow(this.cells, text, first, 0);
    else {
      groups.forEach((g, i) => this.cards[i].target !== g && this.cards[i].set(g));
      if (this.mini && mini !== undefined && this.mini.target !== mini) this.mini.set(mini);
    }
  }

  private build(shape: string, text: string, groups: string[], mini?: string): void {
    this.shape = shape;
    this.el.textContent = '';
    this.cells = [];
    this.cards = [];
    this.mini = null;
    if (this.theme === 'airport') {
      for (let i = 0; i < text.length; i++) {
        const c = new FlapCell(' ', { duration: this.fast ? 60 : 70, onLand: this.land });
        this.cells.push(c);
        this.el.append(c.el);
      }
    } else {
      groups.forEach((_, i) => {
        const c = new FlapCell('', { duration: this.fast ? 420 : 640, onLand: this.land });
        this.cards.push(c);
        this.el.append(c.el);
        if (mini !== undefined && i === groups.length - 1) {
          const box = document.createElement('div');
          box.className = 'cl-secs';
          this.mini = new FlapCell('', { duration: 90, onLand: () => undefined, className: 'mini' });
          box.append(this.mini.el);
          c.el.append(box);
        }
      });
    }
    if (this.box.w) this.layout(this.box.w, this.box.h);
  }

  /** fit into a box of w x h px */
  layout(w: number, h: number): void {
    this.box = { w, h };
    if (this.theme === 'airport') {
      const n = Math.max(1, this.cells.length);
      const cw = Math.min(w / (n + (n - 1) * 0.08), h * 0.66);
      this.el.style.setProperty('--cw', `${cw.toFixed(2)}px`);
      this.el.style.setProperty('--ch', `${(cw / 0.66).toFixed(2)}px`);
    } else {
      const g = Math.max(1, this.cards.length);
      const c = Math.min(w / (g + (g - 1) * 0.05), h);
      this.el.style.setProperty('--cw', `${Math.floor(c)}px`);
      this.el.style.setProperty('--ch', `${Math.floor(c)}px`);
    }
  }
}
