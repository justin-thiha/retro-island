import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CreateResult } from '../net/room';

const create = vi.hoisted(() => vi.fn());
vi.mock('../net/room', () => ({ createRoom: create }));

import { PALETTE, type FacToken, type PlayerToken, type RoomId } from '../net/protocol';
import type { Initials } from '../retro/types';
import { newBootSession } from './boot';
import { configure } from './config';
import { saveIdentity } from './identity';

const replaceState = vi.fn();
const setItem = vi.fn();
let answer: (result: CreateResult) => void;

beforeEach(() => {
  vi.stubGlobal('location', { hash: '', pathname: '/', search: '', origin: 'https://host.example' });
  vi.stubGlobal('history', { replaceState });
  vi.stubGlobal('sessionStorage', { setItem, getItem: () => null, removeItem: () => {} });
  vi.stubGlobal('window', globalThis);
  create.mockImplementation(() => new Promise<CreateResult>((r) => (answer = r)));
  configure({ roomHost: 'rooms.example.com' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  configure({});
});

const made: CreateResult = { ok: true, roomId: 'R'.repeat(22) as RoomId, facToken: 'F'.repeat(22) as FacToken };

test('a created room goes into the address bar and its secret into storage', async () => {
  const creating = newBootSession().created();
  answer(made);
  expect(await creating).toMatchObject({ kind: 'ready', roomId: made.ok && made.roomId });
  expect(replaceState).toHaveBeenCalledOnce();
  expect(setItem.mock.calls.map(([, v]) => v)).toContain(made.ok && made.facToken);
});

test('a room created after the unmount touches neither', async () => {
  const session = newBootSession();
  const creating = session.created();
  session.end();
  answer(made);
  await creating;
  expect(replaceState).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test('a reload before joining still shows the creator the link to save; a stored identity or an opened link does not', async () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  };
  const roomId = 'AAAAAAAAAAAAAAAAAAAAAA' as RoomId;
  const facToken = 'BBBBBBBBBBBBBBBBBBBBBA' as FacToken;
  vi.stubGlobal('sessionStorage', memory());
  vi.stubGlobal('localStorage', memory());
  const creating = newBootSession().created();
  answer({ ok: true, roomId, facToken });
  const first = await creating;
  const link = `https://host.example/#/r/${roomId}/f/${facToken}`;
  expect(first).toMatchObject({ facilitatorLink: link, created: true });

  vi.stubGlobal('location', { ...location, hash: `#/r/${roomId}` });
  expect(newBootSession().current()).toEqual(first);
  saveIdentity(roomId, { token: 'CCCCCCCCCCCCCCCCCCCCCA' as PlayerToken, name: 'Ana', initials: 'AN' as Initials, colour: PALETTE[0] });
  expect(newBootSession().current()).toMatchObject({ facToken, facilitatorLink: null, created: true });

  vi.stubGlobal('sessionStorage', memory());
  vi.stubGlobal('location', { ...location, hash: `#/r/${roomId}/f/${facToken}` });
  expect(newBootSession().current()).toMatchObject({ facToken, facilitatorLink: null, created: false });
});

test('offline, one retry starts over and creates one room, however often it is asked', async () => {
  vi.stubGlobal('navigator', { onLine: false });
  const session = newBootSession();
  expect(session.current()).toEqual({ kind: 'creating' });
  const first = session.created();
  session.retry();
  expect(session.created()).toBe(first);
  answer({ ok: false, reason: 'unreachable' });
  expect(await first).toEqual({ kind: 'offline' });

  vi.stubGlobal('navigator', { onLine: true });
  session.retry();
  expect(session.current()).toEqual({ kind: 'creating' });
  session.retry();
  const second = session.created();
  answer(made);
  expect(await second).toMatchObject({ kind: 'ready' });
  session.retry();
  expect(session.created()).toBe(second);
  expect(create).toHaveBeenCalledTimes(2);
});

test('online, a room server that cannot be reached still says so', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  const creating = newBootSession().created();
  answer({ ok: false, reason: 'unreachable' });
  expect(await creating).toMatchObject({ kind: 'failed', message: 'The room server could not be reached. Reload to try again.' });
});
