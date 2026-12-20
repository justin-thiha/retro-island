import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const RETRO_DIR = import.meta.dirname;
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g;

function isViewImport(specifier: string): boolean {
  const [head = '', second] = specifier.split('/');
  const pkg = head.startsWith('@') ? `${head}/${second ?? ''}` : head;
  return pkg === 'react' || pkg === 'react-dom' || pkg === 'three' || head === '@react-three';
}

test('src/retro imports nothing from react, react-dom, three or @react-three', () => {
  const files = readdirSync(RETRO_DIR, { recursive: true, encoding: 'utf8' }).filter((f) =>
    SOURCE.test(f),
  );
  expect(files.length, 'scanned no files under src/retro').toBeGreaterThan(0);

  const violations = files.flatMap((file) => {
    const text = readFileSync(join(RETRO_DIR, file), 'utf8');
    return [...text.matchAll(SPECIFIER)]
      .map((m) => m[1] ?? '')
      .filter(isViewImport)
      .map((specifier) => `${file} imports ${specifier}`);
  });
  expect(violations).toEqual([]);
});
