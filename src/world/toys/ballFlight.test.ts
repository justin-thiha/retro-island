import { expect, test } from 'vitest';
import type { Carry } from '../../toys/model';
import { ballLands, hearOfBall } from './ballFlight';

const AT = { x: 4, y: 1, z: 2 };
const thrown = (thrownAt: number, { wet = false, vx = 5 } = {}): Carry => ({
  at: 'thrown',
  toy: { kind: 'ball', id: 'ball' },
  throw: { from: { x: 0, y: 1, z: 0 }, v: { x: vx, y: 6, z: 0 } },
  landing: { at: AT, ms: 800, wet },
  thrownAt,
});
const held = { at: 'held', toy: { kind: 'ball', id: 'ball' }, holder: 'p' } as Carry;

/** Every frame from `from` to `to`, and where it saw the ball come down. */
function frames(flight: ReturnType<typeof hearOfBall>, from: number, to: number, step = 16) {
  const landings = [];
  for (let now = from; now <= to; now += step) {
    const next = ballLands(flight, now);
    flight = next.flight;
    if (next.at) landings.push({ now, at: next.at });
  }
  return { flight, landings };
}

test('a ball lands once, on the first frame it is down', () => {
  const { flight, landings } = frames(hearOfBall(null, thrown(1000), 1050), 1050, 4000);
  expect(landings).toHaveLength(1);
  expect(landings[0]!.at).toEqual(AT);
  expect(landings[0]!.now - 1800).toBeLessThan(16);
  // The room repeats the throw with every toys frame, its age read a little differently.
  expect(frames(hearOfBall(flight, thrown(1007), 4000), 4000, 6000).landings).toEqual([]);
});

test('a repeat in the air does not lose the landing', () => {
  const flight = hearOfBall(hearOfBall(null, thrown(1000), 1050), thrown(1004), 1400);
  expect(frames(flight, 1400, 4000).landings).toHaveLength(1);
});

test('the next throw lands again, from the same spot or not', () => {
  const { flight } = frames(hearOfBall(null, thrown(1000), 1050), 1050, 4000);
  expect(frames(hearOfBall(hearOfBall(flight, held, 4000), thrown(5000), 5050), 5050, 8000).landings).toHaveLength(1);
  expect(frames(hearOfBall(flight, thrown(5000, { vx: 7 }), 5050), 5050, 8000).landings).toHaveLength(1);
});

test.each([
  ['a ball that comes down in the water', hearOfBall(null, thrown(1000, { wet: true }), 1050), 1050],
  ['one already down when the page first hears of it', hearOfBall(null, thrown(1000), 1900), 1900],
  ['one that came down while the page drew nothing', hearOfBall(null, thrown(1000), 1050), 2400],
  ['one grabbed in the air', hearOfBall(hearOfBall(null, thrown(1000), 1050), held, 1500), 1500],
  ['one that has gone home', hearOfBall(hearOfBall(null, thrown(1000), 1050), undefined, 1500), 1500],
])('no landing for %s', (_, flight, from) => {
  expect(frames(flight, from, from + 4000).landings).toEqual([]);
});
