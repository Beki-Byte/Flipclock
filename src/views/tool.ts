import { ClockCat } from '../cat/ClockCat';
import { getSettings as getCatSettings } from '../settings';
// Shared bits for the stopwatch and timer pages.
import type { Theme } from '../settings';

const ICONS = {
  globe:
    '<path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.7 15.7 0 0 0-1.3-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h3a15.7 15.7 0 0 0 1.3 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.3-3.6A15.7 15.7 0 0 0 8.1 8zM12 20a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6a15.7 15.7 0 0 0 1.3-3.6h3a8 8 0 0 1-4.3 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4z"/>',
  sounds:
    '<path fill="currentColor" d="M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h2v-8H5v-1a7 7 0 0 1 14 0v1h-2v8h2a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z"/>',
  stopwatch:
    '<path fill="currentColor" d="M15 1H9v2h6zm-4 13h2V8h-2zm8-6.6 1.4-1.4-1.4-1.4-1.5 1.4A9 9 0 1 0 21 13a9 9 0 0 0-2-5.6zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/>',
  timer:
    '<path fill="currentColor" d="M6 2v6l4 4-4 4v6h12v-6l-4-4 4-4V2zm10 14.5V20H8v-3.5l4-4zm-4-5-4-4V4h8v3.5z"/>',
};

/** airport: icon + German title + English subtitle; classic: small title on top */
export function toolHeader(theme: Theme, de: string, en: string, icon: keyof typeof ICONS): HTMLElement {
  const head = document.createElement('header');
  if (theme === 'airport') {
    head.className = 'ab-head';
    head.innerHTML = `<svg class="ab-plane tool-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><div class="ab-title"><b>${de}</b><small>${en}</small></div>`;
  } else {
    head.className = 'cl-date tool-title';
    head.textContent = de.charAt(0) + de.slice(1).toLowerCase();
  }
  return head;
}

export function toolButton(label: string, onClick: () => void, kind: 'primary' | '' = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `tool-btn ${kind}`;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

/**
 * The clock cat on a tool page (stopwatch, timer): lives on the read-out.
 * Call again after every rebuild of the page; returns the new cat (or null).
 */
export function mountCat(view: HTMLElement, face: HTMLElement, old: ClockCat | null): ClockCat | null {
  old?.destroy();
  if (!getCatSettings().catEnabled) return null;
  const cat = new ClockCat(view, face);
  return cat;
}
