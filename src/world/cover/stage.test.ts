import { expect, test, vi } from 'vitest';
import fx from '../../../art/motion/fx.json';
import { covered, fadeAlpha, Stage } from './stage';

const { vote, teleport } = fx.covers;
const total = (c: typeof vote | typeof teleport) => c.inMs + c.holdMs + c.outMs;

test('every cover starts clear, hides the whole screen for its hold, and ends clear within its time', () => {
  for (const [id, c] of Object.entries(fx.covers)) {
    expect(covered(0, c), id).toBe(0);
    expect(covered(c.inMs / 2, c), id).toBeGreaterThan(0);
    expect(covered(c.inMs / 2, c), id).toBeLessThan(1);
    for (const ms of [c.inMs, c.inMs + c.holdMs / 2, c.inMs + c.holdMs]) expect(covered(ms, c), id).toBe(1);
    expect(covered(total(c) - 1, c), id).toBeLessThan(0.01);
    expect(covered(total(c), c), id).toBe(0);
    expect(covered(total(c) + 5000, c), id).toBe(0);
  }
});

test('the fade is clear at both ends and solid in the middle', () => {
  expect([0, 20, 40, 75, 110, 130, 150, 400].map(fadeAlpha)).toEqual([0, 0.5, 1, 1, 1, 0.5, 0, 0]);
});

test('the world changes once, at full cover', () => {
  const change = vi.fn();
  const stage = new Stage();
  expect(stage.phase('vote', false, 1000, change)).toBe(true);
  expect(stage.frame(1000 + vote.inMs - 1)).toMatchObject({ id: 'vote', leaving: false });
  expect(change).not.toHaveBeenCalled();
  expect(stage.frame(1000 + vote.inMs)).toMatchObject({ share: 1 });
  expect(stage.frame(1000 + vote.inMs + vote.holdMs + 10)).toMatchObject({ leaving: true });
  expect(stage.frame(1000 + total(vote))).toBeNull();
  expect(change).toHaveBeenCalledTimes(1);
});

test('a frame longer than a whole cover still shows it full, and changes behind it', () => {
  const change = vi.fn();
  const stage = new Stage();
  stage.phase('finish', false, 0, change);
  expect(stage.phase('vote', false, 8999, () => {})).toBe(false);
  expect(stage.frame(9000)).toMatchObject({ id: 'finish', share: 1 });
  expect(change).toHaveBeenCalledTimes(1);
  expect(stage.frame(9000 + total(fx.covers.finish))).toBeNull();
  expect(change).toHaveBeenCalledTimes(1);

  const faded = new Stage();
  faded.phase('vote', true, 0, () => {});
  faded.frame(900);
  faded.frame(1100);
  expect(faded.phase('finish', true, 1200, () => {})).toBe(false);
});

test('a phase that changes again during a cover, or within a second of a fade, gets none', () => {
  const stage = new Stage();
  const dropped = vi.fn();
  stage.phase('vote', false, 0, () => {});
  expect(stage.phase('finish', false, total(vote) - 1, dropped)).toBe(false);
  stage.frame(vote.inMs);
  expect(stage.phase('finish', false, total(vote), () => {})).toBe(true);

  const faded = new Stage();
  faded.phase('vote', true, 0, () => {});
  faded.frame(50);
  faded.frame(500);
  expect(faded.phase('finish', true, 999, dropped)).toBe(false);
  expect(faded.phase('finish', true, 1000, () => {})).toBe(true);
  expect(dropped).not.toHaveBeenCalled();
});

test('a gather jumps behind its own iris', () => {
  const jump = vi.fn();
  const stage = new Stage();
  stage.gather(false, 0, jump);
  expect(stage.frame(teleport.inMs - 1)).toMatchObject({ id: 'teleport' });
  expect(jump).not.toHaveBeenCalled();
  stage.frame(teleport.inMs);
  expect(jump).toHaveBeenCalledTimes(1);
});

test('a gather during a phase cover jumps behind that one while it can, and otherwise waits for an iris of its own', () => {
  const closing = vi.fn();
  const full = vi.fn();
  const late = vi.fn();
  const stage = new Stage();
  stage.phase('vote', false, 0, () => {});
  stage.gather(false, 100, closing);
  stage.frame(vote.inMs - 1);
  expect(closing).not.toHaveBeenCalled();
  stage.frame(vote.inMs);
  expect(closing).toHaveBeenCalledTimes(1);
  stage.gather(false, vote.inMs + 10, full);
  expect(full).toHaveBeenCalledTimes(1);

  stage.gather(false, vote.inMs + vote.holdMs + 50, late);
  expect(stage.frame(total(vote) - 1)).toMatchObject({ id: 'vote' });
  expect(stage.frame(total(vote))).toMatchObject({ id: 'teleport' });
  expect(late).not.toHaveBeenCalled();
  stage.frame(total(vote) + teleport.inMs);
  expect(late).toHaveBeenCalledTimes(1);
});

test('two gathers in a row never start two irises within a second, and the body ends at the last', () => {
  const at: string[] = [];
  const starts: number[] = [];
  const stage = new Stage();
  stage.gather(false, 0, () => at.push('first'));
  let playing = false;
  for (let t = 0; t < 4000; t += 10) {
    if (t === 600) stage.gather(false, t, () => at.push('second'));
    if (t === 700) stage.gather(false, t, () => at.push('third'));
    const now = stage.frame(t) !== null;
    if (now && !playing) starts.push(t);
    playing = now;
  }
  expect(at).toEqual(['first', 'third']);
  expect(starts).toEqual([0, 1000]);
});

test('a gather made with no cover cancels an earlier one, and a phase still changes', () => {
  const change = vi.fn();
  const old = vi.fn();
  const stage = new Stage();
  stage.phase('vote', false, 0, change);
  stage.gather(false, 100, old);
  stage.dropJump();
  stage.frame(vote.inMs);
  expect(change).toHaveBeenCalledTimes(1);
  expect(old).not.toHaveBeenCalled();
});

test('a new welcome forgets the cover and whatever it was hiding', () => {
  const change = vi.fn();
  const stage = new Stage();
  stage.gather(false, 0, change);
  stage.clear();
  expect(stage.frame(teleport.inMs)).toBeNull();
  expect(change).not.toHaveBeenCalled();
});
