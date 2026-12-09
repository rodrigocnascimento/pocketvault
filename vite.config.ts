import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { diskApi } from './server/diskApi';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [diskApi()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5173, open: true, host: 'localhost' },
  preview: { open: false, host: 'localhost' },
  build: { target: 'es2022' },
  test: { environment: 'jsdom' },
} as any);
