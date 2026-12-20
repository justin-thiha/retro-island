import { describe, expect, test } from 'vitest';
import { rejectionText } from './rejections';

describe('rejectionText', () => {
  test('a refused reveal explains the batch rule and the way round it', () => {
    expect(rejectionText({ code: 'batch-too-small' })).toBe(
      'A batch needs at least 3 cards from 2 people. Use Reveal anyway to force it.',
    );
  });

  test('reasons that carry detail name it', () => {
    expect(rejectionText({ code: 'wrong-phase', opensIn: ['cluster', 'vote'] })).toBe(
      'That opens in Cluster and clarify and Vote and discuss.',
    );
    expect(rejectionText({ code: 'not-plantable', missing: ['owner', 'due'] })).toBe(
      'A flag needs an owner and a date before it can be planted.',
    );
    expect(rejectionText({ code: 'not-finishable', blockers: [{ action: 'a' as never, missing: [] }] })).toContain('1 flag is still a draft');
  });
});
