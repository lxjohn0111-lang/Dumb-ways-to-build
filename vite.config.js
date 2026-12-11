import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 6000, target: 'es2020' },
  server: { host: '127.0.0.1', port: 5173 },
});
