import { describe, expect, test } from 'vitest';
import { finishedNotes, formatNotes, notesDate, printedNotes } from './notes';
import { project } from './project';
import { A, B, C, EVERYONE, F, add, as, goTo, play, room, testCtx, ownedBy, dueOn } from './testkit';
import type { EventOf, RetroState, ThemeId } from './types';

/** A whole retro, finished: every section of the notes has something in it. */
function finished(): RetroState {
  const ctx = testCtx(7);
  let s = play(
    room(ctx),
    ctx,
    [as(F), { type: 'room/purpose', text: 'Ship smaller | faster' }],
    [as(A), { type: 'mood/log', mood: 1 }],
    [as(B), { type: 'mood/log', mood: 3 }],
    [as(C), { type: 'mood/log', mood: 3 }],
    [
      as(F),
      {
        type: 'previous/set',
        items: [
          { text: 'Write the runbook', ownerHint: 'Sam', due: '2026-10-01' },
          { text: 'Tidy the backlog', ownerHint: '', due: '' },
          { text: 'Trial pairing', ownerHint: 'Ana', due: '2026-10-03' },
          { text: 'Fix the flaky test', ownerHint: 'Ben', due: 'next sprint' },
        ],
      },
    ],
  );
  s = goTo(s, ctx, 'review');
  const prev = (text: string) => s.previous.find((p) => p.text === text)!.id;
  s = play(
    s,
    ctx,
    [as(A), { type: 'previous/mark', id: prev('Write the runbook'), status: { kind: 'done' } }],
    [as(B), { type: 'previous/mark', id: prev('Trial pairing'), status: { kind: 'carried' } }],
    [
      as(C),
      {
        type: 'previous/mark',
        id: prev('Fix the flaky test'),
        status: { kind: 'rescoped', outcome: 'Quarantine the flaky test', ownerHint: 'Ben', due: '2026-10-21' },
      },
    ],
  );
  s = play(
    goTo(s, ctx, 'gather'),
    ctx,
    add(A, 'Reviews were quick'),
    add(B, 'Deploys took an hour', 'improve'),
    add(A, 'Release notes were late', 'improve'),
    add(C, 'Who owns the alerts?', 'ask'),
    add(B, 'Pairing helped'),
  );
  s = play(goTo(s, ctx, 'cluster'), ctx, [as(F), { type: 'cards/reveal', force: false }]);
  const card = (text: string) => s.revealed.find((c) => c.text === text)!.id;
  s = play(
    s,
    ctx,
    [as(A), { type: 'theme/create', name: 'Release flow', cards: [card('Deploys took an hour'), card('Release notes were late')] }],
    [as(B), { type: 'theme/create', name: 'Teamwork', cards: [card('Reviews were quick'), card('Pairing helped')] }],
  );
  const [release, team] = s.themes.map((t) => t.id);
  s = play(
    goTo(s, ctx, 'vote'),
    ctx,
    [as(A), { type: 'vote/cast', theme: release! }],
    [as(B), { type: 'vote/cast', theme: release! }],
    [as(C), { type: 'vote/cast', theme: team! }],
    [as(F), { type: 'voting/close' }],
    [as(F), { type: 'topic/start', theme: release! }],
    [as(F), { type: 'topic/note', theme: release!, text: 'Split the job\nand time each half' }],
    [as(F), { type: 'topic/end' }],
  );
  s = play(goTo(s, ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Cut deploys | to ten\nminutes' }]);
  const draftOf = (outcome: string) => s.actions.find((a) => a.outcome.startsWith(outcome))!.id;
  const carried = draftOf('Trial pairing');
  const rescoped = draftOf('Quarantine');
  const fresh = draftOf('Cut deploys');
  s = play(
    s,
    ctx,
    [as(B), { type: 'action/edit', id: carried, patch: { owner: ownedBy(A) } }],
    [as(B), { type: 'action/plant', id: carried }],
    [as(B), { type: 'action/edit', id: rescoped, patch: { owner: ownedBy(B) } }],
    [as(B), { type: 'action/plant', id: rescoped, progress: 'in progress' }],
    [as(A), { type: 'action/edit', id: fresh, patch: { owner: ownedBy(C), due: dueOn('2026-10-28'), link: 'https://example.com/a|b' } }],
    [as(A), { type: 'action/plant', id: fresh }],
    [as(F), { type: 'next/set', player: B }],
    [as(A), { type: 'confidence/vote', action: fresh, score: 4 }],
    [as(B), { type: 'confidence/vote', action: fresh, score: 5 }],
    [as(C), { type: 'confidence/vote', action: fresh, score: 4 }],
    [as(A), { type: 'confidence/vote', action: carried, score: 1 }],
    [as(A), { type: 'rating/give', score: 3 }],
    [as(B), { type: 'rating/give', score: 5 }],
    [as(C), { type: 'rating/give', score: 4 }],
  );
  return play(s, ctx, [as(F), { type: 'retro/finish', header: 'Team page' }]);
}

describe('formatNotes', () => {
  test('renders every section in a fixed order', () => {
    const s = finished();
    expect(s.phase).toBe('done');
    expect(formatNotes(project(s, F), s.finish!.header, '2026-10-07')).toBe(
      [
        '# Retro notes',
        '',
        'Team page',
        '',
        'Date: 2026-10-07',
        '',
        '## Purpose',
        '',
        'Ship smaller | faster',
        '',
        '## Mood',
        '',
        '- Rough: 0',
        '- Flat: 1',
        '- Okay: 0',
        '- Good: 2',
        '- Great: 0',
        '',
        '## Previous actions',
        '',
        '- Write the runbook (Sam, 2026-10-01): done',
        '- Tidy the backlog: open',
        '- Trial pairing (Ana, 2026-10-03): carried',
        '- Fix the flaky test (Ben, next sprint): rescoped as Quarantine the flaky test (Ben, 2026-10-21)',
        '',
        '## Themes',
        '',
        '### Release flow (2 votes)',
        '',
        '- To improve: Deploys took an hour',
        '- To improve: Release notes were late',
        '',
        '### Teamwork (1 vote)',
        '',
        '- Went well: Pairing helped',
        '- Went well: Reviews were quick',
        '',
        '### Ungrouped',
        '',
        '- Questions: Who owns the alerts?',
        '',
        '## Discussed',
        '',
        '1. Release flow',
        '   - Note: Split the job and time each half',
        '',
        '## Actions',
        '',
        '| Outcome | Owner | Due | Link | Status |',
        '| --- | --- | --- | --- | --- |',
        '| Trial pairing | Ana | 2026-10-03 | - | not started |',
        '| Quarantine the flaky test | Ben | 2026-10-21 | - | in progress |',
        '| Cut deploys \\| to ten minutes | Cyd | 2026-10-28 | https://example.com/a\\|b | not started |',
        '',
        '## How sure we are it happens',
        '',
        '- Trial pairing: too few answers',
        '- Quarantine the flaky test: too few answers',
        '- Cut deploys | to ten minutes: 4.3 of 5 (3 answers)',
        '',
        '## Worth the time',
        '',
        '4.0 of 5 (3 answers)',
        '',
        '## Next facilitator',
        '',
        'Ben',
        '',
        'Carry forward:',
        '',
        'Tidy the backlog | the team | next retro | action | retros waited: 1',
        '',
        'Trial pairing | Ana | 2026-10-03 | action | retros waited: 1',
        '',
        'Quarantine the flaky test | Ben | 2026-10-21 | action | retros waited: 1',
        '',
        'Cut deploys \\| to ten minutes | Cyd | 2026-10-28 | action | retros waited: 0',
        '',
      ].join('\n'),
    );
  });

  test('a note sits under its topic, on one line that no typed Markdown can break out of', () => {
    const ctx = testCtx();
    let s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'one'), add(B, 'two'), add(C, 'three'));
    s = play(goTo(s, ctx, 'cluster'), ctx, [as(F), { type: 'cards/reveal', force: false }]);
    for (let i = 1; i <= 10; i++) s = { ...s, themes: [...s.themes, { id: `t${i}` as ThemeId, name: `Theme ${i}` }] };
    s = play(goTo(s, ctx, 'vote'), ctx, [as(F), { type: 'voting/close' }]);
    for (const [i, t] of s.themes.entries()) {
      s = play(s, ctx, [as(F), { type: 'topic/start', theme: t.id }], ...(i === 0 || i === 9 ? [[as(F), { type: 'topic/note', theme: t.id, text: '# Big\n\n- a\n1. b\n| c |' }] as const] : []));
    }
    const lines = formatNotes(project(s, F), '', '2026-10-07').split('\n');
    const from = lines.indexOf('## Discussed') + 2;
    expect(lines.slice(from, from + 3)).toEqual(['1. Theme 1', '   - Note: # Big - a 1. b | c |', '2. Theme 2']);
    // Under "10." a nested bullet needs a fourth space.
    expect(lines.slice(from + 10, from + 13)).toEqual(['10. Theme 10', '    - Note: # Big - a 1. b | c |', '']);
  });

  test('the action table prints the team, an outside name, next retro, and a dash for none', () => {
    const ctx = testCtx();
    const plant = { type: 'action/draft', outcome: 'x', plant: true } as const;
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), plant], [as(A), { ...plant, owner: { kind: 'outside', name: 'Sam' }, due: { kind: 'none' } }], [as(A), { ...plant, owner: { kind: 'none' } }]);
    const rows = formatNotes(project(s, F), '', '2026-10-07').split('\n').filter((l) => l.startsWith('| x |'));
    expect(rows).toEqual(['| x | the team | next retro | - | not started |', '| x | Sam | - | - | not started |', '| x | - | next retro | - | not started |']);
  });

  const agreed = (...drafts: readonly Omit<EventOf<'action/draft'>, 'type'>[]) => {
    const ctx = testCtx();
    return play(goTo(room(ctx), ctx, 'actions'), ctx, ...drafts.map((d) => [as(A), { type: 'action/draft', plant: true, ...d }] as const));
  };
  /** The notes between Discussed and what follows the outcomes. */
  const outcomes = (s: RetroState, before = '## Next facilitator') => {
    const notes = formatNotes(project(s, F), '', '2026-10-07');
    return notes.slice(notes.indexOf('No topics discussed.') + 'No topics discussed.'.length, notes.indexOf(before)).trim().split('\n');
  };

  test('experiments, then actions, then insights, each under its own heading, whatever order they were agreed in', () => {
    const ctx = testCtx();
    let s = agreed({ outcome: 'Reviews are the\nbottleneck', kind: 'insight' }, { outcome: 'Fix the build' }, { outcome: 'Trial pairing | daily', kind: 'experiment' }, { outcome: 'Fridays are quiet', kind: 'insight' });
    s = play(s, ctx, [as(A), { type: 'action/edit', id: s.actions[0]!.id, patch: { link: 'https://example.com/chart' } }], [as(F), { type: 'confidence/close' }]);
    expect(outcomes(s)).toEqual([
      '## Experiments',
      '',
      '| Outcome | Owner | Due | Link | Status |',
      '| --- | --- | --- | --- | --- |',
      '| Trial pairing \\| daily | the team | next retro | - | not started |',
      '',
      '## Actions',
      '',
      '| Outcome | Owner | Due | Link | Status |',
      '| --- | --- | --- | --- | --- |',
      '| Fix the build | the team | next retro | - | not started |',
      '',
      '## Insights',
      '',
      '- Reviews are the bottleneck (https://example.com/chart)',
      '- Fridays are quiet',
      '',
      '## How sure we are it happens',
      '',
      '- Trial pairing | daily: too few answers',
      '- Fix the build: too few answers',
    ]);
  });

  test.each([
    ['only insights', ['insight', 'insight'], 'No actions or experiments, 2 insights.'],
    ['one insight', ['insight'], 'No actions or experiments, 1 insight.'],
    ['an experiment and an insight', ['experiment', 'insight'], 'No actions agreed.'],
    ['an experiment', ['experiment'], 'No actions agreed.'],
  ] as const)('with %s, Actions says there are none', (_, kinds, want) => {
    const lines = outcomes(agreed(...kinds.map((kind) => ({ outcome: 'x', kind }))));
    expect(lines[lines.indexOf('## Actions') + 2]).toBe(want);
  });

  test('an insight still in draft says so before Finish', () => {
    const lines = outcomes(agreed({ outcome: 'Not agreed yet', kind: 'insight', plant: false }, { outcome: 'Agreed', kind: 'insight' }));
    expect(lines.slice(lines.indexOf('## Insights') + 2)).toEqual(['- Not agreed yet (draft)', '- Agreed']);
  });

  test('reads only what every player shares: each view in done gives the same notes', () => {
    const s = finished();
    const all = EVERYONE.map((p) => formatNotes(project(s, p), 'Team page', '2026-10-07'));
    expect(new Set(all).size).toBe(1);
  });

  test('a blank header leaves no line, and empty sections say so', () => {
    const view = project(goTo(room(testCtx()), testCtx(), 'done'), F);
    expect(formatNotes(view, '   ', '2026-10-07')).toBe(
      [
        '# Retro notes',
        '',
        'Date: 2026-10-07',
        '',
        '## Purpose',
        '',
        'Not set.',
        '',
        '## Previous actions',
        '',
        'None.',
        '',
        '## Themes',
        '',
        'No cards were revealed.',
        '',
        '## Discussed',
        '',
        'No topics discussed.',
        '',
        '## Actions',
        '',
        'No actions agreed.',
        '',
        '## Worth the time',
        '',
        'too few answers',
        '',
        '## Next facilitator',
        '',
        'Not chosen.',
        '',
      ].join('\n'),
    );
  });
});

test('a draft says so under the title and is otherwise the same notes', () => {
  const view = project(finished(), F);
  const lines = formatNotes(view, 'Team page', '2026-10-07', true).split('\n');
  expect(lines.slice(0, 5)).toEqual(['# Retro notes', '', 'Draft: the retro was not finished when these notes were saved.', '', 'Team page']);
  expect([...lines.slice(0, 2), ...lines.slice(4)].join('\n')).toBe(formatNotes(view, 'Team page', '2026-10-07'));
});

test('nothing is printed while the retro is reopened, and the next finish prints again', () => {
  const s = finished();
  const reopened = play(s, testCtx(), [as(F), { type: 'phase/back' }]);
  expect([printedNotes(project(reopened, A)), finishedNotes(project(reopened, A))]).toEqual([null, null]);
  const again = play(reopened, testCtx(), [as(F), { type: 'retro/finish', header: 'Second page' }]);
  expect(printedNotes(project(again, A))).toContain('\nSecond page\n');
  expect(finishedNotes(project(again, A))?.header).toBe('Second page');
});

describe('notesDate', () => {
  test('is the local calendar date', () => {
    expect(notesDate(new Date(2026, 9, 7, 23, 59).getTime())).toBe('2026-10-07');
    expect(notesDate(new Date(2026, 0, 2, 0, 1).getTime())).toBe('2026-01-02');
  });
});
