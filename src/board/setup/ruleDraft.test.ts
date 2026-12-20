import { describe, expect, it } from 'vitest';
import { withRule } from './ruleDraft';

const draft = { pebbles: '3', maxOnOneTheme: '3', topics: '3', topicMinutes: '6' };

describe('withRule', () => {
  it('keeps an uncapped room uncapped when the pebble count changes', () => {
    expect(withRule(draft, 'pebbles', '5')).toEqual({ ...draft, pebbles: '5', maxOnOneTheme: '5' });
  });

  it('keeps a cap the facilitator chose', () => {
    expect(withRule({ ...draft, maxOnOneTheme: '2' }, 'pebbles', '5')).toEqual({ ...draft, pebbles: '5', maxOnOneTheme: '2' });
  });

  it('changes only the field typed in otherwise', () => {
    expect(withRule(draft, 'topics', '4')).toEqual({ ...draft, topics: '4' });
  });
});
