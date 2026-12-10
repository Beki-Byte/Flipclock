// What the STATUS field of the departure board says: timer done > timer > stopwatch > on time.
import { setInfo } from './info';
import { onStopwatch, stopwatch } from './stopwatch';
import { onTimer, timer } from './timer';

function update(): void {
  const t = timer();
  if (t.ringing) setInfo({ status: { text: 'FERTIG', tone: 'ok' } });
  else if (t.running) setInfo({ status: { text: 'TIMER', tone: 'info' } });
  else if (stopwatch().running) setInfo({ status: { text: 'STOPPUHR', tone: 'warn' } });
  else setInfo({ status: { text: 'PÜNKTLICH', tone: 'ok' } });
}

export function initStatus(): void {
  update();
  onTimer(update);
  onStopwatch(update);
}
