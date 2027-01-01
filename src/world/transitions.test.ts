import { expect, test } from 'vitest';
import { PHASES } from '../retro/types';
import { transition } from './transitions';

const COVERS = { vote: 'vote', done: 'finish' } as Record<string, string>;
const startedAt = 1000;

test('once the retro has started, a change has a cover into vote and the finish, and a banner naming any other phase', () => {
  for (const from of PHASES) {
    for (const to of PHASES) {
      const mask = COVERS[to];
      const expected = from === to ? null : mask ? { kind: 'cover', mask } : { kind: 'banner', phase: to };
      expect(transition({ phase: from, startedAt }, { phase: to, startedAt }), `${from} to ${to}`).toEqual(expected);
    }
  }
});

test('the first step away from the campfire, which starts the retro, has the flame cover', () => {
  expect(transition({ phase: 'context', startedAt: null }, { phase: 'review', startedAt })).toEqual({ kind: 'cover', mask: 'context' });
});

test('the first view has none, whatever phase it joins in', () => {
  for (const phase of PHASES) expect(transition(null, { phase, startedAt })).toBeNull();
});
