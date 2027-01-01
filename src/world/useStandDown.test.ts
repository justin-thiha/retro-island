import { expect, test, vi } from 'vitest';
import type { RoomClient } from '../net/room';
import type { Point } from '../net/protocol';
import type { Phase, PlayerId } from '../retro/types';
import { SWIM_FLOOR } from './ground/height';
import { islandGround } from './ground/island';
import { STOPS } from './ground/stops';
import { standDown } from './useStandDown';
import { WHIRLPOOL } from './whirlpool';

const me = 'me' as PlayerId;
const other = 'other' as PlayerId;

interface Case {
  carried: object[];
  riders: [PlayerId, PlayerId][];
  y: number;
  phase: Phase;
  at: Point;
  to: Point | null;
}

function roomWith({ carried = [], riders = [], y = 5, phase = 'context', at = { x: -47, z: 63 }, to = null }: Partial<Case>) {
  const retro = { view: () => ({ phase }), toys: { get: () => ({ carried, riders: new Map(riders) }) }, dropToy: vi.fn(), setDownPlayer: vi.fn(), struggle: vi.fn() };
  const room = {
    getView: () => ({ you: me, status: 'open', retro }),
    localPose: () => ({ ...at, y, ry: 1, moving: true }),
    sendPose: vi.fn(),
    setBusy: vi.fn(),
  };
  standDown(room as unknown as RoomClient, 0, to);
  return { room, retro };
}

test('a body left in the air stands on the ground, busy', () => {
  const { room, retro } = roomWith({});
  expect(room.setBusy).toHaveBeenCalledWith(true);
  expect(room.sendPose).toHaveBeenCalledWith({ x: -47, y: islandGround.heightAt(-47, 63), z: 63, ry: 1, moving: false }, 0);
  expect(retro.dropToy).not.toHaveBeenCalled();
});

test('it lets go of the toy it holds and the player it carries', () => {
  const { retro } = roomWith({ carried: [{ at: 'held', holder: me, toy: { kind: 'ball', id: 'ball' } }], riders: [[other, me]] });
  expect(retro.dropToy).toHaveBeenCalledOnce();
  expect(retro.setDownPlayer).toHaveBeenCalledWith(other);
});

test('carried, it gets off first and moves nothing until it has', () => {
  const { room, retro } = roomWith({ riders: [[me, other]] });
  expect(retro.struggle).toHaveBeenCalledOnce();
  expect(room.sendPose).not.toHaveBeenCalled();
});

test('a swimmer stays at the surface while the sea is open', () => {
  const at = { x: WHIRLPOOL.x, z: WHIRLPOOL.z };
  expect(roomWith({ at, phase: 'actions' }).room.sendPose).toHaveBeenCalledWith(expect.objectContaining({ ...at, y: SWIM_FLOOR }), 0);
});

test('a gather moves it in one pose, at the height of the new ground, even mid-ride', () => {
  const { room } = roomWith({ to: STOPS.summit, riders: [[me, other]] });
  expect(room.sendPose).toHaveBeenCalledOnce();
  expect(room.sendPose).toHaveBeenCalledWith(expect.objectContaining({ x: STOPS.summit.x, y: islandGround.heightAt(STOPS.summit.x, STOPS.summit.z), z: STOPS.summit.z }), 0);
});
