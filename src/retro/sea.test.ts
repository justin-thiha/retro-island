import { expect, test } from 'vitest';
import { seaFor } from './sea';
import { PHASES } from './types';

test('the sea opens at the summit phases and stays shut before them', () => {
  expect(Object.fromEntries(PHASES.map((p) => [p, seaFor(p)]))).toEqual({
    context: 'closed',
    review: 'closed',
    gather: 'closed',
    cluster: 'closed',
    vote: 'closed',
    actions: 'open',
    done: 'open',
  });
});
