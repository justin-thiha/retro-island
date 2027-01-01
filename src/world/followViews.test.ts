import { expect, test } from 'vitest';
import { project } from '../retro/project';
import { A, goTo, room, testCtx } from '../retro/testkit';
import { fakeRoom } from './fakeRoom';
import { followViews } from './followViews';

test('every change of view is told once, and a welcome starts over', () => {
  const ctx = testCtx();
  const start = room(ctx);
  const at = (phase: Parameters<typeof goTo>[2]) => project(goTo(start, ctx, phase), A);
  const server = fakeRoom();
  const seen: string[] = [];
  const stop = followViews(server.client, (prev, next) => seen.push(`${prev.phase} to ${next.phase}`));

  server.welcome();
  server.receive(at('context'));
  expect(seen, 'on joining').toEqual([]);
  server.receive(at('review'));
  server.rosterChange();
  server.receive(at('gather'));
  expect(seen).toEqual(['context to review', 'review to gather']);

  server.welcome();
  server.receive(at('vote'));
  expect(seen, 'on reconnecting').toHaveLength(2);
  server.receive(at('actions'));
  expect(seen.at(-1)).toBe('vote to actions');

  stop();
  server.receive(at('done'));
  expect(seen).toHaveLength(3);
});
