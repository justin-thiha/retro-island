import { describe, expect, test } from 'vitest';
import { rejectionText } from './rejections';

describe('rejectionText', () => {
  test('a refused reveal explains the batch rule and the way round it', () => {
    expect(rejectionText({ code: 'batch-too-small' })).toBe(
      'A batch needs at least 3 cards from 2 people.',
    );
  });

  test('reasons that carry detail name it', () => {
    expect(rejectionText({ code: 'wrong-phase', opensIn: ['cluster', 'vote'] })).toBe(
      'That opens in Cluster and clarify and Vote and discuss.',
    );
  });
});
