import { expect, test } from 'vitest';
import { cachePrefix, cacheName, isOwnPage, route, storable, type FileLists } from './routes';

const lists: FileLists = { shell: ['./', 'assets/index-abc.js', 'favicon.svg'], world: ['models/house-head.glb'], page: ['assets/index-abc.js'] };
const scope = 'https://team.example/retro/';
const get = (url: string, method = 'GET') => route({ method, url }, scope, lists);

test('the page answers for its folder and for index.html, whatever the query or the room link', () => {
  const page = { from: 'shell', key: scope };
  expect(get(scope)).toEqual(page);
  expect(get(`${scope}index.html`)).toEqual(page);
  expect(get(`${scope}?quality=board#/r/AAAAAAAAAAAAAAAAAAAAAA`)).toEqual(page);
});

test('files of the build are answered from the list they are on', () => {
  expect(get(`${scope}assets/index-abc.js`)).toEqual({ from: 'shell', key: `${scope}assets/index-abc.js` });
  expect(get(`${scope}models/house-head.glb?v=2`)).toEqual({ from: 'world', key: `${scope}models/house-head.glb` });
});

test('everything else is left alone, even when the room server shares the site', () => {
  for (const url of [
    `${scope}parties/retro-room/AAAAAAAAAAAAAAAAAAAAAA`,
    'https://team.example/parties/retro-room/AAAAAAAAAAAAAAAAAAAAAA',
    'https://rooms.example/parties/retro-room/AAAAAAAAAAAAAAAAAAAAAA',
    'https://rooms.example/retro/favicon.svg',
    'https://team.example/favicon.svg',
    'https://team.example/retro',
    `${scope}sw.js`,
    'blob:https://team.example/5a0c1d1e-0000-4000-8000-000000000000',
  ]) {
    expect(get(url), url).toBeNull();
  }
  expect(get(scope, 'POST')).toBeNull();
  expect(get(`${scope}favicon.svg`, 'HEAD')).toBeNull();
});

test('a tab on an older build can still read its own files', () => {
  expect(get(`${scope}assets/index-older.js`)).toEqual({ from: 'older', key: `${scope}assets/index-older.js` });
  expect(get('https://team.example/assets/index-older.js')).toBeNull();
});

test('the page of another build is not this one', () => {
  expect(isOwnPage('<script src="./assets/index-abc.js">', lists)).toBe(true);
  expect(isOwnPage('<script src="./assets/index-older.js">', lists)).toBe(false);
});

test('only a whole answer from this site is stored, and the page never stands in for a file', () => {
  const res = (type: string, over = {}) => ({ status: 200, type: 'basic' as const, redirected: false, headers: new Headers({ 'content-type': type }), ...over });
  expect(storable(res('text/html; charset=utf-8'), './')).toBe(true);
  expect(storable(res('model/gltf-binary'), 'models/house-head.glb')).toBe(true);
  expect(storable(res('text/html; charset=utf-8'), 'models/house-head.glb')).toBe(false);
  expect(storable(res('text/html', { redirected: true }), './')).toBe(false);
  expect(storable(res('model/gltf-binary', { status: 206 }), 'models/house-head.glb')).toBe(false);
  expect(storable(res('model/gltf-binary', { type: 'opaque' }), 'models/house-head.glb')).toBe(false);
});

test('two installs on one site never share a cache prefix', () => {
  const root = 'https://team.example/';
  expect(cacheName(scope, 'shell', 'abc').startsWith(cachePrefix(root))).toBe(false);
  expect(cacheName(root, 'world', 'abc').startsWith(cachePrefix(scope))).toBe(false);
  expect(cacheName(scope, 'world', 'abc').startsWith(cachePrefix(scope))).toBe(true);
});
