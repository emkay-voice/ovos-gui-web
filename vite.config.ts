import { defineConfig } from 'vitest/config';

// `LIB=1 vite build` makes the library a host page mounts (dist-lib/: ovos-gui-web.js, ovos-gui-web.css and the
// Mark 1 pack as its own chunk); otherwise the standalone page and its demo (dist/).
const lib = Boolean(process.env.LIB);

export default defineConfig({
  // GitHub Pages serves the demo under /ovos-gui-web/; a device serves it from its own root (BASE=/).
  base: process.env.BASE ?? './',
  build: lib
    ? {
        target: 'es2022',
        outDir: 'dist-lib',
        copyPublicDir: false,
        lib: { entry: 'src/lib.ts', formats: ['es'], fileName: 'ovos-gui-web', cssFileName: 'ovos-gui-web' },
      }
    : { target: 'es2022', sourcemap: false },
  test: { environment: 'jsdom' },
});
