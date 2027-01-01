import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin, Rollup } from 'vite';
import look from './art/island/look.json' with { type: 'json' };
import phone from './art/phone/phone.json' with { type: 'json' };
import type { FileLists } from './src/pwa/routes.ts';

const NAME = 'Retro Island';
const MANIFEST = 'manifest.webmanifest';

/** The colours in phone.json are paths into look.json. */
function colour(path: string): string {
  const value = path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], look);
  if (typeof value !== 'string') throw new Error(`art/phone/phone.json names the colour ${path}, which art/island/look.json does not have`);
  return value;
}

const theme = colour(phone.colours.theme);
const icon = (file: string) => ({ served: `icons/${file}`, source: `art/phone/${file}` });
const APPLE = icon(phone.icon.apple);
const ICONS = [
  { ...icon(phone.icon.small.plain), size: 192, purpose: 'any' },
  { ...icon(phone.icon.plain), size: 512, purpose: 'any' },
  { ...icon(phone.icon.small.maskable), size: 192, purpose: 'maskable' },
  { ...icon(phone.icon.maskable), size: 512, purpose: 'maskable' },
];

/** Where each served icon is read from, so a test can check that Vercel gets them. */
export const ICON_FILES = [APPLE, ...ICONS].map(({ served, source }) => ({ served, source }));

// No `id`: it resolves against the origin, so two installs on one site would clash.
const manifest = {
  name: NAME,
  short_name: NAME,
  start_url: './',
  scope: './',
  display: 'standalone',
  theme_color: theme,
  background_color: colour(phone.colours.background),
  icons: ICONS.map(({ served, size, purpose }) => ({ src: served, sizes: `${size}x${size}`, type: 'image/png', purpose })),
};

type Content = string | Uint8Array;

/** Splits the served files into what the app opens with and the 3D world, which is stored on first use. */
function split(served: ReadonlyMap<string, Content>, bundle: Rollup.OutputBundle): FileLists {
  const shell = new Set<string>();
  const add = (file: string) => {
    if (shell.has(file)) return;
    shell.add(file);
    const built = bundle[file];
    if (built?.type !== 'chunk') return;
    built.imports.forEach(add);
    built.viteMetadata?.importedCss.forEach(add);
  };
  for (const file of served.keys()) {
    const built = bundle[file];
    if ((built?.type === 'chunk' && built.isEntry) || file === './' || file === MANIFEST || /\.woff2$|^favicon\.|^icons\//.test(file)) add(file);
  }
  const page = String(served.get('./'));
  return {
    shell: [...shell].sort(),
    world: [...served.keys()].filter((file) => !shell.has(file)).sort(),
    page: [...shell].filter((file) => file.startsWith('assets/') && page.includes(file)).sort(),
  };
}

/** The web app manifest, its icons and the service worker, all written from the build's own output. */
export function installable({ licences }: { licences: string }): Plugin {
  let root = '';
  let publicDir = '';
  return {
    name: 'installable',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      ({ root, publicDir } = config);
    },
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        { tag: 'link', attrs: { rel: 'manifest', href: `./${MANIFEST}` } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `./${APPLE.served}` } },
        { tag: 'meta', attrs: { name: 'theme-color', content: theme } },
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' } },
      ],
    },
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
        if (!bundle['index.html']) this.error('index.html is not in the bundle yet, so the service worker would miss changes to it.');
        const own = new Map<string, Content>([[MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`]]);
        for (const { served, source } of ICON_FILES) own.set(served, readFileSync(join(root, source)));
        for (const [fileName, source] of own) this.emitFile({ type: 'asset', fileName, source });

        const served = new Map(own);
        for (const entry of readdirSync(publicDir, { recursive: true, withFileTypes: true })) {
          const path = join(entry.parentPath, entry.name);
          if (entry.isFile() && !entry.name.startsWith('.')) served.set(relative(publicDir, path).split(sep).join('/'), readFileSync(path));
        }
        for (const [file, built] of Object.entries(bundle)) {
          if (file !== licences) served.set(file === 'index.html' ? './' : file, built.type === 'chunk' ? built.code : built.source);
        }
        const lists = split(served, bundle);
        const hash = createHash('sha256');
        for (const file of [...served.keys()].sort()) hash.update(`${file}\0`).update(served.get(file)!).update('\0');

        const worker = await build({
          entryPoints: [join(root, 'src/pwa/sw.ts')],
          bundle: true,
          write: false,
          minify: true,
          format: 'iife',
          target: 'es2022',
          define: { __LISTS__: JSON.stringify(lists), __BUILD__: JSON.stringify(hash.digest('hex').slice(0, 12)) },
        });
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker.outputFiles[0]!.text });
      },
    },
  };
}
