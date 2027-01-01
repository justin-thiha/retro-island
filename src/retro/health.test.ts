import { describe, expect, test } from 'vitest';
import { HEALTH_BANK, HEALTH_STATEMENTS, parseStatements, STATEMENT_MAX } from './health';
import { formatNotes } from './notes';
import { formatPrevious, parseHealth, parsePrevious } from './previous';
import { project } from './project';
import { A, as, attempt, B, C, EVERYONE, F, goTo, outcome, play, room, testCtx } from './testkit';
import type { PlayerId, RetroState, Score, StatementId } from './types';

const FIVE = HEALTH_BANK.slice(0, 5);
const set = (statements: readonly string[]) => [as(F), { type: 'health/set', statements }] as const;
const close = [as(F), { type: 'health/close' }] as const;

/** At the campfire with five statements up. */
function open() {
  const ctx = testCtx();
  const s = play(room(ctx), ctx, set(FIVE));
  const ids = s.health.statements.map((x) => x.id);
  const score = (who: PlayerId, i: number, n: Score) => [as(who), { type: 'health/score', statement: ids[i]!, score: n }] as const;
  return { ctx, s, ids, score };
}

describe('the statements', () => {
  test('the bank holds valid statements, enough to fill a check and swap some', () => {
    expect(HEALTH_BANK.length).toBeGreaterThan(HEALTH_STATEMENTS.max);
    for (let i = 0; i + 5 <= HEALTH_BANK.length; i++) expect(parseStatements(HEALTH_BANK.slice(i, i + 5))).not.toBeNull();
    expect(new Set(HEALTH_BANK).size).toBe(HEALTH_BANK.length);
  });

  test('a check has none, or five to seven, each different, on one line and not too long', () => {
    const n = (count: number) => HEALTH_BANK.slice(0, count);
    expect([0, 1, 4, 5, 7, 8].map((count) => parseStatements(n(count)) !== null)).toEqual([true, false, false, true, true, false]);
    expect(parseStatements([...n(4), ' two\n lines '])).toEqual([...n(4), 'two lines']);
    expect(parseStatements([...n(4), '  '])).toBeNull();
    expect(parseStatements([...n(4), n(1)[0]!.toUpperCase()])).toBeNull();
    expect(parseStatements([...n(4), '😀'.repeat(STATEMENT_MAX)])).not.toBeNull();
    expect(parseStatements([...n(4), 'x'.repeat(STATEMENT_MAX + 1)])).toBeNull();
  });

  test('can be replaced or switched off until someone answers, and never after', () => {
    const { ctx, s, score } = open();
    expect(project(play(s, ctx, set([])), A).health).toEqual({ kind: 'off' });
    expect(play(s, ctx, set([...FIVE].reverse())).health.statements.map((x) => x.text)).toEqual([...FIVE].reverse());
    expect(outcome(attempt(s, ctx, ...set(FIVE.slice(1))))).toBe('invalid-statements');
    const answered = play(s, ctx, score(A, 0, 3));
    for (const next of [FIVE, []]) expect(outcome(attempt(answered, ctx, ...set(next)))).toBe('health-locked');
    expect(outcome(attempt(play(s, ctx, close), ctx, ...set([])))).toBe('health-locked');
  });
});

describe('scores', () => {
  test('a second score for a statement replaces the first and leaves the others alone', () => {
    const { ctx, s, ids, score } = open();
    const scored = play(s, ctx, score(A, 0, 2), score(A, 1, 4), score(A, 0, 5), score(B, 0, 4), score(C, 0, 3));
    expect(project(scored, A).health).toMatchObject({ kind: 'open', answered: 3, mine: { [ids[0]!]: 5, [ids[1]!]: 4 } });
    expect(project(play(scored, ctx, close), A).health).toEqual({
      kind: 'closed',
      statements: s.health.statements,
      totals: { [ids[0]!]: { sum: 12, n: 3 }, [ids[1]!]: null, [ids[2]!]: null, [ids[3]!]: null, [ids[4]!]: null },
      mine: { [ids[0]!]: 5, [ids[1]!]: 4 },
    });
  });

  test('a statement two people scored shows no total, and does not hide the rest', () => {
    const { ctx, s, ids, score } = open();
    const closed = play(s, ctx, ...[A, B, C].map((p) => score(p, 0, 4)), score(A, 1, 1), score(B, 1, 1), close);
    expect(project(closed, C).health).toMatchObject({ totals: { [ids[0]!]: { sum: 12, n: 3 }, [ids[1]!]: null } });
  });

  test('only a statement in the check takes a score', () => {
    const { ctx, s } = open();
    const at = (state: RetroState) => outcome(attempt(state, ctx, as(A), { type: 'health/score', statement: 'nope' as StatementId, score: 3 }));
    expect([at(s), at(room(ctx))]).toEqual(['no-such-statement', 'no-such-statement']);
  });
});

describe('the close', () => {
  test('is one-way: no later score, no reopening by going back, and a second close changes nothing', () => {
    const { ctx, s, score } = open();
    const closed = play(s, ctx, score(A, 0, 3), close);
    expect(outcome(attempt(closed, ctx, ...score(B, 0, 3)))).toBe('answers-closed');
    expect(play(closed, ctx, close).health).toEqual(closed.health);
    const back = goTo(goTo(closed, ctx, 'review'), ctx, 'context');
    expect(back.health).toEqual(closed.health);
    expect(outcome(attempt(back, ctx, ...score(B, 0, 3)))).toBe('answers-closed');
  });

  test('leaving the campfire closes an open check, and leaves one that is off to be set up later', () => {
    const { ctx, s, score } = open();
    expect(goTo(play(s, ctx, score(A, 0, 3)), ctx, 'review').health.closed).toBe(true);
    const back = goTo(goTo(room(ctx), ctx, 'review'), ctx, 'context');
    expect(project(play(back, ctx, close, set(FIVE)), F).health).toMatchObject({ kind: 'open', answered: 0 });
  });
});

describe('who can see a score (D5)', () => {
  const answered = (scores: readonly [Score, Score, Score], end: readonly (typeof close)[] = []) => {
    const { ctx, s, score } = open();
    return play(s, ctx, ...([A, B, C] as const).map((p, i) => score(p, 0, scores[i]!)), ...end);
  };

  test('while open, a score someone changes or adds alters nothing another viewer is sent', () => {
    const { ctx, s, score } = open();
    const one = play(s, ctx, score(A, 2, 1));
    const more = play(one, ctx, score(A, 2, 5), score(A, 0, 1), score(A, 4, 2));
    for (const viewer of [F, B, C]) expect(JSON.stringify(project(more, viewer))).toBe(JSON.stringify(project(one, viewer)));
  });

  test('the order people answered in never shows, in any view, byte for byte', () => {
    const { ctx, s, score } = open();
    const steps = [score(A, 0, 1), score(A, 3, 2), score(B, 1, 5), score(B, 0, 4), score(C, 0, 3)];
    for (const end of [[], [close]]) {
      const [first, last] = [steps, [...steps].reverse()].map((order) => play(s, ctx, ...order, ...end));
      for (const viewer of EVERYONE) expect(JSON.stringify(project(first!, viewer))).toBe(JSON.stringify(project(last!, viewer)));
    }
  });

  test('once closed, swapping who gave which score changes nothing for someone else', () => {
    expect(project(answered([1, 5, 2], [close]), F)).toEqual(project(answered([5, 2, 1], [close]), F));
  });

  test('no view names a player in the check, open or closed', () => {
    for (const s of [answered([1, 5, 2]), answered([1, 5, 2], [close])])
      for (const viewer of EVERYONE) for (const id of EVERYONE) expect(JSON.stringify(project(s, viewer).health)).not.toContain(id);
  });

  test('removing a player who answered leaves the count and the totals as they were', () => {
    for (const end of [[], [close]]) {
      const s = answered([1, 5, 2], end);
      const gone = play(s, testCtx(), [as(F), { type: 'player/remove', player: A }]);
      expect(project(gone, F).health).toEqual(project(s, F).health);
    }
  });
});

describe('the notes', () => {
  /** Five answers on the first statement, none on the last, a statement with a colon in it. */
  const closed = () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, set([...FIVE.slice(0, 4), 'Speed: 4.0 of 5 (12 from 3 answers)']));
    const ids = s.health.statements.map((x) => x.id);
    const by = (i: number, ...scores: Score[]) => scores.map((score, p) => [as(EVERYONE[p]!), { type: 'health/score', statement: ids[i]!, score }] as const);
    s = play(s, ctx, ...by(0, 4, 4, 5, 2), ...by(1, 1, 1), ...by(4, 5, 5, 4), close);
    return play(goTo(s, ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Cut deploys | to ten', plant: true }]);
  };
  const LINES = [
    `- ${FIVE[0]}: 3.8 of 5 (15 from 4 answers)`,
    `- ${FIVE[1]}: too few answers`,
    `- ${FIVE[2]}: too few answers`,
    `- ${FIVE[3]}: too few answers`,
    '- Speed: 4.0 of 5 (12 from 3 answers): 4.7 of 5 (14 from 3 answers)',
  ];
  const TOTALS = [
    { text: FIVE[0], total: { sum: 15, n: 4 } },
    { text: FIVE[1], total: 'too few' },
    { text: FIVE[2], total: 'too few' },
    { text: FIVE[3], total: 'too few' },
    { text: 'Speed: 4.0 of 5 (12 from 3 answers)', total: { sum: 14, n: 3 } },
  ];

  test('carry each total, and nothing while the check is open or off', () => {
    const notes = formatNotes(project(closed(), B), '', '2026-10-07');
    expect(notes).toContain(['## Health', '', ...LINES, '', '## Previous actions'].join('\n'));
    for (const s of [open().s, room(testCtx())]) expect(formatNotes(project(s, B), '', '2026-10-07')).not.toContain('## Health');
  });

  test('pasted whole into the next setup give back the totals and the actions, and nothing else', () => {
    const notes = formatNotes(project(closed(), B), 'A header | with a bar', '2026-10-07');
    for (const paste of [notes, notes.replaceAll('\n', '\r\n')]) {
      expect(parseHealth(paste)).toEqual(TOTALS);
      expect(parsePrevious(paste)).toEqual({ ok: true, value: [{ text: 'Cut deploys | to ten', ownerHint: 'the team', due: 'next retro', kind: 'action', waited: 0 }] });
    }
  });

  test('a part of the notes pastes too, under actions typed by hand', () => {
    const paste = ['Write the runbook | Ana', '', '## Health', '', ...LINES].join('\n');
    expect(parsePrevious(paste)).toEqual({ ok: true, value: [{ text: 'Write the runbook', ownerHint: 'Ana', due: '' }] });
    expect(parseHealth(paste)).toEqual(TOTALS);
  });

  test('a paste that is not notes says nothing about a health check; notes without one say there was none', () => {
    expect(parseHealth('Write the runbook | Ana')).toBeNull();
    expect(parseHealth(formatPrevious([{ text: 'We have fun: too few answers', ownerHint: '', due: '' }]))).toBeNull();
    expect(parseHealth(formatNotes(project(room(testCtx()), F), '', '2026-10-07'))).toEqual([]);
  });

  test('a total no room could have written is left out', () => {
    const read = (line: string) => parseHealth(`## Health\n${line}`);
    expect(read('- We have fun: 4.0 of 5 (8 from 2 answers)')).toEqual([]);
    expect(read('- We have fun: 9.0 of 5 (27 from 3 answers)')).toEqual([]);
    expect(read('- We have fun: great')).toEqual([]);
  });
});
