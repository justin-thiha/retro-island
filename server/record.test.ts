import { describe, expect, test } from 'vitest';
import { encode, type EventId } from '../src/net/protocol';
import { DEFAULT_MINUTES, DEFAULT_RULES } from '../src/retro/plan';
import { project } from '../src/retro/project';
import { FALLBACK_INITIALS } from '../src/retro/rules';
import type { PlayerEvent, PrevId } from '../src/retro/types';
import { decodeRecord } from './record';
import { FAC, idOf, joinFrame, openRoom } from './roomkit';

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

describe('a record saved with the eggs flag off', () => {
  function eggsOffRecord(): string {
    const core = openRoom();
    core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 1);
    const step = core.receive('c1', encode({ type: 'claim', id: '00000000-0000-4000-8000-0000000000fd' as EventId, facToken: FAC }), 1);
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    return JSON.stringify({ ...JSON.parse(step.persist.record), grabbing: 'off', eggs: 'off' });
  }

  test('decodes without the key, keeps grabbing off, and the next save never writes it', () => {
    const raw = eggsOffRecord();
    const decoded = decodeRecord(raw);
    expect(decoded).not.toHaveProperty('eggs');
    expect(decoded.grabbing).toBe('off');

    const core = openRoom();
    const loaded = core.load(raw, 10);
    if (loaded.persist.kind !== 'save') throw new Error('expected load to save');
    expect(JSON.parse(loaded.persist.record)).not.toHaveProperty('eggs');
    const joined = core.receive('c1', joinFrame('ana', 'Ana Lopez', 0), 11);
    const toys = joined.out.find((d) => d.msg.type === 'toys')?.msg;
    expect(toys).toMatchObject({ type: 'toys', on: false });
    expect(toys).not.toHaveProperty('eggs');
    const step = core.receive('c1', ev({ type: 'phase/advance' }), 12);
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    const saved = JSON.parse(step.persist.record);
    expect(saved).not.toHaveProperty('eggs');
    expect(saved.grabbing).toBe('off');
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
