import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/share-tech-mono/400.css';
import './styles/app.css';
import { initAudio } from './audio/engine';
import { ClockView } from './views/ClockView';
import { createSettings } from './ui/SettingsPanel';
import { getSettings, onSettings } from './settings';
import { registerSW } from 'virtual:pwa-register';
import { initPlace } from './services/geo';
import { initWeather } from './services/weather';
import { initCities } from './services/cities';
import { initTimer } from './services/timer';
import { initStatus } from './services/status';
import { StopwatchView } from './views/StopwatchView';
import { TimerView } from './views/TimerView';
import { SoundsView } from './views/SoundsView';
import { initAmbience, makeLoop, playingCount } from './audio/ambience';
import { createNav, currentRoute, type RouteId } from './ui/Nav';
import { createAlarmOverlay } from './ui/AlarmOverlay';
import { playCrash } from './cat/CrashOverlay';
import type { ClockCat } from './cat/ClockCat';
import { initScreen, toggleFullscreen } from './services/screen';

initAudio();

const app = document.getElementById('app')!;
const applyTheme = () => (document.body.dataset.theme = getSettings().theme);
applyTheme();
onSettings(applyTheme);

// pages: Uhr (#/), Stoppuhr (#/stoppuhr), Timer (#/timer)
type View = { el: HTMLElement; destroy(): void };
const pages: Record<RouteId, () => View> = {
  '': () => new ClockView(),
  stoppuhr: () => new StopwatchView(),
  timer: () => new TimerView(),
  sounds: () => new SoundsView(),
  // the 3D globe (three.js) is big: only loaded when the world clock is opened
  welt: () => lazyView(() => import('./views/WorldView').then((m) => new m.WorldView())),
};

function lazyView(load: () => Promise<View>): View {
  const el = document.createElement('section');
  el.className = 'view loading-view';
  el.textContent = 'Globus lädt …';
  let real: View | null = null;
  let gone = false;
  load()
    .then((v) => {
      if (gone) return v.destroy();
      real = v;
      el.replaceWith(v.el);
    })
    .catch(() => (el.textContent = 'Die Weltuhr konnte nicht geladen werden (offline?).'));
  return {
    get el() {
      return real?.el ?? el;
    },
    destroy() {
      gone = true;
      real?.destroy();
    },
  };
}
let view: View | null = null;
const show = () => {
  view?.destroy();
  view?.el.remove();
  view = pages[currentRoute()]();
  app.prepend(view.el);
  // double tap / double click: fullscreen on / off (not on buttons)
  view.el.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('button, input, a')) return;
    // a double tap on the cat, the yarn or the bowl is not meant for fullscreen
    if (Date.now() - Number(view?.el.dataset.catTap ?? 0) < 800) return;
    toggleFullscreen();
  });
};
app.append(createNav(), createSettings(), createAlarmOverlay());
show();
window.addEventListener('hashchange', show);

initWeather();
initPlace();
initCities();
// timer end: the cat crashes into the screen (if it is switched on)
// (from the clock, the stopwatch or the timer page: wherever the cat is)
window.addEventListener('timer-end', () => void playCrash(() => (view as { clockCat?: ClockCat | null } | null)?.clockCat ?? null));
initTimer();
initStatus();
void initAmbience();
Object.assign(window, { __playingSounds: playingCount, __makeLoop: makeLoop }); // test hooks
initScreen();

// offline support: the service worker updates itself in the background.
// When a new version takes over, reload once so the page shows it.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) {
      reloaded = true;
      window.location.reload();
    }
  });
}
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    // look for a new version every 30 minutes and whenever the app comes back to the front
    setInterval(() => void reg.update(), 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void reg.update();
    });
  },
});
