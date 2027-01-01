import { describe, expect, test } from 'vitest';
import { HEALTH_BANK } from '../retro/health';
import { project } from '../retro/project';
import { A, add, as, B, C, EVERYONE, F, goTo, play, room, testCtx } from '../retro/testkit';
import { ANONYMITY, authorsLine } from './anonymity';

const says = (id: string) => ANONYMITY.find((a) => a.id === id)!.text;

test('the copy holds no em-dash', () => {
  for (const a of ANONYMITY) expect(`${a.title} ${a.text}`).not.toMatch(/\u2014/);
});

// Each claim beside the view the room really sends, so a rule cannot change under the copy.
describe('the copy matches the projection', () => {
  test('only the writer reads a card before its reveal, the facilitator included', () => {
    expect(says('text')).toContain('Not even the facilitator');
    expect(says('text')).toContain('at least 3 cards from at least 2 people');
    const ctx = testCtx(1);
    const s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'kept to ana'));
    for (const id of EVERYONE) expect(JSON.stringify(project(s, id)).includes('kept to ana')).toBe(id === A);
  });

  test('writing a card moves nobody else\'s count', () => {
    expect(says('counts')).toContain('every 30 seconds');
    const ctx = testCtx(1);
    const before = goTo(room(ctx), ctx, 'gather');
    expect(project(play(before, ctx, add(A, 'one')), F).pending).toEqual(project(before, F).pending);
  });

  test('Reveal authors covers later cards, and the panel says which side of it the retro is on', () => {
    expect(says('authors')).toContain('including cards revealed later');
    const ctx = testCtx(1);
    const reveal = [as(F), { type: 'cards/reveal', force: true }] as const;
    const hidden = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'one'), [...reveal]);
    expect(project(hidden, F).cards.some((c) => 'author' in c)).toBe(false);
    expect(authorsLine(project(hidden, B))).toContain('have not been revealed');
    const shown = play(hidden, ctx, [as(F), { type: 'authors/reveal' }], add(B, 'two'), [...reveal]);
    expect(project(shown, C).cards.map((c) => 'author' in c)).toEqual([true, true]);
    expect(authorsLine(project(shown, B))).toContain('have been revealed');
  });

  test.each([
    [2, [A, B], false],
    [3, [A, B, C], true],
  ] as const)('with %i answers to each, the totals show after the close only from three', (_, answered, shows) => {
    expect(says('answers')).toContain('3 or more');
    const ctx = testCtx(1);
    let s = play(room(ctx), ctx, [as(F), { type: 'health/set', statements: HEALTH_BANK.slice(0, 5) }]);
    const statement = s.health.statements[0]!.id;
    for (const p of answered) s = play(s, ctx, [as(p), { type: 'mood/log', mood: 2 }], [as(p), { type: 'health/score', statement, score: 4 }]);
    s = play(s, ctx, [as(F), { type: 'moods/close' }], [as(F), { type: 'health/close' }]);
    const { mood, health } = project(s, F);
    s = goTo(s, ctx, 'actions');
    for (const p of answered) s = play(s, ctx, [as(p), { type: 'rating/give', score: 4 }]);
    const { rating } = project(play(s, ctx, [as(F), { type: 'rating/close' }]), F);
    expect(mood).toMatchObject({ kind: 'closed', histogram: shows ? expect.any(Array) : null });
    expect(health).toMatchObject({ kind: 'closed', totals: { [statement]: shows ? { sum: 12, n: 3 } : null } });
    expect(rating).toMatchObject({ kind: 'closed', total: shows ? { sum: 12, n: 3 } : null });
  });

  test('pebble totals show after the close even when one person voted', () => {
    expect(says('pebbles')).toContain('however few people voted');
    const ctx = testCtx(1);
    let s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'one'), [as(F), { type: 'cards/reveal', force: true }]);
    s = play(goTo(s, ctx, 'cluster'), ctx, [as(F), { type: 'theme/create', name: 'T', cards: [s.revealed[0]!.id] }]);
    const theme = s.themes[0]!.id;
    s = play(goTo(s, ctx, 'vote'), ctx, [as(A), { type: 'vote/cast', theme }]);
    expect(project(s, F).votes).not.toHaveProperty('tallies');
    expect(project(play(s, ctx, [as(F), { type: 'voting/close' }]), F).votes).toMatchObject({ tallies: { [theme]: 1 } });
  });
});
