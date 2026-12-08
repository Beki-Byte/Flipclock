import { defineConfig } from 'vite';

// Relative base: works on GitHub Pages no matter how the repo name is
// spelled in the URL (/Flipclock/ or /flipclock/) and on any other host.
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        sprites: new URL('./preview/sprites.html', import.meta.url).pathname,
      },
    },
  },
});
