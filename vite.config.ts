import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// O front roda dentro do Tauri (src-tauri). `npm run tauri dev` sobe este servidor e abre a janela.
export default defineConfig({
  clearScreen: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5173, strictPort: true, open: false, host: 'localhost' },
  build: {
    target: 'es2022',
    // três páginas: o app, a janela de ajuda e a de novidades (changelog)
    rollupOptions: { input: { main: 'index.html', help: 'help.html', changelog: 'changelog.html' } },
  },
  test: { environment: 'jsdom' },
} as any);
