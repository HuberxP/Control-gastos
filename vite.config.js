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
        background_color: '#141517',
        theme_color: '#0b0c0d',
        // Chrome solo actualiza el ícono de la app instalada si cambia la dirección del archivo: al cambiar la imagen, cambiar también el nombre.
        icons: [
          { src: 'esx-icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'esx-icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'esx-icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Nuevo movimiento', url: '/movimientos?nuevo=1', icons: [{ src: 'esx-icono-192.png', sizes: '192x192' }] }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg}'],
        // Lo pesado se descarga solo cuando se usa: el lector de PDF ("Comparar colilla") y el creador de PDF
        // ("Exportar PDF" en Jornada), con los módulos opcionales de jsPDF que la app no usa.
        globIgnores: ['**/pdf-*.js', '**/pdf.worker*', '**/marcacionesPdf-*.js', '**/html2canvas-*.js', '**/purify.es-*.js', '**/index.es-*.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
})
