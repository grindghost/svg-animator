import { defineConfig, mergeConfig } from 'vitest/config';
import { resolve } from 'node:path';
import base from './vite.config';

// The "gym" proposal, built next to the current site without touching its
// config: same plugins and aliases, two more pages, its own output folder.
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
        },
      },
    },
  }),
);
