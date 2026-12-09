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
import { initScreen, toggleFullscreen } from './services/screen';

initAudio();

const app = document.getElementById('app')!;
const applyTheme = () => (document.body.dataset.theme = getSettings().theme);
applyTheme();
onSettings(applyTheme);

app.append(new ClockView().el, createSettings());

initWeather();
initPlace();
initCities();
initScreen();

// double tap / double click on the clock: fullscreen on / off
app.querySelector('.clock-view')!.addEventListener('dblclick', () => toggleFullscreen());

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
