import { describe, expect, test } from 'vitest';
import { encode, type EventId } from '../src/net/protocol';
import { formatOf } from '../src/retro/formats';
import { DEFAULT_MINUTES, DEFAULT_RULES } from '../src/retro/plan';
import { project } from '../src/retro/project';
import { FALLBACK_INITIALS } from '../src/retro/rules';
import type { Action, ActionId, PlayerEvent, PrevId } from '../src/retro/types';
import { DEFAULT_EXTRAS } from '../src/toys/extras';
import { decodeRecord, encodeRecord } from './record';
import { FAC, idOf, joinFrame, linkJoinFrame, openRoom } from './roomkit';

let n = 0;
const ev = (event: PlayerEvent) => encode({ type: 'event', id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as EventId, event });

/** A room's saved record with the fields T36 added stripped out, as a build from before T36 wrote it. */
function preT36Record(): string {
  const core = openRoom();
  core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
  core.receive('c2', joinFrame('bo', 'B', 1), 1);
  core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000ff' as EventId, facToken: FAC }), 1);
  core.receive('c1', ev({ type: 'phase/advance' }), 2);
  core.receive('c1', ev({ type: 'phase/advance' }), 2);
  core.receive('c1', ev({ type: 'card/add', column: 'well', text: 'Pairing helped' }), 3);
  core.receive('c2', ev({ type: 'card/add', column: 'ask', text: 'Who owns staging?' }), 3);
  const step = core.receive('c1', ev({ type: 'cards/reveal', force: true }), 4);
  if (step.persist.kind !== 'save') throw new Error('expected a save');
  const record = JSON.parse(step.persist.record);
  delete record.retro.pendingSnapshot;
  delete record.retro.authorsRevealed;
  for (const p of record.retro.players) delete p.initials;
  return JSON.stringify(record);
}

describe('a record saved before T36', () => {
  test('decodes with the snapshot empty, the latch off and initials from each name', () => {
    const { retro } = decodeRecord(preT36Record());
    expect(retro.pendingSnapshot).toEqual({ at: null, byAuthor: {} });
    expect(retro.authorsRevealed).toBe(false);
    expect(retro.players.map((p) => p.initials)).toEqual(['AL', FALLBACK_INITIALS]);
  });

  test('projects, and attributes its cards once the room loads and reveals authors', () => {
    const raw = preT36Record();
    const view = project(decodeRecord(raw).retro, idOf('ana'));
    expect(view.cards.map((c) => c.text).sort()).toEqual(['Pairing helped', 'Who owns staging?']);
    expect(JSON.stringify(view)).not.toContain('"author":');
    expect(view.pending).toEqual({ well: 0, improve: 0, ask: 0 });

    const core = openRoom();
    core.load(raw, 10);
    core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 11);
    core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fe' as EventId, facToken: FAC }), 11);
    const step = core.receive('c1', ev({ type: 'authors/reveal' }), 12);
    const msg = step.out.find((d) => d.msg.type === 'view')?.msg;
    if (msg?.type !== 'view') throw new Error('expected a view after authors/reveal');
    const byText = Object.fromEntries(msg.view.cards.map((c) => [c.text, c.author?.initials]));
    expect(byText).toEqual({ 'Pairing helped': 'AL', 'Who owns staging?': FALLBACK_INITIALS });
  });
});

describe('extras and stray fields in a saved record', () => {
  function recordWith(fields: Record<string, unknown>): string {
    const core = openRoom();
    core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
    const step = core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fd' as EventId, facToken: FAC }), 1);
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    return JSON.stringify({ ...JSON.parse(step.persist.record), ...fields });
  }

  function resaved(raw: string): unknown {
    const loaded = openRoom().load(raw, 10);
    if (loaded.persist.kind !== 'save') throw new Error('expected load to save');
    return JSON.parse(loaded.persist.record);
  }

  test('stray fields are ignored, and the next save drops them', () => {
    const raw = recordWith({ grabbing: 'off', eggs: 'off' });
    const decoded = decodeRecord(raw);
    expect(decoded.extras).toEqual(DEFAULT_EXTRAS);
    for (const record of [decoded, resaved(raw)]) {
      expect(record).not.toHaveProperty('grabbing');
      expect(record).not.toHaveProperty('eggs');
    }
  });

  test.each([
    ['no extras load the defaults', {}, {}],
    ['stored extras apply over the defaults', { extras: { grab: false, throwPlayers: true } }, { grab: false, throwPlayers: true }],
    ['a junk value is ignored', { extras: { grab: 'off' } }, {}],
    ['an unknown key is ignored', { extras: { grab: false, hats: true } }, { grab: false }],
  ])('%s', (_label, fields, changed) => {
    expect(decodeRecord(recordWith(fields)).extras).toEqual({ ...DEFAULT_EXTRAS, ...changed });
  });

  test('a save of the defaults writes no extras key', () => {
    expect(resaved(recordWith({}))).not.toHaveProperty('extras');
  });
});

/** A room's saved record as a build from before T63 wrote it: no plan, no vote rules, no dueHint on its actions. */
function preT63Record(): string {
  const core = openRoom();
  core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
  core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fd' as EventId, facToken: FAC }), 1);
  core.receive('c1', ev({ type: 'previous/set', items: [{ text: 'Write the runbook', ownerHint: 'Sam', due: 'next sprint' }] }), 2);
  const inReview = core.receive('c1', ev({ type: 'phase/advance' }), 2);
  if (inReview.persist.kind !== 'save') throw new Error('expected a save');
  const prev: PrevId = JSON.parse(inReview.persist.record).retro.previous[0].id;
  const step = core.receive('c1', ev({ type: 'previous/mark', id: prev, status: { kind: 'carried' } }), 3);
  if (step.persist.kind !== 'save') throw new Error('expected a save');
  const record = JSON.parse(step.persist.record);
  delete record.retro.plan;
  delete record.retro.rules;
  for (const a of record.retro.actions) delete a.dueHint;
  return JSON.stringify(record);
}

describe('a record saved before T63', () => {
  test('decodes with the plan and vote rules every room ran on then, and empty dueHints', () => {
    const { retro } = decodeRecord(preT63Record());
    expect(retro.plan).toEqual({ minutes: DEFAULT_MINUTES });
    expect(retro.rules).toEqual(DEFAULT_RULES);
    expect(retro.actions).toHaveLength(1);
    expect(retro.actions[0]!.dueHint).toBe('');
    const view = project(retro, idOf('ana'));
    expect(view.rules).toEqual({ pebbles: 3, maxOnOneTheme: 3, topics: 3, topicMinutes: 6 });
    expect(view.you.pebblesLeft).toBe(3);
  });
});

describe('a record saved before T88', () => {
  const withActions = (actions: readonly object[]) => {
    const record = JSON.parse(preT36Record());
    return JSON.stringify({ ...record, retro: { ...record.retro, actions } });
  };
  const base = { id: 'a1', outcome: 'x', link: '', from: null };

  test('loads its owners and dues as the new kinds, a blank one as the default', () => {
    const { retro } = decodeRecord(
      withActions([
        { ...base, stage: 'planted', owner: 'suggested', ownerHint: 'Sam', due: '2026-10-20', dueHint: 'next sprint', progress: 'in progress' },
        { ...base, stage: 'planted', owner: idOf('ana'), ownerHint: 'Sam', due: '2026-10-21', dueHint: '', progress: 'not started' },
        { ...base, stage: 'draft', owner: null, ownerHint: 'Bo', due: null, dueHint: 'next sprint' },
        { ...base, stage: 'draft', owner: null, ownerHint: '', due: null },
      ]),
    );
    expect(retro.actions).toEqual([
      { ...base, kind: 'action', stage: 'planted', owner: { kind: 'outside', name: 'Sam' }, due: { kind: 'date', date: '2026-10-20' }, dueHint: 'next sprint', progress: 'in progress' },
      { ...base, kind: 'action', stage: 'planted', owner: { kind: 'player', id: idOf('ana') }, due: { kind: 'date', date: '2026-10-21' }, dueHint: '', progress: 'not started' },
      { ...base, kind: 'action', stage: 'draft', owner: { kind: 'outside', name: 'Bo' }, due: { kind: 'next-retro' }, dueHint: 'next sprint' },
      { ...base, kind: 'action', stage: 'draft', owner: { kind: 'team' }, due: { kind: 'next-retro' }, dueHint: '' },
    ]);
  });

  test('one saved from T88 up to T90, with no kind, loads each as an action and keeps the rest', () => {
    const saved = [
      { ...base, stage: 'planted', owner: { kind: 'player', id: idOf('ana') }, due: { kind: 'date', date: '2026-10-20' }, dueHint: '', progress: 'in progress' },
      { ...base, stage: 'draft', owner: { kind: 'none' }, due: { kind: 'none' }, dueHint: 'next sprint' },
    ];
    expect(decodeRecord(withActions(saved)).retro.actions).toEqual(saved.map((a) => ({ ...a, kind: 'action' })));
  });

  test('an insight that an older build gave an owner, a due or progress loads without them', () => {
    const { retro } = decodeRecord(
      withActions([{ ...base, kind: 'insight', stage: 'planted', owner: { kind: 'team' }, due: { kind: 'next-retro' }, dueHint: 'soon', progress: 'in progress' }]),
    );
    expect(retro.actions).toStrictEqual([{ ...base, kind: 'insight', stage: 'planted', owner: { kind: 'none' }, due: { kind: 'none' }, dueHint: '' }]);
  });

  test('one saved since comes back as it was, each kind and none included', () => {
    const common = { id: 'a1' as ActionId, kind: 'action', outcome: 'x', link: '', from: null, dueHint: '' } as const;
    const actions: Action[] = [
      { ...common, stage: 'planted', owner: { kind: 'none' }, due: { kind: 'none' }, progress: 'not started' },
      { ...common, stage: 'draft', owner: { kind: 'team' }, due: { kind: 'next-retro' } },
      { ...common, kind: 'experiment', stage: 'planted', owner: { kind: 'team' }, due: { kind: 'next-retro' }, progress: 'in progress' },
      { ...common, kind: 'insight', stage: 'planted', owner: { kind: 'none' }, due: { kind: 'none' } },
      { ...common, kind: 'insight', stage: 'draft', owner: { kind: 'none' }, due: { kind: 'none' } },
      { ...common, stage: 'draft', owner: { kind: 'outside', name: 'Sam' }, due: { kind: 'date', date: '2026-10-20' } },
    ];
    const old = decodeRecord(preT36Record());
    const record = { ...old, retro: { ...old.retro, actions } };
    expect(decodeRecord(encodeRecord(record))).toEqual(record);
  });
});

describe('hands in a saved record (T69)', () => {
  test('a record from before T69 decodes with no hands up', () => {
    const record = JSON.parse(preT36Record());
    delete record.retro.hands;
    expect(decodeRecord(JSON.stringify(record)).retro.hands).toEqual([]);
  });

  test('hands left with no topic running (a pre-T69 Worker after a rollback) are dropped, since nobody could lower them', () => {
    const record = JSON.parse(preT36Record());
    record.retro.hands = [idOf('bo')];
    record.retro.topic = null;
    expect(decodeRecord(JSON.stringify(record)).retro.hands).toEqual([]);
  });
});

describe('topic notes in a saved record (T85)', () => {
  test('they round-trip, and a record from before T85 decodes with none', () => {
    const record = JSON.parse(preT36Record());
    record.retro.topicNotes = { t1: 'Try it for a week' };
    expect(decodeRecord(JSON.stringify(record)).retro.topicNotes).toEqual({ t1: 'Try it for a week' });
    delete record.retro.topicNotes;
    expect(decodeRecord(JSON.stringify(record)).retro.topicNotes).toEqual({});
  });
});

describe('the dismissed nudge in a saved record (T93)', () => {
  test('it round-trips, and a record from before T93 decodes as not dismissed', () => {
    const record = JSON.parse(preT36Record());
    expect(decodeRecord(JSON.stringify(record)).retro.nudgeDismissed).toBe(false);
    expect(decodeRecord(JSON.stringify({ ...record, retro: { ...record.retro, nudgeDismissed: true } })).retro.nudgeDismissed).toBe(true);
  });
});

describe('signposts in a saved record (T91)', () => {
  test('kind and age round-trip, and a record from before T91 decodes each as a new action', () => {
    const record = JSON.parse(preT63Record());
    const [prev] = record.retro.previous;
    record.retro.previous = [{ ...prev, kind: 'experiment', waited: 2 }];
    expect(decodeRecord(JSON.stringify(record)).retro.previous).toEqual(record.retro.previous);
    const { kind: _kind, waited: _waited, ...old } = prev;
    record.retro.previous = [old];
    expect(decodeRecord(JSON.stringify(record)).retro.previous).toEqual([{ ...old, kind: 'action', waited: 0 }]);
  });
});

describe('wrap-up answers in a saved record (T84)', () => {
  test('they round-trip, and a record from before T84 decodes with none, both open', () => {
    const record = JSON.parse(preT36Record());
    const answers = { confidence: { votes: { a1: { [idOf('ana')]: 4 } }, closed: true }, rating: { votes: { [idOf('bo')]: 2 }, closed: false } };
    expect(decodeRecord(JSON.stringify({ ...record, retro: { ...record.retro, ...answers } })).retro).toMatchObject(answers);
    delete record.retro.confidence;
    delete record.retro.rating;
    expect(decodeRecord(JSON.stringify(record)).retro).toMatchObject({ confidence: { votes: {}, closed: false }, rating: { votes: {}, closed: false } });
  });
});

describe('the health check in a saved record (T83)', () => {
  test('it round-trips, and a record from before T83 decodes with the check off', () => {
    const record = JSON.parse(preT36Record());
    const health = { statements: [{ id: 's1', text: 'We have fun' }], scores: { s1: { [idOf('ana')]: 4 } }, closed: true };
    expect(decodeRecord(JSON.stringify({ ...record, retro: { ...record.retro, health } })).retro.health).toEqual(health);
    delete record.retro.health;
    expect(decodeRecord(JSON.stringify(record)).retro.health).toEqual({ statements: [], scores: {}, closed: false });
  });
});

describe('phase timers in a saved record (T66)', () => {
  test('the timers of the phases left round-trip, and a record from before T66 decodes with none', () => {
    const record = JSON.parse(preT36Record());
    expect(Object.keys(decodeRecord(JSON.stringify(record)).retro.timers)).toEqual(['context', 'review']);
    delete record.retro.timers;
    expect(decodeRecord(JSON.stringify(record)).retro.timers).toEqual({});
  });
});

describe('the format in a saved record (T82)', () => {
  /** What a build from before formats wrote, in the middle of a gather with the pending counts refreshed. */
  function gathering(): string {
    const core = openRoom();
    core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
    core.receive('c2', joinFrame('bo', 'B', 1), 1);
    core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fb' as EventId, facToken: FAC }), 1);
    core.receive('c1', ev({ type: 'phase/advance' }), 2);
    core.receive('c1', ev({ type: 'phase/advance' }), 2);
    core.receive('c1', ev({ type: 'card/add', column: 'well', text: 'Pairing helped' }), 3);
    core.receive('c2', ev({ type: 'card/add', column: 'ask', text: 'Who owns staging?' }), 3);
    core.tick(40_000);
    const step = core.receive('c2', ev({ type: 'card/add', column: 'improve', text: 'Slow builds' }), 40_001);
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    const record = JSON.parse(step.persist.record);
    delete record.retro.format;
    expect(record.retro.pendingSnapshot.byAuthor).toEqual({ [idOf('ana')]: { well: 1, improve: 0, ask: 0 }, [idOf('bo')]: { well: 0, improve: 0, ask: 1 } });
    return JSON.stringify(record);
  }

  test('a record from before T82 loads as classic, its cards and counts in their columns', () => {
    const { retro } = decodeRecord(gathering());
    expect(retro.format).toEqual(formatOf('classic'));
    expect(retro.drafts.map((d) => [d.column, d.text])).toEqual([['well', 'Pairing helped'], ['ask', 'Who owns staging?'], ['improve', 'Slow builds']]);
    expect(project(retro, idOf('ana')).pending).toEqual({ well: 0, improve: 0, ask: 1 });
  });

  test('cards an older Worker took in classic columns after a rollback move to the first column', () => {
    const old = decodeRecord(gathering());
    const record = { ...old, retro: { ...old.retro, format: formatOf('starfish') } };
    const { drafts, revealed } = decodeRecord(encodeRecord(record)).retro;
    expect(drafts.length + revealed.length).toBeGreaterThan(0);
    expect(new Set([...drafts, ...revealed].map((c) => c.column))).toEqual(new Set(['keep']));
  });

  test('a picked format comes back whole', () => {
    const old = decodeRecord(gathering());
    const record = { ...old, retro: { ...old.retro, format: formatOf('starfish') } };
    expect(decodeRecord(encodeRecord(record)).retro.format).toEqual(formatOf('starfish'));
  });
});

describe('the facilitator link in a saved record (T65)', () => {
  function claimedRecord(): Record<string, unknown> {
    const core = openRoom();
    core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
    core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fc' as EventId, facToken: FAC }), 1);
    const step = core.receive('c2', linkJoinFrame('laptop', 'Someone', 1), 2);
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    return JSON.parse(step.persist.record);
  }

  test('the claimants and the browsers that resumed it round-trip', () => {
    expect(decodeRecord(JSON.stringify(claimedRecord()))).toMatchObject({ claimants: [idOf('ana')], resumed: { [idOf('laptop')]: idOf('ana') } });
  });

  test('a record from before T65 decodes with neither', () => {
    const { claimants: _c, resumed: _r, ...old } = claimedRecord();
    expect(decodeRecord(JSON.stringify(old))).toMatchObject({ claimants: [], resumed: {} });
  });

  test('malformed values read as absent, and a bad resumed entry is dropped alone', () => {
    const decode = (patch: object) => decodeRecord(JSON.stringify({ ...claimedRecord(), ...patch }));
    expect(decode({ claimants: 7, resumed: 'x' })).toMatchObject({ claimants: [], resumed: {} });
    expect(decode({ claimants: ['short'], resumed: { short: idOf('ana'), [idOf('bo')]: 3, [idOf('cy')]: idOf('ana') } }).resumed).toEqual({
      [idOf('cy')]: idOf('ana'),
    });
  });
});
