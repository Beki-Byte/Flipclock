// URL of the app root (where public/ files are served), independent of the
// page that is open and of the spelling of the repo name in the URL.
// Built JS lives in <root>/assets/, so the root is one level above it.
export const APP_ROOT: string = import.meta.env.DEV ? '/' : new URL('../', import.meta.url).href;

export const asset = (path: string): string => APP_ROOT + path.replace(/^\//, '');
