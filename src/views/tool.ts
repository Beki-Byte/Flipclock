// Shared bits for the stopwatch and timer pages.
import type { Theme } from '../settings';

const ICONS = {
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
