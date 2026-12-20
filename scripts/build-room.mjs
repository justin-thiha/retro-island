// Bundles the Node room server into dist-room/room.cjs and appends the licence of every package
// esbuild put in it. Hosts copy that one file, so the notices travel inside it.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const OUT = 'dist-room/room.cjs';
// The names Vite's build.license looks for, so all three builds find the same files.
const LICENCE_FILE = /^(licen[sc]e|copying)/i;

const { outputFiles, metafile } = await build({
  entryPoints: ['server/node/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: OUT,
  write: false,
  metafile: true,
});

const sections = new Map();
for (const [input, { bytesInOutput }] of Object.entries(metafile.outputs[OUT].inputs)) {
  const dir = /^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+/.exec(input)?.[0];
  if (!dir || bytesInOutput === 0) continue;
  const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir, { withFileTypes: true }).find((f) => f.isFile() && LICENCE_FILE.test(f.name))?.name;
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : 'This package ships no licence file.';
  sections.set(`${name}@${version}`, `## ${name} - ${version} (${license ?? 'no licence in package.json'})\n\n${text}\n`);
}
const notices = [...sections.keys()].sort().map((key) => sections.get(key));
const comment = ['/*', '# Licenses', '', 'This file bundles dependencies which contain the following licenses:', '', notices.join('\n').replaceAll('*/', '* /') + '*/', ''].join('\n');

mkdirSync(dirname(OUT), { recursive: true });
const output = outputFiles[0].text + comment;
writeFileSync(OUT, output);
console.log(`${OUT}  ${(Buffer.byteLength(output) / 1024).toFixed(1)}kb, with the licences of ${[...sections.keys()].sort().join(', ')}`);
