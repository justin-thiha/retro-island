import { afterEach, expect, test, vi } from 'vitest';
import { newPlayerToken, type RoomId } from '../net/protocol';
import type { Initials } from '../retro/types';
import { loadIdentity, saveIdentity } from './identity';

const ROOM = 'cm9vbXJvb21yb29tcm9vbQ' as RoomId;
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});
afterEach(() => store.clear());

test('an identity round trips with its initials', () => {
  const identity = { token: newPlayerToken(), name: 'Jo Marsh', initials: 'JQ' as Initials, colour: '#F4A6A6' as const };
  saveIdentity(ROOM, identity);
  expect(loadIdentity(ROOM)).toEqual(identity);
});

test('an identity stored before initials existed loads with initials guessed from the name', () => {
  const token = newPlayerToken();
  store.set(`retro-island:player:${ROOM}`, JSON.stringify({ token, name: 'Jo Marsh', colour: '#F4A6A6' }));
  expect(loadIdentity(ROOM)).toEqual({ token, name: 'Jo Marsh', initials: 'JM', colour: '#F4A6A6' });
});
