import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CreateResult } from '../net/room';

const create = vi.hoisted(() => vi.fn());
vi.mock('../net/room', () => ({ createRoom: create }));

import type { FacToken, RoomId } from '../net/protocol';
import { newBootSession } from './boot';
import { configure } from './config';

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
  expect(setItem).toHaveBeenCalledOnce();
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
