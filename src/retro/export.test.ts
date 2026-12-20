import { describe, expect, test } from 'vitest';
import { formatExport } from './export';
import { A, B, F } from './testkit';
import type { Action, ActionId, PlayerId } from './types';

const players = [
  { id: F, name: 'Fay', colour: 'teal', present: true },
  { id: A, name: 'Ana', colour: 'gold', present: true },
  { id: B, name: 'Ben', colour: 'plum', present: false },
];

const planted = (over: Partial<Action> = {}): Action =>
  ({
    id: 'a1' as ActionId,
    stage: 'planted',
    outcome: 'Halve the deploy time',
    owner: A,
    due: '2026-10-20',
    link: 'https://example.com/deploys',
    from: null,
    ownerHint: '',
    dueHint: '',
    progress: 'in progress',
    ...over,
  }) as Action;

const draft: Action = {
  id: 'a2' as ActionId,
  stage: 'draft',
  outcome: 'Write the runbook',
  owner: null,
  due: null,
  link: '',
  from: null,
  ownerHint: 'Ben',
  dueHint: '',
};

describe('formatExport', () => {
  test('renders a header, one line per action in order, and the next facilitator', () => {
    const view = {
      players,
      actions: [planted(), draft, planted({ id: 'a3' as ActionId, owner: B, link: '', progress: 'not started' })],
      nextFacilitator: B,
    };
    expect(formatExport(view, '  Actions for the planning channel  ')).toBe(
      [
        'Actions for the planning channel',
        'Halve the deploy time | Ana | 2026-10-20 | https://example.com/deploys | in progress',
        'Write the runbook | - | - | - | draft',
        'Halve the deploy time | Ben | 2026-10-20 | - | not started',
        'Next facilitator: Ben',
      ].join('\n'),
    );
  });

  test('a header cannot pass for a row: bars become slashes and it stays on one line', () => {
    expect(formatExport({ players, actions: [draft], nextFacilitator: null }, 'Sprint 12 | Platform\nweek two').split('\n')[0]).toBe(
      'Sprint 12 / Platform week two',
    );
  });

  test('a blank header is omitted entirely', () => {
    expect(formatExport({ players, actions: [draft], nextFacilitator: null }, '   ')).toBe(
      'Write the runbook | - | - | - | draft\nNext facilitator: not chosen',
    );
  });

  test('says so when no actions were agreed', () => {
    expect(formatExport({ players, actions: [], nextFacilitator: null }, '')).toBe(
      'No actions agreed.\nNext facilitator: not chosen',
    );
  });

  test('pipes and newlines inside a field cannot break the table', () => {
    const view = {
      players: [{ ...players[1]!, name: 'Ana | ops' }],
      actions: [planted({ outcome: 'Fix CI\n  and | the  cache', link: 'a|b' })],
      nextFacilitator: null,
    };
    expect(formatExport(view, 'Head')).toBe(
      'Head\nFix CI and / the cache | Ana / ops | 2026-10-20 | a/b | in progress\nNext facilitator: not chosen',
    );
  });

  test('an owner missing from the player list is named unknown', () => {
    const view = { players, actions: [planted({ owner: 'gone' as PlayerId })], nextFacilitator: null };
    expect(formatExport(view, '').split('\n')[0]).toBe(
      'Halve the deploy time | unknown | 2026-10-20 | https://example.com/deploys | in progress',
    );
  });
});
