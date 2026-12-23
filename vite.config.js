import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// PWA = la web se instala en el celular como una app (ícono, pantalla completa, arranque rápido).
// vite-plugin-pwa genera el manifest y un service worker (Workbox) que guarda en caché
// los archivos de la app. Los DATOS siempre vienen frescos de Supabase (no se cachean).
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'ESX',
        short_name: 'ESX',
        description: 'ESX: controla tus ingresos, gastos, deudas y jornada laboral en COP',
        lang: 'es-CO',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#090b0e',
        theme_color: '#090b0e',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Nuevo movimiento', url: '/movimientos?nuevo=1', icons: [{ src: 'pwa-192.png', sizes: '192x192' }] }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg}'],
        // El lector de PDF (pesado) se descarga solo cuando se usa "Comparar Colilla".
        globIgnores: ['**/pdf-*.js', '**/pdf.worker*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
})
