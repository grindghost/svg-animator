import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';

// The legacy static site (landing pages + v1 editor) lives in public/ and is
// copied verbatim to dist/. The v2 editor is the only bundled entry until it
// reaches parity, then it takes over /editor.html.
export default defineConfig({
  plugins: [preact()],
  resolve: {
    alias: { '@': resolve(import.meta.dirname, 'src') },
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: { 'editor-v2': resolve(import.meta.dirname, 'editor-v2.html') },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
