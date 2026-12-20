import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SETUP_COPY, SHOWN_STEPS } from './copy';

const SPEC = join(import.meta.dirname, '../../../art/facilitator/spec.json');

// No skip: a moved or missing spec fails here instead of passing with nothing checked.
describe('setup copy matches art/facilitator/spec.json', () => {
  const spec = JSON.parse(readFileSync(SPEC, 'utf8'));

  test.each(['heading', 'foot', 'start', 'waiting'] as const)('%s', (key) => {
    expect(SETUP_COPY[key]).toBe(spec.setup[key]);
  });

  test('steps, with Extras held back for T67', () => {
    expect(SETUP_COPY.steps).toEqual(spec.setup.steps);
    expect(SHOWN_STEPS).toEqual(spec.setup.steps.filter((s: string) => s !== 'Extras'));
  });

  test('the replace confirm', () => {
    expect(SETUP_COPY.replaceSignposts).toEqual(spec.confirm.replaceSignposts);
  });
});

describe('setup copy', () => {
  test('carries no long or medium dash', () => {
    expect(JSON.stringify(SETUP_COPY)).not.toMatch(/[‒-―]/);
  });
});
