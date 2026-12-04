import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { readFileSync } from 'fs';

// The app version shown at the bottom of every page comes from package.json "version" (bump it there).
const { version } = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));

// A different id for every deploy (the git commit on Vercel), so the app can tell it is behind even when the version
// number has not changed yet.
const build = process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());

/** Writes /version.json next to the app. The running app compares it with its own build to spot that it is out of
 * date (see UpdatePrompt). It is never cached: see vercel.json and the service worker rules below. */
function versionFile(): Plugin {
  return {
    name: 'app-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, build }) });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BUILD__: JSON.stringify(build),
  },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      // UpdatePrompt decides when a new version takes over: straight away when it is safe (on opening the app or coming
      // back to the tab), otherwise it shows the "old version" banner so nothing is lost mid-action.
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Blades of the Valorous',
        short_name: 'BotV',
        description: 'Manage your tabletop RPG characters',
        theme_color: '#07060d',
        background_color: '#07060d',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell is stored so it opens offline; character data itself still needs Supabase to load/save.
        // index.html is stored only as the offline fallback: pages always try the network first, so a reload (or F5)
        // gets the newest version instead of an old copy kept by the service worker.
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        navigateFallback: null,
        directoryIndex: '__no_directory_index__',
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pages',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 20 },
              precacheFallback: { fallbackURL: '/index.html' },
            },
          },
          {
            // version.json is left to the network (never cached) so the version check always sees the live one
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname !== '/version.json',
            handler: 'NetworkFirst',
            options: { cacheName: 'app-shell', expiration: { maxEntries: 50 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
});
