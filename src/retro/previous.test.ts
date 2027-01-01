import { describe, expect, test } from 'vitest';
import { actionsClip } from './miro';
import { formatNotes } from './notes';
import { formatPrevious, parsePrevious } from './previous';
import { project } from './project';
import { A, as, B, F, goTo, play, room, testCtx, ownedBy, dueOn } from './testkit';

const lines = (n: number) => Array.from({ length: n }, (_, i) => `action ${i + 1}`).join('\n');

describe('parsePrevious', () => {
  test('an empty or blank paste is an empty list', () => {
    expect(parsePrevious('')).toEqual({ ok: true, value: [] });
    expect(parsePrevious('  \n\t\n   ')).toEqual({ ok: true, value: [] });
  });

  test('reads text, owner and due, trimmed', () => {
    expect(parsePrevious('  Write the runbook | Sam | 2026-10-20  ')).toEqual({
      ok: true,
      value: [{ text: 'Write the runbook', ownerHint: 'Sam', due: '2026-10-20' }],
    });
  });

  test('owner and due are optional', () => {
    expect(parsePrevious('Pair on deploys | Ana\nTidy the backlog\nFix flaky test |  | Friday')).toEqual({
      ok: true,
      value: [
        { text: 'Pair on deploys', ownerHint: 'Ana', due: '' },
        { text: 'Tidy the backlog', ownerHint: '', due: '' },
        { text: 'Fix flaky test', ownerHint: '', due: 'Friday' },
      ],
    });
  });

  test('accepts twelve actions and rejects thirteen', () => {
    const twelve = parsePrevious(lines(12));
    expect(twelve.ok && twelve.value).toHaveLength(12);
    expect(parsePrevious(`${lines(13)}\n\n`)).toEqual({ ok: false, error: [{ kind: 'too-many', count: 13 }] });
  });

  test('a line over 160 characters is rejected with its line number', () => {
    expect(parsePrevious('a'.repeat(160)).ok).toBe(true);
    expect(parsePrevious(`ok\n${'a'.repeat(161)}`)).toEqual({ ok: false, error: [{ kind: 'too-long', line: 2 }] });
  });

  test('line numbers count blank lines and every bad line is reported', () => {
    expect(parsePrevious('fine\n\n | Sam | Fri\n\na | b | c | d\nfine too')).toEqual({
      ok: false,
      error: [
        { kind: 'no-text', line: 3 },
        { kind: 'too-many-fields', line: 5 },
      ],
    });
  });

  test('CRLF line endings parse like LF', () => {
    expect(parsePrevious('one | Sam\r\n\r\ntwo | | 2026-10-20\r\n')).toEqual({
      ok: true,
      value: [
        { text: 'one', ownerHint: 'Sam', due: '' },
        { text: 'two', ownerHint: '', due: '2026-10-20' },
      ],
    });
  });
});

/** A finished wrap-up: a planted flag with a link, a carried draft whose due was "next sprint", and a plain draft. */
function wrapUp() {
  const ctx = testCtx();
  let s = play(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'Write the runbook', ownerHint: 'Sam', due: 'next sprint' }] }]);
  s = goTo(s, ctx, 'review');
  s = play(s, ctx, [as(A), { type: 'previous/mark', id: s.previous[0]!.id, status: { kind: 'carried' } }]);
  s = goTo(s, ctx, 'actions');
  s = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }], [as(B), { type: 'action/draft', outcome: 'Book a demo slot', owner: { kind: 'none' }, due: { kind: 'none' } }]);
  const id = s.actions.find((a) => a.outcome === 'Halve the deploy time')!.id;
  s = play(
    s,
    ctx,
    [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(B), due: dueOn('2026-12-20'), link: 'https://example.com/deploys/' + 'x'.repeat(150) } }],
    [as(A), { type: 'action/plant', id, progress: 'in progress' }],
    [as(F), { type: 'next/set', player: A }],
  );
  return project(s, F);
}

const WANT = [
  { text: 'Write the runbook', ownerHint: 'Sam', due: 'next retro' },
  { text: 'Halve the deploy time', ownerHint: 'Ben', due: '2026-12-20' },
  { text: 'Book a demo slot', ownerHint: '', due: '' },
];

/** The same three from the `Carry forward:` lines, which know each age and that nobody owns the last one. */
const CARRIED = [
  { ...WANT[0]!, kind: 'action', waited: 1 },
  { ...WANT[1]!, kind: 'action', waited: 0 },
  { text: 'Book a demo slot', ownerHint: '-', due: '-', kind: 'action', waited: 0 },
];

/** The rows below, from before T88 gave a carried action its owner and next retro. */
const OLD_WANT = [{ text: 'Write the runbook', ownerHint: '', due: 'next sprint' }, ...WANT.slice(1)];
/** The same wrap-up as versions before the Miro copies wrote it. */
const OLD_EXPORT = [
  'Write the runbook | - | next sprint | - | draft',
  `Halve the deploy time | Ben | 2026-12-20 | https://example.com/deploys/${'x'.repeat(150)} | in progress`,
  'Book a demo slot | - | - | - | draft',
  'Next facilitator: Ana',
].join('\n');

describe('parsePrevious reads this tool’s own output', () => {
  test('Copy actions for Miro: the heading and next facilitator rows are dropped, link and status ignored', () => {
    const [clip] = actionsClip(wrapUp());
    expect(clip!.text.split('\n').at(-1)).toMatch(/^Next facilitator\tAna/);
    expect(parsePrevious(clip!.text)).toEqual({ ok: true, value: WANT });
  });

  test('a grid with no actions is an empty list, and one part of a split grid still drops its heading', () => {
    expect(parsePrevious('Outcome\tOwner\tDue\tLink\tStatus\nNo actions agreed.\t\t\t\t\nNext facilitator\tnot chosen\t\t\t')).toEqual({ ok: true, value: [] });
    expect(parsePrevious('Outcome\tOwner\tDue\tLink\tStatus\nFix a | b\tAna\t-\t-\tdraft')).toEqual({
      ok: true,
      value: [{ text: 'Fix a | b', ownerHint: 'Ana', due: '' }],
    });
  });

  test('tabs that only align bars do not make a grid row', () => {
    const want = { ok: true, value: [{ text: 'Fix deploy', ownerHint: 'Sam', due: 'Fri' }] };
    expect(parsePrevious('Fix deploy\t\t| Sam\t\t| Fri')).toEqual(want);
    expect(parsePrevious('| Fix deploy\t| Sam\t| Fri\t| -\t| draft |')).toEqual(want);
  });

  test('an older pipe export: the header, bars and all, and next facilitator lines are dropped', () => {
    for (const header of ['Paste this into the team page', 'Sprint 12 / Platform', 'Sprint 12 | Platform', 'Sprint 12 | Platform | review | Q4']) {
      expect(parsePrevious(`${header}\n${OLD_EXPORT}`)).toEqual({ ok: true, value: OLD_WANT });
    }
  });

  test('an older export with no header starts with its first row', () => {
    expect(parsePrevious(OLD_EXPORT)).toEqual({ ok: true, value: OLD_WANT });
  });

  test('an export with no actions is an empty list', () => {
    expect(parsePrevious('Team page\nNo actions agreed.\nNext facilitator: not chosen')).toEqual({ ok: true, value: [] });
  });

  test('a barless first line is kept as an action when the paste is not an export', () => {
    expect(parsePrevious('Tidy the backlog\nPair on deploys | Ana')).toEqual({
      ok: true,
      value: [
        { text: 'Tidy the backlog', ownerHint: '', due: '' },
        { text: 'Pair on deploys', ownerHint: 'Ana', due: '' },
      ],
    });
  });

  test('the notes action table gives the same items as the export', () => {
    const notes = formatNotes(wrapUp(), 'Team page', '2026-12-18');
    const table = notes.split('\n').filter((l) => l.startsWith('|'));
    expect(table[0]).toBe('| Outcome | Owner | Due | Link | Status |');
    expect(table[1]).toBe('| --- | --- | --- | --- | --- |');
    expect(parsePrevious(table.join('\n'))).toEqual({ ok: true, value: WANT });
  });

  test('a whole draft notes file gives the same items as a finished one', () => {
    for (const draft of [false, true]) expect(parsePrevious(formatNotes(wrapUp(), 'Team page', '2026-12-18', draft))).toEqual({ ok: true, value: CARRIED });
  });

  /** One of each kind and one more insight, the last three still drafts. */
  const eachKind = () => {
    const ctx = testCtx();
    let s = play(
      goTo(room(ctx), ctx, 'actions'),
      ctx,
      [as(A), { type: 'action/draft', kind: 'insight', outcome: 'Reviews are the | bottleneck', plant: true }],
      [as(A), { type: 'action/draft', outcome: 'Fix the build', owner: { kind: 'outside', name: 'Sam' }, due: dueOn('2026-12-20') }],
      [as(A), { type: 'action/draft', kind: 'experiment', outcome: 'Trial pairing' }],
      [as(A), { type: 'action/draft', kind: 'insight', outcome: 'Fridays are quiet' }],
    );
    s = play(s, ctx, [as(A), { type: 'action/edit', id: s.actions[0]!.id, patch: { link: 'https://example.com/chart' } }]);
    return { s, ctx };
  };
  const EACH_KIND = [
    { text: 'Trial pairing', ownerHint: 'the team', due: 'next retro', kind: 'experiment' },
    { text: 'Fix the build', ownerHint: 'Sam', due: '2026-12-20' },
  ];

  test('the notes and the Miro copy read back experiments and actions and skip insights, before Finish and after', () => {
    const { s, ctx } = eachKind();
    const draft = project(s, F);
    const finished = project(goTo(s, ctx, 'done'), F);
    for (const paste of [actionsClip(draft)[0]!.text, actionsClip(finished)[0]!.text]) expect(parsePrevious(paste)).toEqual({ ok: true, value: EACH_KIND });
    for (const notes of [formatNotes(draft, '', '2026-12-18', true), formatNotes(finished, 'Team page', '2026-12-18')]) {
      const read = parsePrevious(notes);
      expect(read).toEqual({ ok: true, value: [{ ...EACH_KIND[1], kind: 'action', waited: 0 }, { ...EACH_KIND[0], waited: 0 }] });
      // As versions before T91 wrote them: the two tables, and nothing after the next facilitator.
      expect(parsePrevious(notes.slice(0, notes.indexOf('Carry forward:')))).toEqual({ ok: true, value: EACH_KIND });
    }
  });

  test.each([
    ['## Experiments', EACH_KIND.slice(0, 1)],
    ['## Actions', EACH_KIND.slice(1)],
    ['## Insights', []],
  ])('%s of the notes pastes alone', (heading, value) => {
    const { s, ctx } = eachKind();
    const notes = formatNotes(project(goTo(s, ctx, 'done'), F), '', '2026-12-18');
    const from = notes.indexOf(heading);
    expect(from).toBeGreaterThan(0);
    expect(parsePrevious(notes.slice(from, notes.indexOf('\n## ', from)))).toEqual({ ok: true, value });
  });

  test('grid rows copied without their heading keep the first one', () => {
    const { s } = eachKind();
    const rows = actionsClip(project(s, F))[0]!.text.split('\n').slice(1);
    expect(parsePrevious(rows.join('\n'))).toEqual({ ok: true, value: EACH_KIND });
  });

  test('a retro with only insights pastes as an empty list', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, ...['one', 'two'].map((outcome) => [as(A), { type: 'action/draft', kind: 'insight', outcome, plant: true }] as const));
    const view = project(goTo(s, ctx, 'done'), F);
    for (const paste of [formatNotes(view, '', '2026-12-18'), actionsClip(view)[0]!.text]) {
      expect(paste).toContain('No actions or experiments, 2 insights.');
      expect(parsePrevious(paste)).toEqual({ ok: true, value: [] });
    }
  });

  test('a bar escaped inside a notes cell stays in the text', () => {
    expect(parsePrevious('| Outcome | Owner | Due | Link | Status |\n| --- | --- | --- | --- | --- |\n| Ship smaller \\| faster | Ana | 2026-12-20 | - | draft |')).toEqual({
      ok: true,
      value: [{ text: 'Ship smaller | faster', ownerHint: 'Ana', due: '2026-12-20' }],
    });
  });

  test('four fields is still an error: neither a plain line nor an export row', () => {
    expect(parsePrevious('a | b | c | d')).toEqual({ ok: false, error: [{ kind: 'too-many-fields', line: 1 }] });
  });

  test('formatPrevious round-trips the signposts that are up', () => {
    expect(parsePrevious(formatPrevious(WANT))).toEqual({ ok: true, value: WANT });
    expect(formatPrevious(WANT)).toBe('Write the runbook | Sam | next retro\nHalve the deploy time | Ben | 2026-12-20\nBook a demo slot');
  });
});
