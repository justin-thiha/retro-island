import { describe, expect, test } from 'vitest';
import { formatNotes, notesDate } from './notes';
import { project } from './project';
import { A, B, C, EVERYONE, F, add, as, goTo, play, room, testCtx } from './testkit';
import type { RetroState } from './types';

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
    [as(B), { type: 'action/edit', id: carried, patch: { owner: A } }],
    [as(B), { type: 'action/plant', id: carried }],
    [as(B), { type: 'action/edit', id: rescoped, patch: { owner: B } }],
    [as(B), { type: 'action/plant', id: rescoped, progress: 'in progress' }],
    [as(A), { type: 'action/edit', id: fresh, patch: { owner: C, due: '2026-10-28', link: 'https://example.com/a|b' } }],
    [as(A), { type: 'action/plant', id: fresh }],
    [as(F), { type: 'next/set', player: B }],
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
        '- Question: Who owns the alerts?',
        '',
        '## Discussed',
        '',
        '1. Release flow',
        '',
        '## Actions',
        '',
        '| Outcome | Owner | Due | Link | Status |',
        '| --- | --- | --- | --- | --- |',
        '| Trial pairing | Ana | 2026-10-03 | - | not started |',
        '| Quarantine the flaky test | Ben | 2026-10-21 | - | in progress |',
        '| Cut deploys \\| to ten minutes | Cyd | 2026-10-28 | https://example.com/a\\|b | not started |',
        '',
        '## Next facilitator',
        '',
        'Ben',
        '',
      ].join('\n'),
    );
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
        '## Next facilitator',
        '',
        'Not chosen.',
        '',
      ].join('\n'),
    );
  });
});

describe('notesDate', () => {
  test('is the local calendar date', () => {
    expect(notesDate(new Date(2026, 9, 7, 23, 59).getTime())).toBe('2026-10-07');
    expect(notesDate(new Date(2026, 0, 2, 0, 1).getTime())).toBe('2026-01-02');
  });
});
