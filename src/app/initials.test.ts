import { expect, test } from 'vitest';
import { FALLBACK_INITIALS, initialsFromName, parseInitials } from '../retro/rules';
import { suggestInitials } from './initials';

test('suggests one letter per word, up to three, or two letters of a single word', () => {
  expect(suggestInitials('Ana Maria Lopez')).toBe('AML');
  expect(suggestInitials('Ana Maria Lopez Diaz')).toBe('AML');
  expect(suggestInitials('jo marsh')).toBe('JM');
  expect(suggestInitials('ana')).toBe('AN');
  expect(suggestInitials('  Zoë-Rae ')).toBe('ZR');
});

test('suggests nothing when no two letters or digits are available', () => {
  expect(suggestInitials('')).toBe('');
  expect(suggestInitials('A')).toBe('');
  expect(suggestInitials('!!!')).toBe('');
});

test('every non-empty suggestion passes the reducer parser', () => {
  for (const name of ['Ana Maria Lopez', 'ana', 'Élodie', '李 小龙', 'R2 D2', 'x y']) {
    const s = suggestInitials(name);
    expect(s, name).not.toBe('');
    expect(parseInitials(s), name).toBe(s);
  }
});

test('a name with no usable initials falls back to a placeholder that parses', () => {
  expect(initialsFromName('Jo Marsh')).toBe('JM');
  expect(initialsFromName('A')).toBe(FALLBACK_INITIALS);
  expect(initialsFromName('!!!')).toBe(FALLBACK_INITIALS);
  expect(parseInitials(FALLBACK_INITIALS)).toBe(FALLBACK_INITIALS);
});
