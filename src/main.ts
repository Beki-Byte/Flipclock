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
import { initScreen, toggleFullscreen } from './services/screen';

initAudio();

const app = document.getElementById('app')!;
const applyTheme = () => (document.body.dataset.theme = getSettings().theme);
applyTheme();
onSettings(applyTheme);

app.append(new ClockView().el, createSettings());

initWeather();
initPlace();
initScreen();

// double tap / double click on the clock: fullscreen on / off
app.querySelector('.clock-view')!.addEventListener('dblclick', () => toggleFullscreen());

// offline support: the service worker updates itself in the background
registerSW({ immediate: true });
