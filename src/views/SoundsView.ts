// Study sounds: tap a tile to switch a sound on/off, every sound has its own volume.
import {
  addCustomFiles,
  allOff,
  listSounds,
  masterVolume,
  onAmbience,
  removeCustom,
  renameCustom,
  setMasterVolume,
  setSoundVolume,
  soundState,
  toggleSound,
} from '../audio/ambience';
import { getSettings, onSettings, type Settings } from '../settings';
import { toolButton, toolHeader } from './tool';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function slider(value: number, label: string, onInput: (v: number) => void): HTMLInputElement {
  const r = el('input', 'vol');
  r.type = 'range';
  r.min = '0';
  r.max = '1';
  r.step = '0.01';
  r.value = String(value);
  r.setAttribute('aria-label', label);
  r.addEventListener('input', () => onInput(Number(r.value)));
  return r;
}

export class SoundsView {
  readonly el: HTMLElement;
  private grid!: HTMLElement;
  private master!: HTMLInputElement;
  private unsubs: (() => void)[] = [];

  constructor() {
    this.el = el('section', 'view sounds-view');
    this.build(getSettings());
    this.unsubs.push(
      onSettings((s, changed) => changed.includes('theme') && this.build(s)),
      onAmbience(() => this.render()),
    );
  }

  destroy(): void {
    this.unsubs.forEach((u) => u());
  }

  private build(s: Settings): void {
    this.el.textContent = '';
    const board = el('div', `board tool sounds ${s.theme}` + (s.theme === 'airport' && s.airportColor === 'white' ? ' white' : ''));
    board.append(toolHeader(s.theme, 'SOUNDS', 'AMBIENCE', 'sounds'));
    board.append(el('p', 'sounds-hint', 'Antippen zum Ein- und Ausschalten – mehrere Sounds lassen sich mischen.'));
    this.grid = el('div', 'sound-grid');
    board.append(this.grid);

    const bar = el('div', 'sounds-bar');
    const ml = el('label', 'master');
    this.master = slider(masterVolume(), 'Gesamtlautstärke', (v) => setMasterVolume(v));
    ml.append(el('span', '', 'Gesamt'), this.master);
    const off = toolButton('ALLES AUS', () => allOff());
    const file = el('input');
    file.type = 'file';
    file.accept = 'audio/*';
    file.multiple = true;
    file.hidden = true;
    file.addEventListener('change', async () => {
      if (file.files?.length) await addCustomFiles(file.files);
      file.value = '';
    });
    const add = toolButton('+ EIGENER SOUND', () => file.click());
    bar.append(ml, off, add, file);
    board.append(bar);
    this.el.append(board);
    this.render();
  }

  private render(): void {
    const focus = document.activeElement as HTMLElement | null;
    const focusId = focus?.closest<HTMLElement>('.sound-tile')?.dataset.id;
    const focusVol = focus?.classList.contains('vol');
    this.grid.textContent = '';
    for (const s of listSounds()) {
      const st = soundState(s.id);
      const tile = el('div', 'sound-tile' + (st.on ? ' on' : '') + (st.status ? ` ${st.status}` : '') + (s.kind === 'custom' ? ' custom' : ''));
      tile.dataset.id = s.id;
      const btn = el('button', 'sound-toggle');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(st.on));
      btn.append(el('span', 'emoji', s.emoji), el('span', 'name', s.name));
      const info = st.status === 'loading' ? 'lädt …' : st.status === 'error' ? 'nicht abspielbar' : st.on ? 'an' : 'aus';
      btn.append(el('span', 'state', info));
      btn.addEventListener('click', () => toggleSound(s.id));
      const vol = slider(st.vol, `Lautstärke ${s.name}`, (v) => setSoundVolume(s.id, v));
      tile.append(btn, vol);
      if (s.kind === 'custom') {
        const tools = el('div', 'tile-tools');
        const ren = el('button', 'icon', '✎');
        ren.type = 'button';
        ren.title = 'Umbenennen';
        ren.addEventListener('click', () => {
          const name = prompt('Neuer Name für den Sound:', s.name);
          if (name && name.trim()) void renameCustom(s.id, name.trim());
        });
        const del = el('button', 'icon del', '✕');
        del.type = 'button';
        del.title = 'Löschen';
        del.addEventListener('click', () => {
          if (confirm(`„${s.name}“ löschen?`)) void removeCustom(s.id);
        });
        tools.append(ren, del);
        tile.append(tools);
      }
      this.grid.append(tile);
      if (s.id === focusId) (focusVol ? vol : btn).focus();
    }
    this.master.value = String(masterVolume());
  }
}
