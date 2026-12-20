import { expect, test } from 'vitest';
import { PHASES } from '../retro/types';
import { PHASE_INFO } from './phases';

test.each(PHASES)('%s has a label and a goal with no em-dash', (phase) => {
  const { label, goal } = PHASE_INFO[phase];
  for (const text of [label, goal]) {
    expect(text.trim()).not.toBe('');
    expect(text).not.toContain('\u2014');
  }
});

test('labels are distinct so the strip can tell phases apart', () => {
  expect(new Set(PHASES.map((p) => PHASE_INFO[p].label)).size).toBe(PHASES.length);
});
