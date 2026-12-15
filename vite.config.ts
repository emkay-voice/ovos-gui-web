import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the demo under /ovos-gui-lite/; a device serves it from its own root (BASE=/).
  base: process.env.BASE ?? './',
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'jsdom' },
});
