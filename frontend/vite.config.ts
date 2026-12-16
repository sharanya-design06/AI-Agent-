import { copyFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Served from https://<owner>.github.io/AI-Agent-/ on GitHub Pages
  base: process.env.GITHUB_PAGES ? '/AI-Agent-/' : '/',
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      // SPA fallback so deep links (e.g. /AI-Agent-/home) work on GitHub Pages
      name: 'spa-404-fallback',
      closeBundle() {
        copyFileSync('dist/index.html', 'dist/404.html')
      },
    },
  ],
})
