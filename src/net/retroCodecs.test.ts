import { describe, expect, test } from 'vitest';
import { FAIL } from './codec';
import { playerEvent } from './retroCodecs';
import type {
  ActionId,
  CardId,
  DraftId,
  EventOf,
  PlayerEventType,
  PlayerId,
  PrevId,
  StatementId,
  ThemeId,
} from '../retro/types';

const card = 'card-aaaaaaa' as CardId;
const other = 'card-bbbbbbb' as CardId;
const draft = 'draft-aaaaaa' as DraftId;
const theme = 'theme-aaaaaa' as ThemeId;
const action = 'action-aaaaa' as ActionId;
const prev = 'prev-aaaaaaa' as PrevId;
const player = 'player-aaaaa' as PlayerId;

const SAMPLES: { [K in PlayerEventType]: EventOf<K> } = {
  'card/add': { type: 'card/add', column: 'improve', text: 'Deploys took too long' },
  'card/edit': { type: 'card/edit', card: { kind: 'draft', id: draft }, text: 'Deploys took an hour' },
  'card/delete': { type: 'card/delete', card: { kind: 'revealed', id: card } },
  'cards/reveal': { type: 'cards/reveal', force: false },
  'card/assign': { type: 'card/assign', card, theme },
  'theme/create': { type: 'theme/create', name: 'Release flow', cards: [card, other] },
  'theme/rename': { type: 'theme/rename', theme, name: 'Shipping' },
  'theme/merge': { type: 'theme/merge', from: theme, into: theme },
  'clarify/ping': { type: 'clarify/ping', card },
  'mood/log': { type: 'mood/log', mood: 3 },
  'moods/close': { type: 'moods/close' },
  'health/set': { type: 'health/set', statements: ['We have fun'] },
  'health/score': { type: 'health/score', statement: 'statement-aa' as StatementId, score: 5 },
  'health/close': { type: 'health/close' },
  'phase/advance': { type: 'phase/advance' },
  'phase/back': { type: 'phase/back' },
  'timer/set': { type: 'timer/set', durationMs: 300_000 },
  'timer/pause': { type: 'timer/pause' },
  'timer/resume': { type: 'timer/resume' },
  'timer/extend': { type: 'timer/extend', ms: 60_000 },
  'room/purpose': { type: 'room/purpose', text: 'Look back on the sprint' },
  'room/icebreaker': { type: 'room/icebreaker', text: 'Best snack this week?' },
  'room/close': { type: 'room/close' },
  'agenda/set': { type: 'agenda/set', minutes: { context: 4, review: 6, gather: 10, cluster: 10, vote: 20, actions: 10 } },
  'rules/set': { type: 'rules/set', rules: { pebbles: 5, maxOnOneTheme: 2, topics: 4, topicMinutes: 8 } },
  'format/set': { type: 'format/set', format: 'sailboat' },
  'previous/set': {
    type: 'previous/set',
    items: [{ text: 'Write the runbook', ownerHint: 'AB', due: '2026-10-20', kind: 'experiment', waited: 2 }],
  },
  'previous/mark': { type: 'previous/mark', id: prev, status: { kind: 'rescoped', outcome: 'Half a runbook', ownerHint: 'Sam', due: '2026-10-20' } },
  'vote/cast': { type: 'vote/cast', theme },
  'vote/take': { type: 'vote/take', theme },
  'voting/close': { type: 'voting/close' },
  'topic/start': { type: 'topic/start', theme },
  'topic/extend': { type: 'topic/extend', ms: 120_000 },
  'topic/end': { type: 'topic/end' },
  'topic/note': { type: 'topic/note', theme, text: 'Agreed to split the deploy job' },
  'hand/raise': { type: 'hand/raise' },
  'hand/lower': { type: 'hand/lower', player },
  'action/draft': { type: 'action/draft', outcome: 'Cut deploy time in half', owner: { kind: 'outside', name: 'Sam' }, due: { kind: 'date', date: '2026-10-20' }, plant: true },
  'action/edit': {
    type: 'action/edit',
    id: action,
    patch: { outcome: 'Deploy in 10 minutes', owner: { kind: 'player', id: player }, due: { kind: 'none' }, link: '', progress: 'in progress' },
  },
  'action/plant': { type: 'action/plant', id: action, progress: 'in progress' },
  'action/remove': { type: 'action/remove', id: action },
  'confidence/vote': { type: 'confidence/vote', action, score: 4 },
  'confidence/close': { type: 'confidence/close' },
  'rating/give': { type: 'rating/give', score: 5 },
  'rating/close': { type: 'rating/close' },
  'nudge/dismiss': { type: 'nudge/dismiss' },
  'next/set': { type: 'next/set', player: null },
  'next/spin': { type: 'next/spin' },
  'crystal/place': { type: 'crystal/place', card },
  'crystal/clear': { type: 'crystal/clear' },
  'retro/finish': { type: 'retro/finish', header: 'Notes for the team page' },
  'facilitator/handover': { type: 'facilitator/handover', to: player },
  'player/remove': { type: 'player/remove', player },
  'authors/reveal': { type: 'authors/reveal' },
};

const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const samples = Object.values(SAMPLES);
const withPayload = samples.filter((s) => Object.keys(s).length > 1);

describe('playerEvent decode', () => {
  test.each(samples)('$type round-trips through JSON', (sample) => {
    expect(playerEvent.decode(wire(sample))).toEqual(sample);
  });

  test.each(withPayload)('$type fails when its first field has the wrong type', (sample) => {
    const [field] = Object.keys(sample).filter((k) => k !== 'type');
    expect(playerEvent.decode({ ...wire(sample) as object, [field!]: [[]] })).toBe(FAIL);
  });

  test.each(withPayload)('$type fails when its first field is missing', (sample) => {
    const [field] = Object.keys(sample).filter((k) => k !== 'type');
    const broken = wire(sample) as Record<string, unknown>;
    delete broken[field!];
    expect(playerEvent.decode(broken)).toBe(FAIL);
  });

  test.each(samples)('$type drops an unknown extra field', (sample) => {
    expect(playerEvent.decode({ ...(wire(sample) as object), author: player })).toEqual(sample);
  });

  test('hand/raise never carries a player: a player field is dropped, so the sender is always the one raised', () => {
    expect(playerEvent.decode({ type: 'hand/raise', player })).toEqual({ type: 'hand/raise' });
  });

  test('an all-optional patch decodes empty and keeps only the fields sent', () => {
    expect(playerEvent.decode({ type: 'action/edit', id: action, patch: {} })).toEqual({
      type: 'action/edit',
      id: action,
      patch: {},
    });
    expect(playerEvent.decode({ type: 'action/edit', id: action, patch: { owner: { kind: 'none' } } })).toEqual({
      type: 'action/edit',
      id: action,
      patch: { owner: { kind: 'none' } },
    });
    expect(playerEvent.decode({ type: 'action/edit', id: action, patch: { progress: 'done' } })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'action/edit', id: action, patch: { kind: 'decision' } })).toBe(FAIL);
  });

  test.each([
    { type: 'player/join', player, name: 'Ana', initials: 'AN', colour: '#F9E08B' },
    { type: 'player/presence', player, present: false },
    { type: 'facilitator/claim', player },
  ])('room event $type never decodes from a client', (event) => {
    expect(playerEvent.decode(event)).toBe(FAIL);
  });

  test.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', ''])('type %j is unknown', (type) => {
    expect(playerEvent.decode({ type })).toBe(FAIL);
  });

  test('ids must be 12 base64url characters, which keeps prototype keys out', () => {
    expect(playerEvent.decode({ type: 'vote/cast', theme: '__proto__' })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'vote/cast', theme: 'short' })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'vote/cast', theme: 'has spaces!!' })).toBe(FAIL);
  });

  test('numbers must be finite and moods must be on the scale', () => {
    expect(playerEvent.decode({ type: 'timer/set', durationMs: '60000' })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'mood/log', mood: 5 })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'mood/log', mood: '3' })).toBe(FAIL);
  });

  test('an action owner and due are one of their kinds, nothing else', () => {
    const edit = (patch: unknown) => ({ type: 'action/edit', id: action, patch });
    for (const patch of [{ owner: { kind: 'team' } }, { due: { kind: 'next-retro' } }]) expect(playerEvent.decode(edit(patch))).toEqual(edit(patch));
    for (const owner of ['Ben', null, { kind: 'player' }, { kind: 'player', id: 'Ben' }, { kind: 'outside' }, { kind: 'boss' }]) expect(playerEvent.decode(edit({ owner }))).toBe(FAIL);
    for (const due of ['2026-10-20', null, { kind: 'date' }, { kind: 'soon' }]) expect(playerEvent.decode(edit({ due }))).toBe(FAIL);
  });

  test('a theme starts from one or two cards', () => {
    expect(playerEvent.decode({ type: 'theme/create', name: 'x', cards: [card] })).toEqual({ type: 'theme/create', name: 'x', cards: [card] });
    expect(playerEvent.decode({ type: 'theme/create', name: 'x', cards: [] })).toBe(FAIL);
    expect(playerEvent.decode({ type: 'theme/create', name: 'x', cards: [card, other, card] })).toBe(FAIL);
  });

  test.each([null, 'card/add', 7, [], [{ type: 'card/add' }]])('non-object %j fails', (v) => {
    expect(playerEvent.decode(v)).toBe(FAIL);
  });
});
