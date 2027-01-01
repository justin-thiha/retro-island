import type { Options } from 'canvas-confetti';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const reset = vi.fn();
const fire = Object.assign(vi.fn(async (_: Options) => {}), { reset });
const create = vi.fn(() => fire);
const fetched = vi.fn();
const mockCannon = () =>
  vi.doMock('canvas-confetti', () => {
    fetched();
    return { default: { create } };
  });

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubGlobal('window', { innerWidth: 640 });
  mockCannon();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

async function setUp(state: { choice: 'auto' | 'high' | 'low'; step?: 0 | 1; reduceMotion?: boolean }) {
  const { useClientStore } = await import('../app/clientStore');
  useClientStore.setState((s) => ({ choice: state.choice, step: state.step ?? 0, settings: { ...s.settings, reduceMotion: state.reduceMotion ?? false } }));
  return import('./confetti');
}

test('nothing is fetched on Low or under reduced motion', async () => {
  await (await setUp({ choice: 'low' })).boardConfetti();
  await (await setUp({ choice: 'high', reduceMotion: true })).boardConfetti();
  expect(fetched).not.toHaveBeenCalled();
});

test('High fires every flake and Medium half, from one cannon, a burst from each lower corner', async () => {
  const { boardConfetti } = await setUp({ choice: 'high' });
  await boardConfetti();
  await setUp({ choice: 'auto', step: 1 });
  await boardConfetti();
  expect(fire.mock.calls.map(([o]) => [o.particleCount, o.angle, o.origin])).toEqual([
    [45, 62, { x: 0, y: 0.95 }],
    [45, 118, { x: 1, y: 0.95 }],
    [23, 62, { x: 0, y: 0.95 }],
    [23, 118, { x: 1, y: 0.95 }],
  ]);
  expect(create).toHaveBeenCalledTimes(1);
});

test('speed, gravity and size follow the page\'s width, down to a floor, and nothing else does', async () => {
  const { bursts } = await import('./confettiCannon');
  const sized = (width: number) => {
    const { startVelocity, gravity, scalar, ...rest } = bursts(width, 1)[0]!;
    return { scaled: [startVelocity!, gravity!, scalar!], rest };
  };
  const tuned = sized(640);
  expect(tuned.scaled).toEqual([23.8, 0.665, 1.15]);
  expect(sized(1280).scaled).toEqual(tuned.scaled.map((x) => x * 2));
  expect(sized(320).scaled).toEqual(tuned.scaled.map((x) => x * 0.6));
  expect(sized(1280).rest).toEqual(tuned.rest);
});

test('a stop clears what is flying, and a burst still downloading never fires', async () => {
  const { boardConfetti, stopBoardConfetti } = await setUp({ choice: 'high' });
  const pending = boardConfetti();
  stopBoardConfetti();
  await pending;
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(fire).not.toHaveBeenCalled();

  await boardConfetti();
  expect(fire).toHaveBeenCalledTimes(2);
  stopBoardConfetti();
  expect(reset).toHaveBeenCalledTimes(1);
});

test('confetti is gone within 3 seconds however slowly it is drawn, counted from the last burst', async () => {
  const { boardConfetti, stopBoardConfetti } = await setUp({ choice: 'high' });
  await boardConfetti();
  vi.advanceTimersByTime(2000);
  await boardConfetti();
  vi.advanceTimersByTime(2600);
  expect(reset).not.toHaveBeenCalled();
  vi.advanceTimersByTime(399);
  expect(reset).toHaveBeenCalledTimes(1);

  await boardConfetti();
  stopBoardConfetti();
  expect(reset).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(5000);
  expect(reset).toHaveBeenCalledTimes(2);
});

test('a file that is gone after a deploy is no error, and the next burst asks again', async () => {
  vi.doMock('./confettiCannon', () => {
    throw new Error('Failed to fetch dynamically imported module');
  });
  const { boardConfetti } = await setUp({ choice: 'high' });
  await expect(boardConfetti()).resolves.toBeUndefined();
  expect(fire).not.toHaveBeenCalled();

  vi.doUnmock('./confettiCannon');
  await boardConfetti();
  expect(fire).toHaveBeenCalledTimes(2);
});
