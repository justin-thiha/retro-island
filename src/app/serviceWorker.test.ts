import { expect, test } from 'vitest';
import { mayActivate } from './serviceWorker';

test('a new version takes over outside a room or after an outdated refusal, never in a live room', () => {
  expect(mayActivate('outside')).toBe(true);
  expect(mayActivate('outdated')).toBe(true);
  expect(mayActivate('room')).toBe(false);
});
