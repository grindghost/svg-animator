import { defineConfig, mergeConfig } from 'vitest/config';
import { resolve } from 'node:path';
import base from './vite.config';

// The "gym" proposal, built next to the current site without touching its
// config: same plugins and aliases, a few more pages, its own output folder.
//   npx vite build --config vite.gym.config.ts
export default mergeConfig(
  base,
  defineConfig({
    build: {
      outDir: 'dist-gym',
      rollupOptions: {
        input: {
          gym: resolve(import.meta.dirname, 'gym.html'),
          'gym-editor': resolve(import.meta.dirname, 'gym-editor.html'),
          'gym-docs': resolve(import.meta.dirname, 'gym-docs.html'),
          'gym-tools': resolve(import.meta.dirname, 'gym-tools.html'),
          'gym-articles': resolve(import.meta.dirname, 'gym-articles.html'),
          'gym-story': resolve(import.meta.dirname, 'gym-story.html'),
          'gym-privacy': resolve(import.meta.dirname, 'gym-privacy.html'),
          'gym-terms': resolve(import.meta.dirname, 'gym-terms.html'),
        },
      },
    },
  }),
);
