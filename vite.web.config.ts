import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The website. For now a preview with example results: `npm run web`, then http://localhost:5180
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'web'),
  plugins: [react()],
  define: { 'import.meta.env.VITE_ONLINE': JSON.stringify('true') },
  // The screens and styles are shared with the desktop app, one folder up. Vite never serves .env files.
  server: { port: 5180, strictPort: true, fs: { allow: [import.meta.dirname] } },
  build: { outDir: path.resolve(import.meta.dirname, 'dist-web'), emptyOutDir: true },
})
