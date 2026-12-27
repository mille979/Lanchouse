import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Percorsi relativi: l'app gira anche in una sottocartella, per esempio /local/lanchouse/ di Home Assistant.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Lanchouse',
        short_name: 'Lanchouse',
        description: 'La casa in una mappa: spesa, bollette, faccende, manutenzione e domotica.',
        lang: 'it',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#ffd85c',
        theme_color: '#ffd85c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Lista della spesa', url: './#/cucina/lista' },
          { name: 'Scadenze', url: './#/conti/scadenze' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        // I lettori di documenti e scansioni pesano molto: si salvano al primo uso, non all'installazione.
        globIgnores: ['**/tesseract*', '**/worker.min*', '**/draco*', '**/pdf*'],
        maximumFileSizeToCacheInBytes: 3_000_000,
        runtimeCaching: [{ urlPattern: /\/assets\/[^/]+$/, handler: 'CacheFirst', options: { cacheName: 'lettori', expiration: { maxEntries: 30 } } }],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
})
