import { describe, expect, test } from 'vitest';
import { COLLIDER_HEIGHT, type Collider, type Ground } from '../ground/ground';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import type { Vec3 } from '../vec3';
import {
  along,
  DEFAULT_DISTANCE,
  DEFAULT_PITCH,
  MAX_DISTANCE,
  MIN_DISTANCE,
  zoomOrbit,
  MAX_PITCH,
  MIN_PITCH,
  orbitDirection,
  startRig,
  stepRig,
  TERRAIN_MARGIN,
  type Orbit,
  type Rig,
} from './rig';

function settle(rig: Rig, feet: Vec3, ground: Ground, seconds: number, dt = 1 / 60) {
  let r = rig;
  let camera = along(r.target, orbitDirection(r.orbit), r.reach);
  for (let t = 0; t < seconds; t += dt) ({ rig: r, camera } = stepRig(r, feet, ground, dt));
  return { rig: r, camera };
}

function insideCollider(ground: Ground, p: Vec3): Collider | undefined {
  return ground.colliders.find(
    (c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r && p.y < ground.heightAt(c.x, c.z) + COLLIDER_HEIGHT,
  );
}

function firstClipOnSegment(ground: Ground, from: Vec3, to: Vec3): Vec3 | undefined {
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  for (let t = 0; t <= len; t += 0.05) {
    const p = along(from, { x: (to.x - from.x) / len, y: (to.y - from.y) / len, z: (to.z - from.z) / len }, t);
    if (p.y < ground.heightAt(p.x, p.z) || insideCollider(ground, p)) return p;
  }
  return undefined;
}

describe('camera clip on the island mountain', () => {
  const ground = islandGround;
  const spots = [
    { x: STOPS.ridge.x, z: STOPS.ridge.z },
    { x: STOPS.ridge.x + 6, z: STOPS.ridge.z + 6 },
    { x: 36, z: -33 },
    { x: STOPS.summit.x, z: STOPS.summit.z },
  ];
  const yaws = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
  const pitches = [MIN_PITCH, 0.2, 0.45, 0.8, MAX_PITCH];

  // 320 settled rigs against every trunk on the island take several seconds, and many
  // times that while parallel sessions load the machine.
  test('the camera never ends under the terrain or inside a collider, and its view line is clear', () => {
    let clipped = 0;
    let cases = 0;
    for (const spot of spots) {
      const feet = { x: spot.x, y: ground.heightAt(spot.x, spot.z), z: spot.z };
      for (const yaw of yaws) {
        for (const pitch of pitches) {
          const orbit: Orbit = { yaw, pitch, distance: MAX_DISTANCE };
          const { rig, camera } = settle(startRig(orbit, feet, ground), feet, ground, 0.5);
          cases++;
          if (rig.reach < MAX_DISTANCE - 1) clipped++;
          expect(camera.y).toBeGreaterThanOrEqual(ground.heightAt(camera.x, camera.z) + TERRAIN_MARGIN - 1e-9);
          expect(insideCollider(ground, camera)).toBeUndefined();
          expect(firstClipOnSegment(ground, rig.target, camera)).toBeUndefined();
        }
      }
    }
    expect(clipped / cases).toBeGreaterThan(0.1);
  }, 180_000);

  test('the camera stays clear while orbiting continuously into the mountain', () => {
    const feet = { x: STOPS.ridge.x, y: ground.heightAt(STOPS.ridge.x, STOPS.ridge.z), z: STOPS.ridge.z };
    let rig = startRig({ yaw: -Math.PI / 4, pitch: 0.38, distance: MAX_DISTANCE }, feet, ground);
    for (let i = 0; i < 240; i++) {
      rig = { ...rig, orbit: { ...rig.orbit, yaw: rig.orbit.yaw + 0.03, pitch: MIN_PITCH } };
      const next = stepRig(rig, feet, ground, 1 / 60);
      rig = next.rig;
      expect(firstClipOnSegment(ground, rig.target, next.camera)).toBeUndefined();
    }
    // Like the sweep above, 240 frames against every trunk (horizon islands included) outrun
    // the default budget while parallel sessions load the machine.
  }, 60_000);
});

describe('pull-in and ease-out', () => {
  const open: Ground = { heightAt: () => 0, isWater: () => false, colliders: [], trail: [{ x: 0, z: 0 }] };
  const boulder: Ground = { ...open, colliders: [{ x: 0, z: 10, r: 2 }] };
  const feet = { x: 0, y: 0, z: 0 };
  const behind: Orbit = { yaw: 0, pitch: MIN_PITCH, distance: 20 };

  test('a collider behind the player pulls the camera in on the same frame', () => {
    const free = settle(startRig(behind, feet, open), feet, open, 0.1);
    expect(free.rig.reach).toBeCloseTo(20, 6);
    const { rig, camera } = stepRig(free.rig, feet, boulder, 1 / 60);
    expect(rig.reach).toBeLessThan(8);
    expect(insideCollider(boulder, camera)).toBeUndefined();
    expect(Math.hypot(camera.x, camera.z - 10)).toBeGreaterThanOrEqual(2);
  });

  test('once the obstacle is gone the camera eases back out instead of jumping', () => {
    const blocked = settle(startRig(behind, feet, boulder), feet, boulder, 0.1);
    const oneFrame = stepRig(blocked.rig, feet, open, 1 / 60).rig.reach;
    expect(oneFrame).toBeGreaterThan(blocked.rig.reach);
    expect(oneFrame).toBeLessThan(blocked.rig.reach + 2);
    expect(settle(blocked.rig, feet, open, 3).rig.reach).toBeGreaterThan(19.5);
  });

  test('the target follows the player with damping', () => {
    const rig = startRig(behind, feet, open);
    const moved = { x: 10, y: 0, z: 0 };
    const once = stepRig(rig, moved, open, 1 / 60).rig.target.x;
    expect(once).toBeGreaterThan(0);
    expect(once).toBeLessThan(5);
    expect(settle(rig, moved, open, 2).rig.target.x).toBeCloseTo(10, 3);
  });
});

describe('orbit zoom', () => {
  test('scroll moves the distance by the same share near and far, inside the limits', () => {
    const near = zoomOrbit({ yaw: 0, pitch: DEFAULT_PITCH, distance: 4 }, 100).distance / 4;
    const far = zoomOrbit({ yaw: 0, pitch: DEFAULT_PITCH, distance: 16 }, 100).distance / 16;
    expect(near).toBeCloseTo(far, 9);
    expect(near).toBeGreaterThan(1);
    expect(zoomOrbit({ yaw: 0, pitch: 0.3, distance: DEFAULT_DISTANCE }, 1e5).distance).toBe(MAX_DISTANCE);
    expect(zoomOrbit({ yaw: 0, pitch: 0.3, distance: DEFAULT_DISTANCE }, -1e5).distance).toBe(MIN_DISTANCE);
  });

  test('the default distance sits inside the zoom range with room both ways', () => {
    expect(DEFAULT_DISTANCE / MIN_DISTANCE).toBeGreaterThan(2);
    expect(MAX_DISTANCE / DEFAULT_DISTANCE).toBeGreaterThan(2.5);
  });
});
