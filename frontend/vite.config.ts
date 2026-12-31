import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'node:path'
export default defineConfig({
  root: resolve('frontend'),
  envDir: resolve('.'),
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'AquaLog AI • Campus water',
        short_name: 'AquaLog',
        theme_color: '#075e53',
        background_color: '#f6f8fa',
        display: 'standalone',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
        maximumFileSizeToCacheInBytes: 5000000,
        navigateFallbackDenylist: [/^\/api\//, /^\/socket.io\//],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4000' },
      '/socket.io': { target: 'http://127.0.0.1:4000', ws: true },
    },
  },
  preview: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1500 },
})
