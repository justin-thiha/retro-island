import { build, type Rollup } from 'vite';
import { expect, test } from 'vitest';

/** What a build writes, by path, without touching dist/. */
async function built(mode: string, plugins: { name: string; transform(code: string, id: string): string | undefined }[] = []) {
  const { output } = (await build({ mode, plugins, logLevel: 'silent', build: { write: false } }).then((r) => (Array.isArray(r) ? r[0] : r))) as Rollup.RollupOutput;
  return new Map(output.map((o) => [o.fileName, o.type === 'chunk' ? o.code : String(o.source)]));
}

const BUILD_ID = /"shell","([0-9a-f]{12})"/;

test('the page build ships a manifest and a worker that lists every file it serves', { timeout: 60_000 }, async () => {
  const files = await built('production');
  const worker = files.get('sw.js') ?? '';
  const manifest = JSON.parse(files.get('manifest.webmanifest') ?? 'null');
  expect(manifest).toMatchObject({ name: 'Retro Island', short_name: 'Retro Island', display: 'standalone', start_url: './', scope: './' });
  expect(manifest).not.toHaveProperty('id');
  expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '192x192 maskable', '512x512 maskable']);
  for (const icon of manifest.icons) expect(files.has(icon.src), icon.src).toBe(true);
  expect(files.get('index.html')).toContain('rel="manifest" href="./manifest.webmanifest"');

  const list = (name: string): string[] => JSON.parse(new RegExp(`${name}:(\\[[^\\]]*\\])`).exec(worker)?.[1] ?? 'null');
  const [shell, world] = [list('shell'), list('world')];
  expect([...files.keys()].filter((f) => !['index.html', 'sw.js', 'THIRD-PARTY-LICENSES.txt', ...shell, ...world].includes(f))).toEqual([]);
  expect(shell).toContain('./');
  expect(world.filter((f) => /^(models|stops)\//.test(f)).length).toBeGreaterThan(10);
  expect(world.some((f) => /IslandView.*\.js$/.test(f))).toBe(true);
  expect(shell.filter((f) => /IslandView|^models|^stops/.test(f))).toEqual([]);

  // Any change to the app is a new worker, which is how a browser learns of an update.
  const id = BUILD_ID.exec(worker)?.[1];
  const change = { name: 'change', transform: (code: string, file: string) => (file.endsWith('/JoinScreen.tsx') ? code.replace('Join the island', 'Join our island') : undefined) };
  const changed = BUILD_ID.exec((await built('production', [change])).get('sw.js') ?? '')?.[1];
  expect(id).toBeDefined();
  expect(changed).toBeDefined();
  expect(changed).not.toBe(id);
});

test('the embed build ships neither', { timeout: 60_000 }, async () => {
  const files = [...(await built('embed')).keys()];
  expect(files).toContain('retro-island.js');
  expect(files.filter((f) => /sw\.js|manifest|icons\//.test(f))).toEqual([]);
});
