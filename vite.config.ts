import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { installable } from './vite.pwa.ts';

const LICENCES = 'THIRD-PARTY-LICENSES.txt';

/**
 * build.license leaves a package's section empty when the package ships no licence file. This
 * fills it from licenses/<name>.txt (a `/` in the name written `__`) and fails the build when
 * that file is missing, so a new package cannot ship without its notice.
 */
function fillLicenceGaps(): Plugin {
  return {
    name: 'fill-licence-gaps',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const asset = bundle[LICENCES];
        if (asset?.type !== 'asset') return;
        asset.source = String(asset.source).replace(/^## (\S+) - .*\n\n(?=## |$(?![\s\S]))/gm, (section, name: string) => {
          const file = `licenses/${name.replaceAll('/', '__')}.txt`;
          if (!existsSync(file)) this.error(`${name} ships no licence file and ${file} does not exist.`);
          return `${section}${readFileSync(file, 'utf8').trim()}\n\n`;
        });
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  // The embed build is part of another site's page, which is not ours to install.
  plugins: [react(), fillLicenceGaps(), mode !== 'embed' && installable({ licences: LICENCES })],
  // Relative, so the built page runs from any folder. Its address must end in a slash.
  base: './',
  // `--mode embed`: one script, one stylesheet, models/ and stops/, for another site's page (src/embed.tsx).
  ...(mode === 'embed' && { define: { 'process.env.NODE_ENV': JSON.stringify('production') } }),
  build: {
    // The licence of every package in the bundle, read from the bundle itself, written beside it.
    // fillLicenceGaps adds the ones a package does not ship.
    license: { fileName: LICENCES },
    ...(mode === 'embed' && {
      outDir: 'dist-embed',
      // One script, as a host page expects, so an embedded Board only still downloads the world.
      rolldownOptions: { output: { codeSplitting: false } },
      lib: { entry: 'src/embed.tsx', formats: ['es' as const], fileName: 'retro-island', cssFileName: 'retro-island' },
    }),
  },
  // The verify skill saves report files here mid-run; a changed .html would reload every open page.
  server: { watch: { ignored: ['**/verify-evidence/**'] } },
  // Found before the first page load: three turning up when the island mounts would reload the page mid-retro.
  // canvas-confetti by name, because its first burst fetches it.
  optimizeDeps: { entries: ['src/app/main.tsx', 'src/world/IslandView.tsx'], include: ['canvas-confetti'] },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
}));
