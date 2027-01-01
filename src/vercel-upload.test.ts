import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { expect, test } from 'vitest';
import { ICON_FILES } from '../vite.pwa.ts';

const ROOT = join(import.meta.dirname, '..');

/** .vercelignore's rules in order, as regular expressions. It is an allowlist: `/*` blocks all, then `!` lines let paths back in. */
const RULES = readFileSync(join(ROOT, '.vercelignore'), 'utf8')
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const allow = line.startsWith('!');
    const glob = allow ? line.slice(1) : line;
    if (!/^(\/[\w.@*-]+)+$/.test(glob) || glob.includes('**')) throw new Error(`This test cannot read the .vercelignore line ${line}`);
    return { allow, pattern: new RegExp(`^${glob.slice(1).replaceAll('.', '\\.').replaceAll('*', '[^/]*')}$`) };
  });

/** As gitignore reads it: the last matching rule wins, and nothing inside a blocked folder can be let back in. */
function uploaded(path: string): boolean {
  const parts = path.split('/');
  return parts.every((_, i) => RULES.filter((r) => r.pattern.test(parts.slice(0, i + 1).join('/'))).at(-1)?.allow ?? true);
}

/** The relative imports of one file. */
function importsOf(from: string) {
  const source = readFileSync(join(ROOT, from), 'utf8');
  return [...source.matchAll(/(?:from|import)\s*\(?\s*['"`](\.{1,2}\/[^'"`?]+)/g)].map((m) => ({ from, path: posix.join(dirname(from), m[1] ?? '') }));
}

/** Every file outside src/ that shipped code in src/ imports, with the file that imports it. */
function importsOutsideSrc() {
  return readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap((file) => importsOf(posix.join('src', file)))
    .filter(({ path }) => !path.startsWith('src/'));
}

test('.vercelignore uploads every file the app imports from outside src, or the Vercel build fails', () => {
  const imports = importsOutsideSrc();
  expect(imports.map((i) => i.path)).toContain('art/motion/fx.json');
  expect(imports.filter((i) => !uploaded(i.path)).map((i) => `${i.from} imports ${i.path}`)).toEqual([]);
  expect(uploaded('src/app/main.tsx')).toBe(true);
  expect(uploaded('art/motion/lab.html')).toBe(false);
});

test('.vercelignore uploads every file the build config imports or reads', () => {
  const imports = ['vite.config.ts', 'vite.pwa.ts'].flatMap(importsOf).map((i) => i.path);
  expect(imports).toEqual(expect.arrayContaining(['vite.pwa.ts', 'art/phone/phone.json', 'art/island/look.json']));
  const needed = ['vite.config.ts', ...imports, ...ICON_FILES.map((i) => i.source), 'src/pwa/sw.ts', 'licenses'];
  expect(needed.filter((path) => !uploaded(path) || !existsSync(join(ROOT, path)))).toEqual([]);
  expect(uploaded('art/phone/renders/splash.png')).toBe(false);
});
