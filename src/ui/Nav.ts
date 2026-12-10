// Bottom navigation: Uhr · Stoppuhr · Timer. Fades out with the gear when idle.
export const ROUTES = [
  { id: '', label: 'Uhr', icon: '<path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7z"/>' },
  { id: 'stoppuhr', label: 'Stoppuhr', icon: '<path fill="currentColor" d="M15 1H9v2h6zm-4 13h2V8h-2zm8-6.6 1.4-1.4-1.4-1.4-1.5 1.4A9 9 0 1 0 21 13a9 9 0 0 0-2-5.6zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/>' },
  { id: 'welt', label: 'Weltuhr', icon: '<path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 17.9A8 8 0 0 1 4.1 10L9 15v1a2 2 0 0 0 2 2zm6.9-2.5A2 2 0 0 0 16 16h-1v-3a1 1 0 0 0-1-1H8v-2h2a1 1 0 0 0 1-1V7h2a2 2 0 0 0 2-2v-.4a8 8 0 0 1 2.9 12.8z"/>' },
  { id: 'sounds', label: 'Sounds', icon: '<path fill="currentColor" d="M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h2v-8H5v-1a7 7 0 0 1 14 0v1h-2v8h2a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z"/>' },
  { id: 'timer', label: 'Timer', icon: '<path fill="currentColor" d="M6 2v6l4 4-4 4v6h12v-6l-4-4 4-4V2zm10 14.5V20H8v-3.5l4-4zm-4-5-4-4V4h8v3.5z"/>' },
] as const;

export type RouteId = (typeof ROUTES)[number]['id'];

export function currentRoute(): RouteId {
  const id = location.hash.replace(/^#\/?/, '');
  return (ROUTES.find((r) => r.id === id)?.id ?? '') as RouteId;
}

export function createNav(): HTMLElement {
  const nav = document.createElement('nav');
  nav.className = 'nav';
  nav.setAttribute('aria-label', 'Ansicht');
  const links = ROUTES.map((r) => {
    const a = document.createElement('a');
    a.href = `#/${r.id}`;
    a.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${r.icon}</svg><span>${r.label}</span>`;
    nav.append(a);
    return [r.id, a] as const;
  });
  const sync = () => links.forEach(([id, a]) => a.toggleAttribute('aria-current', id === currentRoute()));
  sync();
  window.addEventListener('hashchange', sync);
  return nav;
}
