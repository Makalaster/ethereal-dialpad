import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths so the same build works from Capacitor's local server and any web subpath
  base: './',
  build: { outDir: 'dist', target: 'es2022' },
});
