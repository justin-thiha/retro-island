import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { assetUrl, configure, roomHost } from './config';

beforeEach(() => {
  vi.stubEnv('VITE_ROOM_HOST', 'rooms.build.example');
  vi.stubEnv('BASE_URL', './');
});
afterEach(() => {
  vi.unstubAllEnvs();
  configure({});
});

describe('room host', () => {
  test('the host page wins over the build', () => {
    configure({ roomHost: 'rooms.host.example' });
    expect(roomHost()).toBe('rooms.host.example');
  });

  test('a host page that names none gets the build value, and an unset build has none', () => {
    configure({ assetBase: '/retro/' });
    expect(roomHost()).toBe('rooms.build.example');
    vi.stubEnv('VITE_ROOM_HOST', '');
    expect(roomHost()).toBeUndefined();
  });
});

test('a room host with a scheme is refused at mount, not at the first connection', () => {
  expect(() => configure({ roomHost: 'https://rooms.example.com' })).toThrow('no scheme');
});

describe('asset URLs', () => {
  test('resolve from the host page base, with or without its closing slash', () => {
    for (const assetBase of ['https://cdn.example/retro/', 'https://cdn.example/retro']) {
      configure({ assetBase });
      expect(assetUrl('models/house-head.glb')).toBe('https://cdn.example/retro/models/house-head.glb');
    }
  });

  test('fall back to the build base', () => {
    expect(assetUrl('models/house-head.glb')).toBe('./models/house-head.glb');
  });
});
