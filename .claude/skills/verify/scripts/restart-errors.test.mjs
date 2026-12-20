// node --test .claude/skills/verify/scripts/restart-errors.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitRestartErrors } from './restart-errors.mjs';

const origin = 'http://127.0.0.1:57163';
// The message both Metal lifecycle runs logged in B's restart window.
const fredoka = `Failure loading font ${origin}/node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff ProgressEvent blob:${origin}/d027cf4b`;

test('the Fredoka failure inside the restart window is ignored and listed', () => {
  const { real, fontsIgnored } = splitRestartErrors({ b: ['x', fredoka] }, { b: [1, 2] }, origin);
  assert.deepEqual(real.b, ['x']);
  assert.deepEqual(fontsIgnored, [{ page: 'b', index: 1, window: [1, 2] }]);
});

test('the same failure before or after the window is real', () => {
  const { real, fontsIgnored } = splitRestartErrors({ b: [fredoka, 'ok', fredoka] }, { b: [1, 2] }, origin);
  assert.deepEqual(real.b, [fredoka, 'ok', fredoka]);
  assert.deepEqual(fontsIgnored, []);
});

test('another loopback font inside the window is real', () => {
  const other = `Failure loading font ${origin}/fonts/other.woff ProgressEvent`;
  const port = fredoka.replace(':57163/node_modules', ':9999/node_modules');
  const { real } = splitRestartErrors({ b: [other, port] }, { b: [0, 2] }, origin);
  assert.deepEqual(real.b, [other, port]);
});

test('another Fredoka file on the app origin inside the window is real', () => {
  const other = fredoka.replace('fredoka-latin-600-normal.woff', 'fredoka-latin-500-normal.woff2');
  const { real, fontsIgnored } = splitRestartErrors({ b: [other] }, { b: [0, 1] }, origin);
  assert.deepEqual(real.b, [other]);
  assert.deepEqual(fontsIgnored, []);
});

test('the path CrystalStation imports is the one the filter names', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../../../../src/world/stations/CrystalStation.tsx', import.meta.url), 'utf8');
  const { RESTART_FONT_PATH } = await import('./restart-errors.mjs');
  assert.ok(src.includes(`'${RESTART_FONT_PATH.replace('/node_modules/', '')}?url'`));
});

test('a page with no window keeps every font failure', () => {
  const { real } = splitRestartErrors({ a: [fredoka] }, { b: [0, 1] }, origin);
  assert.deepEqual(real.a, [fredoka]);
});

test('reconnect noise is dropped anywhere', () => {
  const { real } = splitRestartErrors({ a: ['WebSocket connection to ws://x failed'] }, {}, origin);
  assert.deepEqual(real.a, []);
});
