// A room under a format: setting it, writing in its columns, and what each viewer is told (T82).
import { describe, expect, test } from 'vitest';
import { FORMATS, formatOf, type ColumnId, type FormatId } from './formats';
import { project } from './project';
import { LIMITS } from './rules';
import { A, B, C, EVERYONE, F, add, as, attempt, goTo, outcome, play, room, testCtx, tick } from './testkit';
import type { RetroState } from './types';

const set = (format: FormatId) => [as(F), { type: 'format/set', format }] as const;
const idsOf = (format: FormatId): ColumnId[] => FORMATS[format].columns.map((c) => c.id);
const everyView = (s: RetroState) => EVERYONE.map((v) => project(s, v));

describe.each(['classic', 'starfish'] as const)('a %s room', (format) => {
  const columns = idsOf(format);
  /** Ana writes in every column, Ben in the first; the pending counts have caught up. */
  function written() {
    const ctx = testCtx(5);
    const s = goTo(play(room(ctx), ctx, set(format)), ctx, 'gather');
    return { ctx, s: play(s, ctx, ...columns.map((c) => add(A, `ana ${c}`, c)), add(B, 'ben first', columns[0]), tick) };
  }

  test('every view carries the columns, and a pending count for each', () => {
    const { s } = written();
    for (const v of everyView(s)) {
      expect(v.format).toEqual(formatOf(format));
      expect(Object.keys(v.pending)).toEqual(columns);
    }
    expect(Object.values(project(s, A).pending)).toEqual(columns.map((_, i) => (i === 0 ? 1 : 0)));
    expect(Object.values(project(s, C).pending)).toEqual(columns.map((_, i) => (i === 0 ? 2 : 1)));
  });

  test('cards land in their columns and keep them through the reveal', () => {
    const { ctx, s } = written();
    const revealed = play(s, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    const { cards, pending } = project(revealed, C);
    expect(Object.fromEntries(cards.map((c) => [c.text, c.column]))).toEqual({ ...Object.fromEntries(columns.map((c) => [`ana ${c}`, c])), 'ben first': columns[0] });
    expect(Object.values(pending)).toEqual(columns.map(() => 0));
  });

  test('another player\'s text reaches nobody before the reveal', () => {
    const { s } = written();
    for (const viewer of EVERYONE) {
      const view = JSON.stringify(project(s, viewer));
      expect(view.includes('ana '), viewer).toBe(viewer === A);
      expect(view.includes('ben '), viewer).toBe(viewer === B);
    }
  });

  test('a card in another format\'s column is refused', () => {
    const { ctx, s } = written();
    expect(outcome(attempt(s, ctx, ...add(A, 'x', 'wind')))).toBe('no-such-column');
  });
});

describe('format/set', () => {
  test('the facilitator changes it freely before the gather; nobody else can', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, set('starfish'));
    expect(outcome(attempt(s, ctx, as(A), { type: 'format/set', format: 'classic' }))).toBe('not-facilitator');
    s = play(goTo(s, ctx, 'review'), ctx, set('sailboat'));
    expect(project(s, A).format).toEqual(formatOf('sailboat'));
  });

  test('in the gather the answer is the same whether or not anyone has written', () => {
    const ctx = testCtx();
    const quiet = goTo(room(ctx), ctx, 'gather');
    const writing = play(quiet, ctx, add(A, 'x'));
    expect(attempt(quiet, ctx, ...set('starfish'))).toEqual(attempt(writing, ctx, ...set('starfish')));
    expect(outcome(attempt(quiet, ctx, ...set('starfish')))).toBe('wrong-phase');
  });

  test('stepping back does not unlock it while a draft or a revealed card exists', () => {
    const ctx = testCtx();
    const draft = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'x'));
    expect(outcome(attempt(goTo(draft, ctx, 'context'), ctx, ...set('starfish')))).toBe('format-locked');
    const revealed = play(draft, ctx, [as(F), { type: 'cards/reveal', force: true }]);
    expect(outcome(attempt(goTo(revealed, ctx, 'review'), ctx, ...set('starfish')))).toBe('format-locked');
  });

  test('a draft deleted since the last refresh keeps it locked until the counts catch up', () => {
    const ctx = testCtx();
    let s = play(goTo(play(room(ctx), ctx, set('startStopContinue')), ctx, 'gather'), ctx, add(A, 'x', 'stop'), tick);
    s = play(s, ctx, [as(A), { type: 'card/delete', card: { kind: 'draft', id: s.drafts[0]!.id } }]);
    expect(project(s, B).pending.stop).toBe(1);
    s = goTo(s, ctx, 'context');
    expect(project(s, F).formatOpen).toBe(false);
    expect(outcome(attempt(s, ctx, ...set('starfish')))).toBe('format-locked');
    ctx.now += LIMITS.pendingStepMs;
    s = play(s, ctx, tick, set('starfish'));
    expect(project(s, B).pending).toEqual({ keep: 0, more: 0, less: 0, stop: 0, start: 0 });
  });
});

describe('formatOpen', () => {
  const opens = (s: RetroState) => new Set(everyView(s).map((v) => v.formatOpen));

  test('is open before the gather and closed from it on', () => {
    const ctx = testCtx();
    for (const [phase, open] of [['context', true], ['review', true], ['gather', false], ['cluster', false], ['done', false]] as const) {
      expect(opens(goTo(room(ctx), ctx, phase)), phase).toEqual(new Set([open]));
    }
  });

  test('a draft closes it for everyone at the next refresh, never at once', () => {
    const ctx = testCtx();
    let s = play(goTo(room(ctx), ctx, 'gather'), ctx, tick);
    s = goTo(play(s, ctx, add(A, 'x')), ctx, 'context');
    expect(opens(s)).toEqual(new Set([true]));
    ctx.now += 30_000;
    expect(opens(play(s, ctx, tick))).toEqual(new Set([false]));
  });

  test('a revealed card closes it', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'x'), [as(F), { type: 'cards/reveal', force: true }]);
    expect(opens(goTo(s, ctx, 'review'))).toEqual(new Set([false]));
  });
});
