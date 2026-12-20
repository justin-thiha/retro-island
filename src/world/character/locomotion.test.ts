import { describe, expect, it } from 'vitest';
import { RUN_SPEED, WALK_SPEED } from '../player/controller';
import { locomotion, trackRemote, type RemoteTracker } from './locomotion';

describe('locomotion', () => {
  it('lets airborne win, then running while moving, then moving', () => {
    expect(locomotion({ moving: true, running: true, airborne: true })).toBe('jump');
    expect(locomotion({ moving: false, running: false, airborne: true })).toBe('jump');
    expect(locomotion({ moving: true, running: true, airborne: false })).toBe('run');
    expect(locomotion({ moving: false, running: true, airborne: false })).toBe('idle');
    expect(locomotion({ moving: true, running: false, airborne: false })).toBe('walk');
    expect(locomotion({ moving: false, running: false, airborne: false })).toBe('idle');
  });
});

function glide(speed: number, seconds: number, from: RemoteTracker | null = null, y = 0) {
  const dt = 1 / 60;
  let t = from;
  let x = from?.x ?? 0;
  for (let i = 0; i < seconds / dt; i++) {
    x += speed * dt;
    t = trackRemote(t, { x, y, z: 0, moving: speed > 0, groundY: 0 }, dt);
  }
  return t!;
}

describe('remote motion', () => {
  it('reads walk speed as walking and run speed as running', () => {
    expect(locomotion(glide(WALK_SPEED, 1).motion)).toBe('walk');
    expect(locomotion(glide(RUN_SPEED, 1).motion)).toBe('run');
  });

  it('does not flicker between walk and run around the threshold', () => {
    const dt = 1 / 60;
    let t = glide(RUN_SPEED, 1);
    let x = t.x;
    const seen = new Set<boolean>();
    for (let i = 0; i < 120; i++) {
      x += (15 + (i % 2 ? 0.8 : -0.8)) * dt;
      t = trackRemote(t, { x, y: 0, z: 0, moving: true, groundY: 0 }, dt);
      seen.add(t.motion.running);
    }
    expect([...seen]).toEqual([true]);
  });

  it('settles from running to walking when the player slows', () => {
    expect(locomotion(glide(WALK_SPEED, 1, glide(RUN_SPEED, 1)).motion)).toBe('walk');
  });

  it('is airborne only when clearly above the ground', () => {
    expect(trackRemote(null, { x: 0, y: 0.05, z: 0, moving: true, groundY: 0 }, 1 / 60).motion.airborne).toBe(false);
    expect(trackRemote(null, { x: 0, y: 0.6, z: 0, moving: true, groundY: 0 }, 1 / 60).motion.airborne).toBe(true);
  });

  it('stands still when the wire says it stopped', () => {
    const stopped = trackRemote(glide(WALK_SPEED, 1), { x: 11, y: 0, z: 0, moving: false, groundY: 0 }, 1 / 60);
    expect(locomotion(stopped.motion)).toBe('idle');
  });
});
