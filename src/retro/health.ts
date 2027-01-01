// The team health check (T83): a few statements everyone scores 1 to 5 at the campfire. This file
// holds what a valid set of statements is; rules.ts takes the answers and project.ts adds them up.

import { oneLine } from './export';

/** A check has this many statements, or none when it is off. */
export const HEALTH_STATEMENTS = { min: 5, max: 7 } as const;
/** Code points. Two lines on the board and in the notes. */
export const STATEMENT_MAX = 80;

/** Generic statements to pick from at setup (D1). The first `min` are what switching the check on starts with. */
export const HEALTH_BANK: readonly string[] = [
  'We release with confidence',
  'We have fun',
  'We help each other when someone is stuck',
  'We know why our work matters',
  'We can say what we really think',
  'Our work is easy to change later',
  'We finish what we start',
  'We learn something new most weeks',
  'We have what we need to do our work',
  'We decide how we do our work',
  'We know what to do next',
  'Our meetings are worth the time',
  'The way we work helps more than it gets in the way',
  'We work at a pace we can keep up',
];

/** The statements as the room stores them, each on one line, or null when they are no valid check. An empty list is the check switched off. */
export function parseStatements(raw: readonly string[]): readonly string[] | null {
  const { min, max } = HEALTH_STATEMENTS;
  const texts = raw.map(oneLine);
  if (texts.length !== 0 && (texts.length < min || texts.length > max)) return null;
  if (texts.some((t) => t === '' || [...t].length > STATEMENT_MAX)) return null;
  // Next retro matches last retro's totals by text, so no two may read the same.
  return new Set(texts.map((t) => t.toLowerCase())).size === texts.length ? texts : null;
}
