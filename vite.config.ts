import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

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
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'Flipclock',
        short_name: 'Flipclock',
        description: 'Klappuhr mit Uhr-Katze',
        lang: 'de',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#050505',
        theme_color: '#050505',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // app shell + fonts + cat sprites work offline
        globPatterns: ['**/*.{js,css,html,woff2,png,json,webmanifest}'],
        // big files: cached when first used, not at install
        globIgnores: ['world/**', 'sounds/*.mp3'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        // a new version takes over at once instead of waiting until every tab is closed
        skipWaiting: true,
        clientsClaim: true,
        // study sounds: loaded when first switched on, then kept for offline use
        runtimeCaching: [
          {
            urlPattern: /\/world\/.*\.(jpg|png|json)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'world', expiration: { maxEntries: 10 } },
          },
          {
            urlPattern: /\/sounds\/.*\.mp3$/,
            handler: 'CacheFirst',
            options: { cacheName: 'study-sounds', expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
});
