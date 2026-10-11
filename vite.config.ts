import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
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

  const clerkKey = process.env.VITE_CLERK_PUBLISHABLE_KEY || wranglerKey || '';

  return {
    plugins: [react(), tailwindcss()],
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
