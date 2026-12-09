import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// No GitHub Pages o site fica em /<repo>/. O workflow passa o caminho certo em PAGES_BASE.
export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react()],
})
