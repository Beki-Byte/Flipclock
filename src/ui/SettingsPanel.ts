// Settings: a gear button (fades out when idle) and a panel sliding in from the side.
import { getSettings, onSettings, updateSettings, type Settings } from '../settings';
import { setVolume } from '../audio/engine';
import { clack } from '../audio/synth';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function toggle(label: string, key: 'flapSound' | 'showSeconds'): HTMLElement {
  const row = h('label', 'set-row');
  const text = h('span', '', label);
  const input = h('input');
  input.type = 'checkbox';
  input.className = 'switch';
  input.checked = getSettings()[key];
  input.onchange = () => updateSettings({ [key]: input.checked } as Partial<Settings>);
  onSettings((s) => (input.checked = s[key]));
  row.append(text, input);
  return row;
}

function choice<T extends string>(label: string, options: [T, string][], get: () => T, set: (v: T) => void): HTMLElement {
  const wrap = h('div', 'set-block');
  wrap.append(h('div', 'set-label', label));
  const seg = h('div', 'segmented');
  const buttons = options.map(([value, text]) => {
    const b = h('button', '', text);
    b.type = 'button';
    b.onclick = () => set(value);
    seg.append(b);
    return [value, b] as const;
  });
  const sync = () => buttons.forEach(([v, b]) => b.setAttribute('aria-pressed', String(v === get())));
  sync();
  onSettings(sync);
  wrap.append(seg);
  return wrap;
}

export function createSettings(): HTMLElement {
  const root = h('div', 'settings-root');
  const gear = h('button', 'gear');
  gear.type = 'button';
  gear.setAttribute('aria-label', 'Einstellungen');
  gear.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z"/></svg>';

  const scrim = h('div', 'scrim');
  const panel = h('aside', 'panel');
  panel.setAttribute('aria-label', 'Einstellungen');
  const head = h('div', 'panel-head');
  const close = h('button', 'close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'Schließen');
  head.append(h('h2', '', 'Einstellungen'), close);

  // theme cards
  const themeBlock = h('div', 'set-block');
  themeBlock.append(h('div', 'set-label', 'Design'));
  const cards = h('div', 'theme-cards');
  const themes: [Settings['theme'], string, string][] = [
    ['airport', 'Flughafentafel', 'Klappblätter wie an der Abflugtafel'],
    ['classic', 'Klassische Flipclock', 'Große Klappziffern, schlicht'],
  ];
  const themeButtons = themes.map(([id, name, desc]) => {
    const b = h('button', `theme-card ${id}`);
    b.type = 'button';
    const mini = h('div', 'mini');
    if (id === 'airport') mini.innerHTML = '<b>1</b><b>4</b><s>:</s><b>3</b><b>2</b>';
    else mini.innerHTML = '<b>14</b><b>32</b>';
    b.append(mini, h('strong', '', name), h('small', '', desc));
    b.onclick = () => updateSettings({ theme: id });
    cards.append(b);
    return [id, b] as const;
  });
  const syncTheme = () => themeButtons.forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === getSettings().theme)));
  syncTheme();
  onSettings(syncTheme);
  themeBlock.append(cards);

  const color = choice(
    'Schriftfarbe der Flughafentafel',
    [
      ['yellow', 'Gelb'],
      ['white', 'Weiß'],
    ],
    () => getSettings().airportColor,
    (v) => updateSettings({ airportColor: v }),
  );
  const syncColor = () => (color.style.display = getSettings().theme === 'airport' ? '' : 'none');
  syncColor();
  onSettings(syncColor);

  // sound
  const soundBlock = h('div', 'set-block');
  soundBlock.append(h('div', 'set-label', 'Ton'));
  const vol = h('label', 'set-row');
  const range = h('input');
  range.type = 'range';
  range.min = '0';
  range.max = '1';
  range.step = '0.05';
  range.value = String(getSettings().volume);
  range.oninput = () => {
    updateSettings({ volume: Number(range.value) });
  };
  range.onchange = () => clack(1);
  vol.append(h('span', '', 'Lautstärke'), range);
  soundBlock.append(toggle('Klapp-Sound „klack-klack“', 'flapSound'), vol);

  const display = h('div', 'set-block');
  display.append(h('div', 'set-label', 'Anzeige'), toggle('Sekunden anzeigen', 'showSeconds'));

  const more = h('div', 'set-block');
  more.append(h('div', 'set-label', 'Mehr'));
  const preview = h('a', 'link', 'Uhr-Katze: Sprite-Vorschau →');
  preview.href = './preview/sprites.html';
  more.append(preview, h('p', 'hint', 'Stoppuhr, Timer, Weltuhr, Lern-Sounds und die Uhr-Katze folgen in den nächsten Etappen.'));

  panel.append(head, themeBlock, color, soundBlock, display, more);
  root.append(gear, scrim, panel);

  const open = (v: boolean) => {
    root.classList.toggle('open', v);
    if (v) close.focus();
  };
  gear.onclick = () => open(true);
  close.onclick = () => open(false);
  scrim.onclick = () => open(false);
  window.addEventListener('keydown', (e) => e.key === 'Escape' && open(false));

  // gear fades out after a few seconds without touching
  let idle = 0;
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => root.classList.add('idle'), 3500);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown'] as const) window.addEventListener(ev, wake, { passive: true });
  wake();

  setVolume(getSettings().volume);
  onSettings((s, changed) => changed.includes('volume') && setVolume(s.volume));
  return root;
}
