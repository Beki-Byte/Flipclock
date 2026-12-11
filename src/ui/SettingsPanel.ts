// Settings: a gear button (fades out when idle) and a panel sliding in from the side.
import { getSettings, onSettings, updateSettings, type Settings } from '../settings';
import { setVolume } from '../audio/engine';
import { clack } from '../audio/synth';
import { getInfo, onInfo, type Place } from '../services/info';
import { locate, searchCity, setManualPlace } from '../services/geo';
import { addCity, getCities, moveCity, onCities, removeCity } from '../services/cities';
import { fullscreenSupported, toggleFullscreen, wakeLockSupported } from '../services/screen';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

type BoolKey = 'flapSound' | 'showSeconds' | 'classicInfo' | 'keepAwake' | 'catEnabled' | 'catQuiet';

function toggle(label: string, key: BoolKey): HTMLElement {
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

/** search field + result list; onPick gets the chosen place */
function citySearch(placeholder: string, onPick: (p: Place) => void): HTMLElement {
  const wrap = h('div', 'city-search');
  const search = h('input', 'search');
  search.type = 'search';
  search.placeholder = placeholder;
  search.autocomplete = 'off';
  const results = h('ul', 'results');
  let seq = 0;
  let debounce = 0;
  search.oninput = () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(async () => {
      const my = ++seq;
      results.innerHTML = '';
      if (search.value.trim().length < 2) return;
      try {
        const found = await searchCity(search.value);
        if (my !== seq) return;
        if (!found.length) results.append(h('li', 'empty', 'Nichts gefunden'));
        found.forEach((p: Place) => {
          const li = h('li');
          const b = h('button', '', '');
          b.type = 'button';
          b.append(h('strong', '', p.name), h('small', '', p.country ?? ''));
          b.onclick = () => {
            onPick(p);
            search.value = '';
            results.innerHTML = '';
          };
          li.append(b);
          results.append(li);
        });
      } catch {
        if (my === seq) results.append(h('li', 'empty', 'Suche gerade nicht erreichbar (offline?)'));
      }
    }, 300);
  };
  wrap.append(search, results);
  return wrap;
}

/** favourite cities: extra rows on the departure board */
function citiesSection(): HTMLElement {
  const block = h('div', 'set-block');
  block.id = 'set-cities';
  block.append(h('div', 'set-label', 'Städte auf der Tafel'));
  block.append(h('p', 'hint', 'Erscheinen als weitere Zeilen auf der Flughafentafel – mit Ortszeit, Wetter und Status.'));
  const list = h('ul', 'city-list');
  const render = () => {
    list.innerHTML = '';
    const cs = getCities();
    if (!cs.length) list.append(h('li', 'empty', 'Noch keine Städte – such unten eine aus.'));
    cs.forEach((c, i) => {
      const li = h('li');
      const name = h('div', 'city-name');
      name.append(h('strong', '', c.name), h('small', '', c.country));
      const up = h('button', 'icon', '↑');
      up.type = 'button';
      up.title = 'Nach oben';
      up.disabled = i === 0;
      up.onclick = () => moveCity(c.id, -1);
      const down = h('button', 'icon', '↓');
      down.type = 'button';
      down.title = 'Nach unten';
      down.disabled = i === cs.length - 1;
      down.onclick = () => moveCity(c.id, 1);
      const del = h('button', 'icon del', '✕');
      del.type = 'button';
      del.title = 'Entfernen';
      del.onclick = () => removeCity(c.id);
      li.append(name, up, down, del);
      list.append(li);
    });
  };
  render();
  onCities(render);
  const finder = citySearch('Stadt hinzufügen, z. B. Istanbul', (p) => {
    addCity({
      id: String(p.id ?? `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`),
      name: p.name,
      country: p.country ?? '',
      lat: p.lat,
      lon: p.lon,
      timezone: p.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });
  const status = choice(
    'Status der Städte',
    [
      ['diff', 'Zeitunterschied (+2 STD)'],
      ['daynight', 'Tag / Nacht'],
    ],
    () => getSettings().cityStatus,
    (v) => updateSettings({ cityStatus: v }),
  );
  block.append(list, finder, status);
  return block;
}

/** the clock cat */
function catSection(): HTMLElement {
  const block = h('div', 'set-block');
  block.id = 'set-cat';
  block.append(h('div', 'set-label', 'Uhr-Katze'));
  block.append(toggle('Katze anzeigen', 'catEnabled'));
  const nameRow = h('label', 'set-row');
  const name = h('input', 'search');
  name.type = 'text';
  name.maxLength = 20;
  name.value = getSettings().catName;
  name.placeholder = 'Name, z. B. Luna';
  name.style.maxWidth = '200px';
  name.addEventListener('change', () => updateSettings({ catName: name.value.trim() || 'Mieze' }));
  nameRow.append(h('span', '', 'Name'), name);
  block.append(nameRow);
  block.append(toggle('Ruhig-Modus zum Lernen', 'catQuiet'));
  block.append(h('p', 'hint', 'Im Ruhig-Modus bewegt sie sich kaum, schläft meistens und spielt nicht.'));
  const kind = choice(
    'Katze',
    [
      ['tabby', 'Getigert'],
      ['scottish-fold', 'Scottish Fold (bald)'],
    ],
    () => getSettings().catKind,
    (v) => v === 'tabby' && updateSettings({ catKind: v }),
  );
  kind.querySelectorAll('button')[1]?.setAttribute('disabled', '');
  block.append(kind);
  block.append(
    h('p', 'hint', 'Antippen oder streicheln: sie schnurrt · Napf antippen: Futter · Wollknäuel ziehen und werfen: sie jagt hinterher.'),
  );
  return block;
}

function placeSection(): HTMLElement {
  const block = h('div', 'set-block');
  block.id = 'set-place';
  block.append(h('div', 'set-label', 'Ort & Wetter'));
  const now = h('div', 'place-now');
  const sync = () => {
    const i = getInfo();
    const name = i.place ? i.place.name + (i.place.country ? ` (${i.place.country})` : '') : 'Noch kein Ort gewählt';
    const how = i.place?.source === 'gps' ? 'per Standort' : i.place ? 'von Hand gewählt' : '';
    const state =
      i.locationState === 'locating'
        ? 'Standort wird gesucht …'
        : i.locationState === 'denied'
          ? 'Standort wurde nicht erlaubt – such deine Stadt einfach unten.'
          : i.locationState === 'error'
            ? 'Standort nicht verfügbar – such deine Stadt unten.'
            : '';
    const w = i.weather ? `${i.weather.text.charAt(0)}${i.weather.text.slice(1).toLowerCase()}, ${Math.round(i.weather.temp)} °C` : '';
    now.innerHTML = '';
    now.append(h('strong', '', name));
    if (how || w) now.append(h('small', '', [how, w].filter(Boolean).join(' · ')));
    if (state) now.append(h('small', 'warn', state));
  };
  sync();
  onInfo(sync);

  const gps = h('button', 'btn', '📍 Meinen Standort verwenden');
  gps.type = 'button';
  gps.onclick = () => void locate();

  const finder = citySearch('Stadt suchen, z. B. Kornwestheim', (p) => setManualPlace(p));
  block.append(now, gps, finder);
  return block;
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
  const classicOnly = h('div', '');
  classicOnly.append(
    toggle('Ort & Wetter unter der Uhr', 'classicInfo'),
    choice(
      'Datum',
      [
        ['md', '12 / 09 (Monat / Tag)'],
        ['dm', '09 / 12 (Tag / Monat)'],
      ],
      () => getSettings().dateOrder,
      (v) => updateSettings({ dateOrder: v }),
    ),
  );
  const syncClassic = () => (classicOnly.style.display = getSettings().theme === 'classic' ? '' : 'none');
  syncClassic();
  onSettings(syncClassic);
  display.append(classicOnly);

  const study = h('div', 'set-block');
  study.append(h('div', 'set-label', 'Zum Lernen'));
  if (wakeLockSupported()) study.append(toggle('Bildschirm anlassen', 'keepAwake'));
  else study.append(h('p', 'hint', '„Bildschirm anlassen“ kann dieser Browser leider nicht.'));
  if (fullscreenSupported()) {
    const fs = h('button', 'btn', '⛶ Vollbild an / aus');
    fs.type = 'button';
    fs.onclick = () => toggleFullscreen();
    study.append(fs, h('p', 'hint', 'Tipp: Doppelt auf die Uhr tippen schaltet auch das Vollbild um.'));
  }

  const more = h('div', 'set-block');
  more.append(h('div', 'set-label', 'Mehr'));
  const preview = h('a', 'link', 'Uhr-Katze: Sprite-Vorschau →');
  preview.href = './preview/sprites.html';
  const credits = h('details', 'credits');
  credits.append(h('summary', '', 'Sounds: Quellen'));
  const list = h('ul', '');
  credits.append(list);
  void fetch('./sounds/sounds.json')
    .then((r) => r.json())
    .then((d: { name: string; credit: string }[]) =>
      d.forEach((x) => list.append(h('li', '', `${x.name} – ${x.credit} (Pixabay)`))),
    )
    .catch(() => list.append(h('li', '', 'offline – Liste gerade nicht verfügbar')));
  more.append(credits);
  more.append(preview, h('p', 'hint', 'Der Katzen-Crash beim Timer-Ende folgt in der nächsten Etappe. Wetter: Open-Meteo.'));

  panel.append(head, themeBlock, color, catSection(), placeSection(), citiesSection(), display, study, soundBlock, more);
  root.append(gear, scrim, panel);

  const open = (v: boolean) => {
    root.classList.toggle('open', v);
    if (v) close.focus();
  };
  gear.onclick = () => open(true);
  close.onclick = () => open(false);
  scrim.onclick = () => open(false);
  window.addEventListener('keydown', (e) => e.key === 'Escape' && open(false));
  // e.g. a tap on the place in the clock: open the panel at that section
  window.addEventListener('open-settings', (e) => {
    open(true);
    const id = (e as CustomEvent<string>).detail;
    if (id) panel.querySelector(`#set-${id}`)?.scrollIntoView({ block: 'start' });
  });

  // gear fades out after a few seconds without touching
  let idle = 0;
  // the idle class sits on <body>: the gear and the bottom navigation both fade out
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => document.body.classList.add('idle'), 3500);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown'] as const) window.addEventListener(ev, wake, { passive: true });
  wake();

  setVolume(getSettings().volume);
  onSettings((s, changed) => changed.includes('volume') && setVolume(s.volume));
  return root;
}
