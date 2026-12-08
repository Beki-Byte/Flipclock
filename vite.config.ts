import { defineConfig } from 'vite';

// GitHub Pages serves the app at https://beki-byte.github.io/flipclock/
export default defineConfig({
  base: '/flipclock/',
  build: {
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        sprites: new URL('./preview/sprites.html', import.meta.url).pathname,
      },
    },
  },
});
