import { readFileSync } from 'fs'
import path from 'path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_DEV_API_PROXY || 'http://127.0.0.1:8003'

  return {
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      // .claude holds agent worktrees: running their copy of the suite against
      // this checkout's sources reports failures that belong to another branch.
      exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
      // The multi-step forms (signup, Google onboarding, invite) type field by
      // field with user-event: alone they take 1-2 s, but in the full parallel
      // run (pre-push hook, CI) they crossed the 5 s default and failed at random.
      testTimeout: 15_000,
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: { enabled: true },
        includeAssets: ['favicon.ico', 'logo.png', 'apple-touch-icon.png'],
        manifest: {
          name: 'TerraCore',
          short_name: 'TerraCore',
          description: 'Gestión agropecuaria para fincas colombianas',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          theme_color: '#1f2937',
          background_color: '#ffffff',
          lang: 'es',
          screenshots: [
            {
              src: '/screenshot-mobile.png',
              sizes: '390x844',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'TerraCore: Panel principal',
            },
            {
              src: '/screenshot-desktop.png',
              sizes: '1280x800',
              type: 'image/png',
              form_factor: 'wide',
              label: 'TerraCore: Dashboard',
            },
          ],
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: '/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // The service worker precaches the app shell and nothing else. Do not add a
          // `runtimeCaching` route for /api/: Cache Storage is keyed by URL, not by user, so the
          // next account on a shared device would get the previous one's answers as a normal 200.
          // The offline copy of the API is per user and lives in Dexie (`src/lib/apiCache.ts`);
          // `src/lib/swCache.ts` deletes the cache that older builds left behind.
          // webp: the login photos (public/login/) are served from here, not a CDN, so the
          // login page looks the same offline.
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
          importScripts: ['/sw-push.js'],
        },
      }),
    ],
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
    server: {
      host: '127.0.0.1',
      port: 5176,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        // Profile photos: Django serves /media/ itself in DEBUG.
        '/media': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('recharts')) return 'charts'
              if (id.includes('react') || id.includes('react-router')) return 'vendor'
            }
          },
        },
      },
    },
  }
})
