import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';

const WORLD_DIR = import.meta.dirname;
const RETRO_DIR = resolve(WORLD_DIR, '../retro');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const IMPORT = /\bimport\s+(?:type\s+)?([^'"`;]*?)\s*from\s*['"`]([^'"`]+)['"`]|\bimport\s*\(?\s*['"`]([^'"`]+)['"`]/g;
const STATE_MODULES = new Set(['reduce', 'initial'].map((m) => join(RETRO_DIR, m)));

function worldSources(): string[] {
  return readdirSync(WORLD_DIR, { recursive: true, encoding: 'utf8' }).filter(
    (f) => SOURCE.test(f) && basename(f) !== basename(import.meta.filename),
  );
}

test('the world reads only the projected view: no RetroState, and nothing from the reducer or the initial state', () => {
  const files = worldSources();
  expect(files.length, 'scanned no files under src/world').toBeGreaterThan(0);

  const violations = files.flatMap((file) => {
    const text = readFileSync(join(WORLD_DIR, file), 'utf8');
    return [...text.matchAll(IMPORT)].flatMap(([, names = '', from, dynamic]) => {
      const specifier = from ?? dynamic ?? '';
      const target = specifier.startsWith('.') ? resolve(WORLD_DIR, dirname(file), specifier).replace(SOURCE, '') : specifier;
      const out: string[] = [];
      if (STATE_MODULES.has(target)) out.push(`${file} imports ${specifier}`);
      if (/\bRetroState\b/.test(names)) out.push(`${file} imports RetroState from ${specifier}`);
      return out;
    });
  });
  expect(violations).toEqual([]);
});
