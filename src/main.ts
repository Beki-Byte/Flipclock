import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/inter/800.css';
import './styles/app.css';
import { initAudio } from './audio/engine';
import { ClockView } from './views/ClockView';
import { createSettings } from './ui/SettingsPanel';
import { getSettings, onSettings } from './settings';
import { registerSW } from 'virtual:pwa-register';

initAudio();

const app = document.getElementById('app')!;
const applyTheme = () => (document.body.dataset.theme = getSettings().theme);
applyTheme();
onSettings(applyTheme);

app.append(new ClockView().el, createSettings());

// offline support: the service worker updates itself in the background
registerSW({ immediate: true });
