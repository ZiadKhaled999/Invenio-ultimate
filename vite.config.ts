import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');

  // Attempt to read VITE_CLERK_PUBLISHABLE_KEY from wrangler.toml as a build fallback
  let wranglerKey: string | undefined;
  try {
    const wranglerTomlPath = path.resolve(__dirname, './wrangler.toml');
    if (fs.existsSync(wranglerTomlPath)) {
      const wranglerToml = fs.readFileSync(wranglerTomlPath, 'utf-8');
      const match = wranglerToml.match(/VITE_CLERK_PUBLISHABLE_KEY\s*=\s*"([^"]+)"/);
      if (match) {
        wranglerKey = match[1];
      }
    }
  } catch (e) {
    console.warn('[vite-config] Failed to parse wrangler.toml:', e);
  }

  const clerkKey = process.env.VITE_CLERK_PUBLISHABLE_KEY || env.VITE_CLERK_PUBLISHABLE_KEY || wranglerKey || '';

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icon.svg', 'invenio-logo-CV1SI3oe.png'],
        manifest: {
          id: '/',
          name: 'INVENIO — Media Discovery & Streaming',
          short_name: 'INVENIO',
          description: 'Next-generation media discovery and streaming hub with multi-provider HLS playback.',
          theme_color: '#0b0f19',
          background_color: '#0b0f19',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/favicon.png',
              sizes: '256x256',
              type: 'image/png',
              purpose: 'any',
            },
            // Kept for masked contexts (app icons, shortcuts): the favicon has
            // a transparent background and its wordmark would be clipped.
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          // Never precache index.html and never answer navigations from the
          // service worker. A cached index.html from a previous deploy points
          // at hashed assets that no longer exist; the SPA fallback then
          // serves index.html for those assets, the browser refuses to run it,
          // and the app dies on a blank screen. Navigations must always hit
          // the network so they receive the current asset hashes.
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          navigateFallback: undefined,
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    define: {
      'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': JSON.stringify(clerkKey),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
