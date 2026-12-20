import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Only publish this one icon, never expose the whole source directory.
const icons = fileURLToPath(new URL('./.icon/', import.meta.url))
mkdirSync(icons, { recursive: true })
copyFileSync(fileURLToPath(new URL('../ico/dt.ico', import.meta.url)), icons + 'dt.ico')

export default defineConfig({
  plugins: [react()],
  publicDir: icons,
  server: {
    host: '127.0.0.1',
    port: 7330,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:7331' } },
  },
})
