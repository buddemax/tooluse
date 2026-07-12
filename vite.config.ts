import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Fully client-side app. Worker format ES for modern bundling.
export default defineConfig({
  plugins: [react()],
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
})
