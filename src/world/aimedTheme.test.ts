import { describe, expect, test } from 'vitest';
import { project } from '../retro/project';
import { A, F, as, clustered, goTo, play, testCtx } from '../retro/testkit';
import type { ThemeId } from '../retro/types';
import { aimedTheme, votePrompt, voteTarget } from './aimedTheme';

function voting() {
  const ctx = testCtx();
  const { s: c, t1, t2 } = clustered(ctx);
  const s = goTo(c, ctx, 'vote');
  const card = s.revealed.find((r) => r.theme === t2)!.id;
  return { ctx, s, t1, t2, card };
}

const at = (kind: 'tower' | 'card' | 'probe', id: string) => ({ kind, id, distance: 2 });

describe('aimedTheme', () => {
  test('a tower names its theme, a themed card names its theme, anything else none', () => {
    const { s, t1, t2, card } = voting();
    const v = project(s, A);
    expect(aimedTheme(at('tower', t1), v)).toBe(t1);
    expect(aimedTheme(at('card', card), v)).toBe(t2);
    expect(aimedTheme(at('tower', 'gone'), v)).toBeNull();
    expect(aimedTheme(at('probe', t1), v)).toBeNull();
    expect(aimedTheme(null, v)).toBeNull();
  });

  test('a loose card names no theme', () => {
    const { ctx, s: v, card } = voting();
    const s = play(goTo(v, ctx, 'cluster'), ctx, [as(A), { type: 'card/assign', card, theme: null }]);
    expect(aimedTheme(at('card', card), project(s, A))).toBeNull();
  });
});

describe('voteTarget and the prompt', () => {
  test('votes only while voting is open in the vote phase', () => {
    const { ctx, s, t1 } = voting();
    expect(voteTarget(at('tower', t1), project(s, A))).toBe(t1);
    expect(voteTarget(at('tower', t1), project(goTo(s, ctx, 'cluster'), A))).toBeNull();
    expect(voteTarget(at('tower', t1), project(play(s, ctx, [as(F), { type: 'voting/close' }]), A))).toBeNull();
  });

  test('says how many pebbles are left, and how to take one back when none are', () => {
    const { ctx, s, t1 } = voting();
    expect(votePrompt(project(s, A), t1)).toBe('E: drop a pebble on First (3 left). Q: take one back');
    const cast = [as(A), { type: 'vote/cast', theme: t1 as ThemeId }] as const;
    const spent = play(s, ctx, cast, cast, cast);
    expect(votePrompt(project(spent, A), t1)).toBe('All your pebbles are down. Q: take one back from First');
  });
});
