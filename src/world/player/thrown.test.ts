import { describe, expect, test } from 'vitest';
import { SnapshotBuffer, type MutablePose } from '../../net/interpolate';
import type { PlayerId } from '../../retro/types';
import { playerThrowVelocity, RIDE_HEIGHT, setDownVelocity, wriggleVelocity } from '../../toys/stack';
import type { Ground } from '../ground/ground';
import type { Vec3 } from '../vec3';
import { carriedAt, launch, spawnAt, step, type PlayerInput, type PlayerState } from './controller';
import { isThrow, landingPose, RemoteThrow } from './thrown';

const MOUNT = 'm' as PlayerId;
const RIDER = 'r' as PlayerId;
const look = (pitch: number): Vec3 => ({ x: Math.cos(pitch), y: Math.sin(pitch), z: 0 });
const flat: Ground = { heightAt: () => 0, isWater: () => false, colliders: [], trail: [{ x: 0, z: 0 }] };

const RELEASE = 1000;
const NET = 30;
const FRAME = 16;
/** The first frame 100 ms after the last pose. */
const SEND = 7 * FRAME;
type Keys = (ms: number) => Partial<PlayerInput>;
interface Ride {
  readonly v: Vec3;
  readonly depth?: number;
  readonly ground?: Ground;
  readonly sea?: 'open' | 'closed';
  readonly mount?: Keys;
  readonly rider?: Keys;
  /** The watcher draws nothing between these. */
  readonly hidden?: readonly [number, number];
  /** Everyone is moved to the ground here, by a gather. */
  readonly gather?: number;
  /** The rider is on the mount's head again from here. */
  readonly again?: number;
}

/**
 * One player let go at 1 s, as a third page draws it. The mount and the rider are the real controller on their own pages,
 * and the poses go through the server's snapshots and the real interpolation: sent every 112 ms and sampled every 100, each at its own phase.
 */
function seen({ v, depth = 1, ground = flat, sea = 'closed', mount: mountKeys = () => ({}), rider: riderKeys = () => ({}), hidden = [0, 0], gather = Infinity, again = Infinity }: Ride, [send, snap]: readonly [number, number]) {
  const keys = (k: Partial<PlayerInput>): PlayerInput => ({ forward: 0, right: 0, run: false, jump: false, yaw: 0, ...k });
  const over = ({ x, y, z }: Vec3): Vec3 => ({ x, y: y + depth * RIDE_HEIGHT, z });
  const [onRider, onWatcher] = [new SnapshotBuffer(), new SnapshotBuffer()];
  const [m, r]: MutablePose[] = [0, 1].map(() => ({ x: 0, y: 0, z: 0, ry: 0, moving: false })) as [MutablePose, MutablePose];
  const inbox: { at: number; read: () => void }[] = [];
  let mount: PlayerState = spawnAt(ground, 0, 0);
  let rider = carriedAt(over(mount.position));
  let sent = [mount.position, rider.position];
  const thrown = new RemoteThrow();
  let from = rider.position;
  let down: { ms: number; at: Vec3 } | null = null;
  const landings: { ms: number; at: Vec3 }[] = [];
  for (let ms = 0; ms < 6000; ms++) {
    for (const { read } of inbox.filter((i) => i.at === ms)) read();
    const rides = ms < RELEASE + NET || ms >= again;
    if (ms === RELEASE + NET) {
      rider = launch(rider, v);
      thrown.launched(from, v, ground, ms);
    }
    if (ms === gather) {
      thrown.cancel();
      rider = spawnAt(ground, 30, 0);
    }
    if (ms % FRAME === 0) {
      mount = step(mount, keys(mountKeys(ms)), ground, FRAME / 1000, sea, null);
      const was = rider.mode.kind;
      if (!rides) rider = step(rider, keys(riderKeys(ms)), ground, FRAME / 1000, sea, null);
      else if (onRider.sample(MOUNT, ms, m)) rider = carriedAt(over(m));
      if (!rides && was === 'flung' && !['flung', 'carried'].includes(rider.mode.kind)) down = { ms, at: rider.position };
    }
    if (ms % SEND === send) {
      const poses = [mount.position, rider.position];
      inbox.push({ at: ms + NET, read: () => (sent = poses) });
    }
    if (ms % 100 === snap) {
      const poses = sent.map((p, i) => ({ id: [MOUNT, RIDER][i]!, ...p, ry: 0, moving: true }));
      inbox.push({ at: ms + NET, read: () => [onRider, onWatcher].forEach((b) => b.push(ms, ms + NET, poses)) });
    }
    if (ms % FRAME !== FRAME / 2 || (ms > hidden[0] && ms < hidden[1])) continue;
    if (!onWatcher.sample(MOUNT, ms, m) || !onWatcher.sample(RIDER, ms, r)) continue;
    if (rides) {
      thrown.cancel();
      from = over(m);
    } else if (thrown.lands(r, ground, ms)) landings.push({ ms, at: { x: r.x, y: r.y, z: r.z } });
  }
  return { landings, down };
}

const PHASES = [0, 12, 25, 37, 50, 62, 75, 87].flatMap((a) => [0, 12, 25, 37, 50, 62, 75, 87].map((b) => [a, b] as const));
/** In how many of the phases the landing showed: never, once, or more. */
const shown = (ride: Ride) => PHASES.map((p) => seen(ride, p).landings.length).reduce<Record<string, number>>((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {});
const NEVER = { 0: PHASES.length };
const ONCE = { 1: PHASES.length };

const running: Keys = () => ({ forward: 1, run: true });
/** Running, and off the ground from 200 ms before the rider is let go until 500 ms after. */
const jumping: Keys = (ms) => ({ forward: 1, run: true, jump: ms >= 600 && ms < 632 });
const bouncing: Keys = (ms) => ({ forward: 1, run: true, jump: ms < 4000 });

// Hundreds of throws are simulated here, which a busy machine cannot do in the usual 5 seconds.
describe('another player coming down', { timeout: 30_000 }, () => {
  test.each([1.45, 0.7, 0, -0.7, -1.1, -1.4, -1.45])('a throw looking %f rad up shows once, close to where and when they came down', (pitch) => {
    for (const depth of [1, 2, 3])
      for (const mount of [undefined, running, jumping])
        for (const phases of PHASES) {
          const { landings, down } = seen({ v: playerThrowVelocity(look(pitch)), depth, mount }, phases);
          const what = `${phases} depth ${depth} ${mount?.name}`;
          expect(landings, what).toHaveLength(1);
          expect(landings[0]!.ms - down!.ms, what).toBeGreaterThan(0);
          expect(landings[0]!.ms - down!.ms, what).toBeLessThan(400);
          // At most as far as they fly between two poses.
          expect(Math.hypot(landings[0]!.at.x - down!.at.x, landings[0]!.at.z - down!.at.z), what).toBeLessThan(2);
        }
  });

  test.each([
    ['set down', setDownVelocity(Math.PI / 2)],
    ['hopping off', wriggleVelocity(Math.PI / 2)],
    ['let go with no push', { x: 0, y: 0, z: 0 }],
  ])('%s never shows, whatever the mount and the rider do', (_, v) => {
    for (const mount of [undefined, running, jumping, bouncing]) for (const rider of [undefined, running, bouncing, jumping]) expect(shown({ v, mount, rider }), `${mount?.name} ${rider?.name}`).toEqual(NEVER);
  });

  test.each([0.7, 0, -1.1, -1.45])('someone thrown at %f rad who jumps on as they land shows there, and not after the jump', (pitch) => {
    for (const rider of [bouncing, (ms: number) => ({ ...bouncing(ms), run: false })])
      for (const phases of PHASES) {
        const { landings, down } = seen({ v: playerThrowVelocity(look(pitch)), rider }, phases);
        expect(landings, `${phases}`).toHaveLength(1);
        expect(landings[0]!.ms - down!.ms, `${phases}`).toBeLessThan(400);
        expect(Math.hypot(landings[0]!.at.x - down!.at.x, landings[0]!.at.z - down!.at.z), `${phases}`).toBeLessThan(3);
      }
  });

  test('a page that draws nothing while they come down shows nothing later, not even at their next jump', () => {
    const v = playerThrowVelocity(look(0.2));
    const rider: Keys = (ms) => ({ jump: ms >= 4100 && ms < 4132 });
    for (const from of [900, 1100, 1300]) expect(shown({ v, hidden: [from, 4000], rider }), `hidden at ${from}`).toEqual(NEVER);
  });

  test('a body that skims the edge of a cliff shows where it comes down, not at the edge', () => {
    const cliff: Ground = { ...flat, heightAt: (x) => (x > 5 ? -8 : 0) };
    for (let pitch = -0.8; pitch < -0.3; pitch += 0.01) {
      const { landings, down } = seen({ v: playerThrowVelocity(look(pitch)), ground: cliff }, [0, 50]);
      expect(landings.map(({ at }) => at.x > 5), `${pitch}`).toEqual([down!.at.x > 5]);
    }
  });

  test('a gather or another mount in mid-air calls it off', () => {
    const v = playerThrowVelocity(look(0.7));
    expect(shown({ v })).toEqual(ONCE);
    expect(shown({ v, gather: 1400 })).toEqual(NEVER);
    expect(shown({ v, again: 1400 })).toEqual(NEVER);
  });

  test('a swimmer who was thrown into the open sea and comes ashore did not land there', () => {
    const shore: Ground = { ...flat, heightAt: (x) => (x > 3 && x < 24 ? -4 : 0), isWater: (x) => x > 3 && x < 24 };
    const v = playerThrowVelocity(look(0));
    const rider: Keys = () => ({ right: 1, run: true });
    for (const phases of PHASES) {
      const { landings, down } = seen({ v, ground: shore, sea: 'open', rider }, phases);
      expect(shore.isWater(down!.at.x, 0)).toBe(true);
      // What comes down in water shows nothing (LandingHold).
      expect(landings.filter(({ at }) => !shore.isWater(at.x, at.z)), `${phases}`).toEqual([]);
    }
  });
});

test("the player's own page tells a throw from a set-down and a hop by the launch", () => {
  for (const pitch of [-1.2, -0.5, 0, 0.7, 1.4]) expect(isThrow(playerThrowVelocity(look(pitch)))).toBe(true);
  for (const ry of [0, 1, 4]) expect([isThrow(setDownVelocity(ry)), isThrow(wriggleVelocity(ry))]).toEqual([false, false]);
});

describe('the body as it lands', () => {
  test.each([1000 / 120, 1000 / 60, 1000 / 30])('it is held for 60 to 100 ms with frames of %f ms, then comes back', (frame) => {
    const poses = Array.from({ length: 80 }, (_, i) => ({ ms: i * frame, pose: landingPose(i * frame, frame) }));
    const free = poses.find(({ pose }) => !pose?.tint)!;
    expect(free.ms).toBeGreaterThanOrEqual(60);
    expect(free.ms).toBeLessThanOrEqual(100.001);
    for (const { ms, pose } of poses) {
      if (ms < free.ms) expect(pose).toEqual({ tall: 0.62, tint: 0.6, back: 1 });
      else if (pose) expect(pose.tint).toBe(0);
    }
    const back = poses.filter(({ ms }) => ms >= free.ms).map(({ pose }) => pose?.back ?? 0);
    expect(back).toEqual([...back].sort((a, b) => b - a));
    expect(landingPose(400, frame)).toBeNull();
  });

  test('uneven frames do not stretch the hold past 100 ms', () => {
    // Frame lengths a page drew at 60 a second. Counting on another 15.7 ms, it held the body for 100.8.
    let ms = 0;
    let last = 15.8;
    for (const frame of [17.8, 16, 17, 16.9, 15.7, 17.4, 17.2]) {
      if (!landingPose(ms, last)?.tint) break;
      ms += frame;
      last = frame;
    }
    expect(ms).toBeGreaterThanOrEqual(60);
    expect(ms).toBeLessThanOrEqual(100);
  });

  test('a page too slow to hold it still shows it once', () => {
    expect(landingPose(0, 250)?.back).toBe(1);
    expect(landingPose(250, 250)).toBeNull();
  });
});
