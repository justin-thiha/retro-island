import { describe, expect, test } from 'vitest';
import { formatExport } from './export';
import { formatNotes } from './notes';
import { formatPrevious, parsePrevious } from './previous';
import { project } from './project';
import { A, as, B, F, goTo, play, room, testCtx } from './testkit';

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
  s = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }], [as(B), { type: 'action/draft', outcome: 'Book a demo slot' }]);
  const id = s.actions.find((a) => a.outcome === 'Halve the deploy time')!.id;
  s = play(
    s,
    ctx,
    [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-12-20', link: 'https://example.com/deploys/' + 'x'.repeat(150) } }],
    [as(A), { type: 'action/plant', id, progress: 'in progress' }],
    [as(F), { type: 'next/set', player: A }],
  );
  return project(s, F);
}

const WANT = [
  { text: 'Write the runbook', ownerHint: '', due: 'next sprint' },
  { text: 'Halve the deploy time', ownerHint: 'Ben', due: '2026-12-20' },
  { text: 'Book a demo slot', ownerHint: '', due: '' },
];

describe('parsePrevious reads this tool’s own output', () => {
  test('a real wrap-up export: the header and next facilitator lines are dropped, link and status ignored', () => {
    const exported = formatExport(wrapUp(), 'Paste this into the team page');
    expect(exported.split('\n')[0]).toBe('Paste this into the team page');
    expect(exported.split('\n').at(-1)).toBe('Next facilitator: Ana');
    expect(parsePrevious(exported)).toEqual({ ok: true, value: WANT });
  });

  test('an export header with a bar is still its header, from this export or an older one that kept the bar', () => {
    expect(parsePrevious(formatExport(wrapUp(), 'Sprint 12 | Platform'))).toEqual({ ok: true, value: WANT });
    const older = ['Sprint 12 | Platform', ...formatExport(wrapUp(), '').split('\n')].join('\n');
    expect(parsePrevious(older)).toEqual({ ok: true, value: WANT });
    const threeBars = ['Sprint 12 | Platform | review | Q4', ...formatExport(wrapUp(), '').split('\n')].join('\n');
    expect(parsePrevious(threeBars)).toEqual({ ok: true, value: WANT });
  });

  test('an export with no header starts with its first row', () => {
    expect(parsePrevious(formatExport(wrapUp(), ''))).toEqual({ ok: true, value: WANT });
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
    expect(formatPrevious(WANT)).toBe('Write the runbook |  | next sprint\nHalve the deploy time | Ben | 2026-12-20\nBook a demo slot');
  });
});
