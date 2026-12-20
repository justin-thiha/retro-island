import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, test } from 'vitest';

const ROOT = join(__dirname, '..');

/** Every repo file the Worker bundles: relative imports followed from server/index.ts. Packages are covered by the lockfile. */
function bundled(): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!file.endsWith('.ts')) return;
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const match of source.matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      const base = normalize(join(dirname(file), match[1] ?? ''));
      const found = [base, `${base}.ts`, join(base, 'index.ts')].find((p) => existsSync(join(ROOT, p)) && !p.endsWith('/'));
      if (!found) throw new Error(`${file} imports ${match[1]}, which resolves to no file`);
      visit(found);
    }
  };
  visit('server/index.ts');
  return [...seen].sort();
}

/** The Worker deploy workflow's paths filter, as regular expressions: what triggers it, or what it leaves out. */
function deployPaths(kind: 'include' | 'exclude'): RegExp[] {
  const workflow = readFileSync(join(ROOT, '.github/workflows/worker.yml'), 'utf8');
  const block = workflow.match(/paths:\n((?:\s+(?:- |#).*\n)+)/)?.[1];
  if (!block) throw new Error('worker.yml has no paths filter');
  return [...block.matchAll(/^\s+- (.+)/gm)]
    .map((m) => (m[1] ?? '').trim().replace(/^'(.*)'$/, '$1'))
    .filter((glob) => glob.startsWith('!') === (kind === 'exclude'))
    .map((glob) => glob.replace(/^!/, ''))
    .map((glob) => {
      const pattern = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*');
      return new RegExp(`^${pattern}$`);
    });
}

describe('Worker deploy trigger', () => {
  test('a change to any file the Worker bundles redeploys it', () => {
    const paths = deployPaths('include');
    const files = bundled();
    expect(files).toContain('server/core.ts');
    expect(files.filter((f) => !paths.some((p) => p.test(f)))).toEqual([]);
  });

  test('no server file the Worker leaves out redeploys it, since a deploy restarts every live room', () => {
    const files = bundled();
    const others = readdirSync(join(ROOT, 'server'), { recursive: true, encoding: 'utf8' })
      .map((f) => `server/${f}`)
      .filter((f) => f.endsWith('.ts') && !files.includes(f));
    const left = deployPaths('exclude');
    expect(others).toContain('server/node/host.ts');
    expect(others.filter((f) => !left.some((p) => p.test(f)))).toEqual([]);
    expect(files.filter((f) => left.some((p) => p.test(f)))).toEqual([]);
  });
});
