// "Timer fertig" – a calm note on every page when the timer ends.
// Stage 8 adds the cat crashing against the glass here.
import { startAlarmSound, stopAlarmSound } from '../audio/synth';
import { formatTimer, onTimer, stopAlarm, timer } from '../services/timer';

export function createAlarmOverlay(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'alarm';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-label', 'Timer fertig');
  const box = document.createElement('div');
  box.className = 'alarm-box';
  const title = document.createElement('div');
  title.className = 'alarm-title';
  title.textContent = 'Timer fertig';
  const sub = document.createElement('div');
  sub.className = 'alarm-sub';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tool-btn primary';
  btn.textContent = 'OK';
  btn.onclick = () => stopAlarm();
  box.append(title, sub, btn);
  el.append(box);

  let ringing = false;
  const sync = () => {
    const t = timer();
    if (t.ringing && !ringing) {
      ringing = true;
      sub.textContent = `${formatTimer(t.duration)} sind vorbei – gut gemacht!`;
      el.classList.add('show');
      startAlarmSound();
      setTimeout(() => btn.focus(), 50);
    } else if (!t.ringing && ringing) {
      ringing = false;
      el.classList.remove('show');
      stopAlarmSound();
    }
  };
  sync();
  onTimer(sync);
  window.addEventListener('keydown', (e) => {
    if (ringing && (e.key === 'Escape' || e.key === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      stopAlarm();
    }
  });
  return el;
}
