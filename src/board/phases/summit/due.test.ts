import { describe, expect, test } from 'vitest';
import { pastDue } from './due';

describe('pastDue', () => {
  const now = new Date(2026, 9, 16, 12).getTime();
  test('a date before today is past; today and later are not; empty is not', () => {
    expect(pastDue('2026-10-10', now)).toBe(true);
    expect(pastDue('2026-10-16', now)).toBe(false);
    expect(pastDue('2026-11-01', now)).toBe(false);
    expect(pastDue('', now)).toBe(false);
  });
});
