import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { initialState } from '../retro/initial';
import { formatOf } from '../retro/formats';
import { project } from '../retro/project';
import { reduce } from '../retro/reduce';
import type { Action, ActionDue, ActionId, ActionOwner } from '../retro/types';
import {
  encode,
  encodeEvent,
  EVENT_FRAME_MAX,
  isEventId,
  newEntityId,
  newEventId,
  isFacToken,
  isPlayerToken,
  isRoomId,
  newFacToken,
  newPlayerToken,
  PALETTE,
  PALETTE_NAMES,
  parseClientMessage,
  parseCreateRequest,
  parseRoomCheck,
  parseServerMessage,
  PROTOCOL,
  roomIdOf,
  type ClientMessage,
  type EventId,
  type FacToken,
  type PlayerToken,
  type ServerMessage,
} from './protocol';
import type { CardId, Initials, PlayerId, ThemeId } from '../retro/types';
import { DEFAULT_EXTRAS } from '../toys/extras';
import { REACTIONS } from '../toys/reactions';

const A = 'AAAAAAAAAAAA' as PlayerId;
const TOKEN = 'Zm9vYmFyYmF6cXV4cXV1dw' as FacToken;
const CID = '00000000-0000-4000-8000-000000000001' as EventId;
const B = 'b_b-bbbbbbbb' as PlayerId;
const PT = 'cGxheWVydG9rZW5wbGF5ZQ' as PlayerToken;

describe('round trips', () => {
  const client: ClientMessage[] = [
    { type: 'join', protocol: PROTOCOL, token: PT, name: 'Ana', initials: 'AN' as Initials, colour: '#F9E08B' },
    { type: 'join', protocol: PROTOCOL, token: PT, name: 'Ana', initials: 'AN' as Initials, colour: '#F9E08B', facToken: TOKEN, reconnect: true },
    { type: 'pos', x: 1.25, y: 0.8, z: -3.5, ry: 3.14, moving: true },
    { type: 'claim', id: CID, facToken: TOKEN },
    { type: 'gather', id: CID },
  ];
  test.each(client)('client $type', (msg) => {
    expect(parseClientMessage(encode(msg))).toEqual(msg);
  });

  const server: ServerMessage[] = [
    {
      type: 'welcome',
      you: A,
      players: [
        { id: A, name: 'Ana', colour: '#F9E08B' },
        { id: B, name: 'Ben', colour: '#D7C4A3' },
      ],
      spawn: { x: -55, z: 55 },
    },
    { type: 'joined', player: { id: B, name: 'Ben', colour: '#A0E7E5' } },
    { type: 'snapshot', t: 1_700_000_000_123, players: [{ id: A, x: 2, y: 0.8, z: 3, ry: -1.57, moving: false }] },
    { type: 'snapshot', t: 5, players: [] },
    { type: 'left', id: B },
    { type: 'teleport', x: -6, z: 14 },
  ];
  test.each(server)('server $type', (msg) => {
    expect(parseServerMessage(encode(msg))).toEqual(msg);
  });

  test('pose numbers are rounded to 2 decimals on the wire', () => {
    const wire = encode({ type: 'pos', x: 1.23456, y: 0, z: -9.876, ry: 0.004, moving: false });
    expect(parseClientMessage(wire)).toEqual({ type: 'pos', x: 1.23, y: 0, z: -9.88, ry: 0, moving: false });
  });
});

describe('client parser rejects', () => {
  const rejected: [string, unknown][] = [
    ['non-string', { type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B' }],
    ['join without a token', JSON.stringify({ type: 'join', name: 'Ana', initials: 'AN', colour: '#F9E08B' })],
    ['join with a 129-bit token', JSON.stringify({ type: 'join', token: 'AAAAAAAAAAAAAAAAAAAAAB', name: 'Ana', initials: 'AN', colour: '#F9E08B' })],
    ['binary', new ArrayBuffer(4)],
    ['bad json', '{"type":'],
    ['array', '[]'],
    ['unknown type', JSON.stringify({ type: 'card', text: 'x' })],
    ['server type from a client', JSON.stringify({ type: 'left', id: A })],
    ['oversized frame', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B', pad: 'x'.repeat(600) })],
    ['empty name', JSON.stringify({ type: 'join', token: PT, name: '   ', initials: 'AN', colour: '#F9E08B' })],
    ['long name', JSON.stringify({ type: 'join', token: PT, name: 'x'.repeat(25), initials: 'AN', colour: '#F9E08B' })],
    ['colour off palette', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#000000' })],
    ['lowercase colour', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#f9e08b' })],
    ['missing initials', JSON.stringify({ type: 'join', token: PT, name: 'Ana', colour: '#F9E08B' })],
    ['one initial', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'A', colour: '#F9E08B' })],
    ['four initials', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'ANAM', colour: '#F9E08B' })],
    ['punctuation in initials', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'A.', colour: '#F9E08B' })],
    ['non-string initials', JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 12, colour: '#F9E08B' })],
    ['missing coordinate', JSON.stringify({ type: 'pos', x: 1, y: 0, ry: 0, moving: true })],
    ['string coordinate', JSON.stringify({ type: 'pos', x: '1', y: 0, z: 0, ry: 0, moving: true })],
    ['huge coordinate', JSON.stringify({ type: 'pos', x: 1e5, y: 0, z: 0, ry: 0, moving: true })],
    ['non-boolean moving', JSON.stringify({ type: 'pos', x: 1, y: 0, z: 0, ry: 0, moving: 1 })],
    ['claim without a token', JSON.stringify({ type: 'claim', id: CID })],
    ['claim with a short token', JSON.stringify({ type: 'claim', id: CID, facToken: 'abc' })],
    ['claim with a 129-bit token', JSON.stringify({ type: 'claim', id: CID, facToken: 'AAAAAAAAAAAAAAAAAAAAAB' })],
    ['claim without an id', JSON.stringify({ type: 'claim', facToken: TOKEN })],
    ['gather with a bad id', JSON.stringify({ type: 'gather', id: 'x' })],
  ];
  test.each(rejected)('%s', (_label, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });

  test('NaN from the wire cannot get through', () => {
    expect(parseClientMessage('{"type":"pos","x":NaN,"y":0,"z":0,"ry":0,"moving":true}')).toBeNull();
  });

  test('a name is trimmed and stripped of control characters', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', token: PT, name: '  A\u0007na\n ', initials: 'AN', colour: '#F9E08B' }))).toEqual({
      type: 'join',
      protocol: 1,
      token: PT,
      name: 'Ana',
      initials: 'AN',
      colour: '#F9E08B',
    });
  });

  test.each([['short', 'abc'], ['129-bit', 'AAAAAAAAAAAAAAAAAAAAAB'], ['non-string', 7], ['null', null]])(
    'a join with a %s facilitator token is read as a join without one',
    (_label, facToken) => {
      const join = { type: 'join', protocol: PROTOCOL, token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B' };
      expect(parseClientMessage(JSON.stringify({ ...join, facToken }))).toEqual(join);
    },
  );

  test('initials are trimmed and uppercased by the reducer parser', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: ' am ', colour: '#F9E08B' }))).toEqual({
      type: 'join',
      protocol: 1,
      token: PT,
      name: 'Ana',
      initials: 'AM',
      colour: '#F9E08B',
    });
  });

  test('unknown fields are not copied through', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B', id: A }))).toEqual({
      type: 'join',
      protocol: 1,
      token: PT,
      name: 'Ana',
      initials: 'AN',
      colour: '#F9E08B',
    });
  });
});

describe('server parser rejects', () => {
  const rejected: [string, string][] = [
    ['unknown type', JSON.stringify({ type: 'retro', state: {} })],
    ['welcome without you', JSON.stringify({ type: 'welcome', players: [], spawn: { x: 0, z: 0 } })],
    ['welcome without a spawn', JSON.stringify({ type: 'welcome', you: A, players: [] })],
    ['welcome with a malformed player', JSON.stringify({ type: 'welcome', you: A, players: [{ id: A, name: '' }] })],
    ['joined with an off-palette colour', JSON.stringify({ type: 'joined', player: { id: B, name: 'Ben', colour: 'red' } })],
    ['snapshot without t', JSON.stringify({ type: 'snapshot', players: [] })],
    ['snapshot with a bad id', JSON.stringify({ type: 'snapshot', t: 1, players: [{ id: 'x', x: 0, y: 0, z: 0, ry: 0, moving: false }] })],
    ['left with a bad id', JSON.stringify({ type: 'left', id: 42 })],
    ['teleport without z', JSON.stringify({ type: 'teleport', x: 1 })],
    ['teleport off the map', JSON.stringify({ type: 'teleport', x: 1e5, z: 0 })],
  ];
  test.each(rejected)('%s', (_label, raw) => {
    expect(parseServerMessage(raw)).toBeNull();
  });
});

describe('deploy skew', () => {
  const joinAt = (protocol: unknown) => JSON.stringify({ type: 'join', protocol, token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B' });
  const protocolOf = (raw: string) => {
    const msg = parseClientMessage(raw);
    return msg?.type === 'join' ? msg.protocol : null;
  };

  test('a join with no protocol is protocol 1, every page deployed before it was sent', () => {
    expect(protocolOf(JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B' }))).toBe(1);
  });

  // 0 must parse: it is the only number below the window, and the server refuses it as outdated.
  test.each([0, 2, 3])('a join at protocol %d parses', (protocol) => {
    expect(protocolOf(joinAt(protocol))).toBe(protocol);
  });

  test.each([['a string', 'x'], ['a fraction', 1.5], ['a negative', -1], ['null', null]])('a join whose protocol is %s does not parse', (_label, protocol) => {
    expect(parseClientMessage(joinAt(protocol))).toBeNull();
  });

  test('outdated is a final refusal the client reads', () => {
    expect(parseServerMessage(encode({ type: 'refused', reason: 'outdated' }))).toEqual({ type: 'refused', reason: 'outdated' });
  });

  test('a refusal reason the client does not know is unrecognised, never dropped', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'refused', reason: 'from-the-future' }))).toEqual({ type: 'refused', reason: 'unrecognised' });
    expect(parseServerMessage(JSON.stringify({ type: 'refused' }))).toBeNull();
  });
});

describe('ids', () => {
  test('a room id derived from a facilitator token is 128 bits in 22 base64url characters', async () => {
    const ids = await Promise.all(Array.from({ length: 200 }, () => roomIdOf(newFacToken())));
    for (const id of ids) {
      expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(isRoomId(id)).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(await roomIdOf(TOKEN)).toBe(await roomIdOf(TOKEN));
  });

  test('a new player token is 128 random bits', () => {
    const tokens = Array.from({ length: 200 }, newPlayerToken);
    for (const t of tokens) expect(isPlayerToken(t)).toBe(true);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  test('a create request carries exactly one facilitator token', () => {
    expect(parseCreateRequest(JSON.stringify({ facToken: TOKEN }))).toBe(TOKEN);
    expect(parseCreateRequest(JSON.stringify({ facToken: 'AAAAAAAAAAAAAAAAAAAAAB' }))).toBeNull();
    expect(parseCreateRequest('{"facToken":')).toBeNull();
    expect(parseCreateRequest('{}')).toBeNull();
  });

  test('isRoomId rejects anything that is not exactly 128 bits', () => {
    expect(isRoomId('AAAAAAAAAAAAAAAAAAAAAB')).toBe(false);
    expect(isRoomId('AAAAAAAAAAAAAAAAAAAAA')).toBe(false);
    expect(isRoomId('AAAAAAAAAAAAAAAAAAAAAAA')).toBe(false);
    expect(isRoomId('AAAAAAAAAAAAAAAAAAAA+A')).toBe(false);
    expect(isRoomId('AAAAAAAAAAAAAAAAAAAAAg')).toBe(true);
  });

  test('a new facilitator token is 128 random bits in the room id shape', () => {
    const tokens = Array.from({ length: 200 }, newFacToken);
    for (const t of tokens) expect(isFacToken(t)).toBe(true);
    expect(new Set(tokens).size).toBe(tokens.length);
    expect(isFacToken('AAAAAAAAAAAAAAAAAAAAAB')).toBe(false);
  });

  test('a claim keeps only its id and token', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'claim', id: CID, facToken: TOKEN, player: A }))).toEqual({
      type: 'claim',
      id: CID,
      facToken: TOKEN,
    });
  });

  test('a new entity id parses as a player id', () => {
    expect(parseServerMessage(encode({ type: 'left', id: newEntityId() as PlayerId }))).not.toBeNull();
  });
});

test('PALETTE matches the T32 presets in order, with their names', () => {
  const spec = JSON.parse(readFileSync(join(import.meta.dirname, '../../art/house-head/spec.json'), 'utf8'));
  const presets = (Array.isArray(spec) ? spec : spec.presets) as { name: string; colour: string }[];
  expect([...PALETTE]).toEqual(presets.map((p) => p.colour));
  expect(PALETTE.map((c) => PALETTE_NAMES[c])).toEqual(presets.map((p) => p.name));
});

const EID = '0b6c8a52-3f1e-4d2a-9c7b-5e4f3a2b1c0d' as EventId;

function sampleView() {
  const joined = reduce(
    initialState(),
    { type: 'player/join', player: A, name: 'Ana', initials: 'AN', colour: '#F9E08B' },
    { kind: 'room' },
    { now: 0, ids: newEntityId, random: () => 0.5 },
  );
  if (!joined.ok) throw new Error(joined.error.code);
  return project(joined.value, A);
}

describe('the check before joining', () => {
  test('reads open and the taken colours, and nothing else as an answer', () => {
    const taken = [PALETTE[0], PALETTE[2]];
    expect(parseRoomCheck(JSON.stringify({ open: true, taken }))).toEqual({ open: true, taken });
    for (const bad of ['Not found', '{}', '{"open":true}', '{"open":"yes","taken":[]}', '{"open":true,"taken":["red"]}']) expect(parseRoomCheck(bad), bad).toBeNull();
  });
});

describe('retro messages', () => {
  test('an event round-trips with a decoded body', () => {
    const msg: ClientMessage = { type: 'event', id: EID, event: { type: 'card/add', column: 'well', text: 'Pairing helped' } };
    expect(parseClientMessage(encode(msg))).toEqual(msg);
  });

  test('an event whose body fails to decode is malformed, keeping its id', () => {
    const raw = JSON.stringify({ type: 'event', id: EID, event: { type: 'player/join', player: A, name: 'x', initials: 'XX', colour: '#F9E08B' } });
    expect(parseClientMessage(raw)).toEqual({ type: 'malformed', id: EID });
  });

  test('an event without a readable id parses to nothing', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'event', id: 'not-a-uuid', event: { type: 'phase/advance' } }))).toBeNull();
  });

  test('event frames may exceed 512 characters, up to EVENT_FRAME_MAX', () => {
    const items = Array.from({ length: 20 }, () => ({ text: 'x'.repeat(200), ownerHint: '', due: '' }));
    const frame = encodeEvent(EID, { type: 'previous/set', items });
    expect(frame!.length).toBeGreaterThan(512);
    expect(parseClientMessage(frame)).toMatchObject({ type: 'event', id: EID });
  });

  test('an event frame over EVENT_FRAME_MAX is refused before it is parsed', () => {
    const items = Array.from({ length: 80 }, () => ({ text: 'x'.repeat(200), ownerHint: '', due: '' }));
    const raw = encode({ type: 'event', id: EID, event: { type: 'previous/set', items } });
    expect(raw.length).toBeGreaterThan(EVENT_FRAME_MAX);
    expect(encodeEvent(EID, { type: 'previous/set', items })).toBeNull();
    expect(parseClientMessage(raw)).toBeNull();
    expect(parseClientMessage('{'.repeat(EVENT_FRAME_MAX + 1))).toBeNull();
  });

  test('a join or pos over 512 characters is still refused', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'pos', x: 0, y: 0, z: 0, ry: 0, moving: false, pad: 'x'.repeat(600) }))).toBeNull();
  });

  const server: ServerMessage[] = [
    { type: 'refused', reason: 'room-full' },
    { type: 'refused', reason: 'room-closed' },
    { type: 'refused', reason: 'removed' },
    { type: 'refused', reason: 'replaced' },
    { type: 'refused', reason: 'reclaimed' },
    { type: 'refused', reason: 'colour-taken', free: ['#A8E6C4', '#D7C4A3'] },
    { type: 'ack', id: EID },
    { type: 'reject', id: EID, reason: { code: 'wrong-phase', opensIn: ['gather', 'cluster'] } },
    { type: 'reject', id: EID, reason: { code: 'malformed' } },
    { type: 'nudge', cardId: 'Zm9vYmFyYmF6' as CardId },
    { type: 'nudge', cardId: null },
  ];
  test.each(server)('server $type round-trips', (msg) => {
    expect(parseServerMessage(encode(msg))).toEqual(msg);
  });

  test('a view round-trips', () => {
    const msg: ServerMessage = { type: 'view', version: 3, view: sampleView() };
    expect(parseServerMessage(encode(msg))).toEqual(msg);
  });

  // Until the site is deployed with T88, a site from before it reads these frames and sends the patches below.
  describe('actions across T88', () => {
    const owners: ActionOwner[] = [{ kind: 'team' }, { kind: 'player', id: A }, { kind: 'outside', name: 'Sam' }, { kind: 'none' }];
    const dues: ActionDue[] = [{ kind: 'next-retro' }, { kind: 'date', date: '2026-10-20' }, { kind: 'none' }];
    const actions = owners.flatMap((owner) =>
      dues.flatMap((due): Action[] => {
        const common = { id: 'action-aaaaa' as ActionId, kind: 'action', outcome: 'x', owner, due, link: '', from: null, dueHint: 'next sprint' } as const;
        return [{ ...common, stage: 'draft' }, { ...common, stage: 'planted', progress: 'in progress' }];
      }),
    );
    const msg: ServerMessage = { type: 'view', version: 1, view: { ...sampleView(), actions } };

    test('every owner and due round-trips, and the frame holds them as text or null', () => {
      const raw = encode(msg);
      expect(parseServerMessage(raw)).toEqual(msg);
      const sent: { owner: unknown; ownerHint: unknown; due: unknown }[] = JSON.parse(raw).view.actions;
      for (const a of sent) for (const v of [a.owner, a.due]) expect(v === null || typeof v === 'string').toBe(true);
      const drafts = sent.filter((a) => !('progress' in a));
      expect(drafts.filter((_, i) => i % 3 === 0).map((a) => [a.owner, a.ownerHint])).toEqual([['suggested', 'the team'], [A, ''], ['suggested', 'Sam'], [null, '']]);
      expect(drafts.slice(0, 3).map((a) => a.due)).toEqual(['next retro', '2026-10-20', null]);
    });

    test('each kind round-trips, and a planted insight reads as not started to a page that prints it', () => {
      const text = { outcome: 'x', link: 'https://example.com', from: null };
      const insight = { ...text, kind: 'insight', owner: { kind: 'none' }, due: { kind: 'none' }, dueHint: '' } as const;
      const kinds: Action[] = [
        { ...text, id: 'action-aaaaa' as ActionId, kind: 'experiment', stage: 'planted', owner: { kind: 'team' }, due: { kind: 'next-retro' }, dueHint: '', progress: 'in progress' },
        { ...insight, id: 'action-bbbbb' as ActionId, stage: 'planted' },
        { ...insight, id: 'action-ccccc' as ActionId, stage: 'draft' },
      ];
      const sent: ServerMessage = { type: 'view', version: 1, view: { ...sampleView(), actions: kinds } };
      const raw = encode(sent);
      expect(parseServerMessage(raw)).toStrictEqual(sent);
      const [, planted, draft] = JSON.parse(raw).view.actions;
      expect(planted).toMatchObject({ owner: null, ownerHint: '', due: null, progress: 'not started' });
      expect(draft).not.toHaveProperty('progress');
    });

    test('an action from a room server before T90 reads as an action', () => {
      const [{ kind: _kind, ...old }] = JSON.parse(encode(msg)).view.actions;
      const read = parseServerMessage(JSON.stringify({ ...msg, view: { ...msg.view, actions: [old] } }));
      expect(read?.type === 'view' && read.view.actions).toEqual([actions[0]]);
    });

    test('a frame already in the new shape parses unchanged', () => {
      expect(parseServerMessage(JSON.stringify(msg))).toEqual(msg);
    });

    test.each([
      [{ owner: A }, { owner: { kind: 'player', id: A } }],
      [{ owner: 'suggested', link: 'x' }, { link: 'x' }],
      [{ owner: null }, { owner: { kind: 'none' } }],
      [{ due: 'next retro' }, { due: { kind: 'next-retro' } }],
      [{ due: null }, { due: { kind: 'none' } }],
      [{ due: '' }, { due: { kind: 'none' } }],
      [{ due: '2026-10-20' }, { due: { kind: 'date', date: '2026-10-20' } }],
      [{ owner: { kind: 'team' }, due: { kind: 'none' } }, { owner: { kind: 'team' }, due: { kind: 'none' } }],
    ])('the edit patch %j reads as %j', (patch, want) => {
      const event = { type: 'action/edit', id: 'action-aaaaa' };
      expect(parseClientMessage(JSON.stringify({ type: 'event', id: EID, event: { ...event, patch } }))).toEqual({ type: 'event', id: EID, event: { ...event, patch: want } });
    });

    test('an owner that is no player id is malformed in either shape', () => {
      for (const owner of ['Ben', { kind: 'player', id: 'Ben' }]) {
        const raw = JSON.stringify({ type: 'event', id: EID, event: { type: 'action/edit', id: 'action-aaaaa', patch: { owner } } });
        expect(parseClientMessage(raw)).toEqual({ type: 'malformed', id: EID });
      }
    });
  });

  test('a view from a room server before T69 reads as an empty hands queue', () => {
    const { hands: _hands, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && msg.view.hands).toEqual([]);
  });

  test('a view from a room server before T66 reads as counts of unknown age', () => {
    const { pendingAt: _at, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && msg.view.pendingAt).toBeNull();
  });

  test('a view from a room server before T85 reads as no topic notes', () => {
    const { topicNotes: _notes, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && msg.view.topicNotes).toEqual({});
  });

  test('a view from a room server before T82 reads as the classic format, fixed', () => {
    const { format: _f, formatOpen: _o, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && [msg.view.format, msg.view.formatOpen]).toEqual([formatOf('classic'), false]);
  });

  test('a view from a room server before T83 reads as no health check', () => {
    const { health: _h, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && msg.view.health).toEqual({ kind: 'off' });
  });

  test('a view from a room server before T84 reads as no wrap-up answers', () => {
    const { confidence: _c, rating: _r, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && [msg.view.confidence, msg.view.rating]).toEqual([
      { kind: 'open', answered: 0, mine: {} },
      { kind: 'open', answered: 0, mine: null },
    ]);
  });

  test('a signpost from a room server before T91 reads as a new action', () => {
    const old = { id: 'prev00000001', text: 'Write the runbook', ownerHint: 'Sam', due: '', status: { kind: 'open' } };
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: { ...sampleView(), previous: [old] } }));
    expect(msg?.type === 'view' && msg.view.previous).toEqual([{ ...old, kind: 'action', waited: 0 }]);
  });

  test('a view from a room server before T93 keeps the nudge away, since that server cannot dismiss it', () => {
    const { nudgeDismissed: _n, ...old } = sampleView();
    const msg = parseServerMessage(JSON.stringify({ type: 'view', version: 1, view: old }));
    expect(msg?.type === 'view' && msg.view.nudgeDismissed).toBe(true);
  });

  const rejected: [string, string][] = [
    ['view with version 0', JSON.stringify({ type: 'view', version: 0, view: sampleView() })],
    ['view with a fractional version', JSON.stringify({ type: 'view', version: 1.5, view: sampleView() })],
    ['view without you', JSON.stringify({ type: 'view', version: 1, view: { ...sampleView(), you: null } })],
    ['view in an unknown phase', JSON.stringify({ type: 'view', version: 1, view: { ...sampleView(), phase: 'party' } })],
    ['reject with an unknown code', JSON.stringify({ type: 'reject', id: EID, reason: { code: 'nope' } })],
    ['reject with a prototype code', JSON.stringify({ type: 'reject', id: EID, reason: { code: 'constructor' } })],
    ['ack with a bad id', JSON.stringify({ type: 'ack', id: 'abc' })],
    ['colour-taken without free colours', JSON.stringify({ type: 'refused', reason: 'colour-taken' })],
    ['colour-taken with none free', JSON.stringify({ type: 'refused', reason: 'colour-taken', free: [] })],
    ['colour-taken with an off-palette colour', JSON.stringify({ type: 'refused', reason: 'colour-taken', free: ['red'] })],
    ['nudge without a card', JSON.stringify({ type: 'nudge' })],
    ['nudge with a malformed card id', JSON.stringify({ type: 'nudge', cardId: '__proto__' })],
    ['nudge with a non-string card id', JSON.stringify({ type: 'nudge', cardId: 12 })],
  ];
  test.each(rejected)('rejects %s', (_label, raw) => {
    expect(parseServerMessage(raw)).toBeNull();
  });

  test('ids: event ids are UUIDs, entity ids are 12 base64url characters', () => {
    expect(isEventId(newEventId())).toBe(true);
    expect(newEntityId()).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });
});

describe('toy messages', () => {
  const CARD = 'cardAAAAAAAA' as CardId;
  const toy = { kind: 'card', id: CARD } as const;
  const v = { x: 1.5, y: 2, z: -3 };

  test.each<ClientMessage>([
    { type: 'grab', id: CID, toy },
    { type: 'grab', id: CID, toy: { kind: 'ball', id: 'ball' } },
    { type: 'grab', id: CID, toy: { kind: 'plane', id: 'p0' } },
    { type: 'grab', id: CID, toy: { kind: 'plane', id: 'p15' } },
    { type: 'drop', id: CID },
    { type: 'throw', id: CID, from: v, v },
    { type: 'extras', id: CID, extras: { grab: false } },
    { type: 'extras', id: CID, extras: { emotes: true, raiseHand: false, throwables: true, celebrations: false, grab: true, throwPlayers: true } },
  ])('client $type round-trips under 512 characters', (msg) => {
    const wire = encode(msg);
    expect(wire.length).toBeLessThan(512);
    expect(parseClientMessage(wire)).toEqual(msg);
  });

  test('a toys frame round-trips with rounded numbers', () => {
    const msg: ServerMessage = {
      type: 'toys',
      extras: DEFAULT_EXTRAS,
      carried: [
        { at: 'held', toy, holder: A },
        { at: 'thrown', toy: { kind: 'card', id: 'cardBBBBBBBB' as CardId }, from: v, v, land: { x: 4.567, y: 0, z: 1 }, flightMs: 812.4, wet: false, elapsed: 30.6 },
      ],
    };
    expect(parseServerMessage(encode(msg))).toEqual({
      ...msg,
      carried: [msg.carried[0], { ...msg.carried[1], land: { x: 4.57, y: 0, z: 1 }, flightMs: 812, elapsed: 31 }],
    });
  });

  test('a toys entry of an unknown kind is skipped, while missing or bad extras reject the frame', () => {
    const raw = JSON.stringify({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [{ at: 'held', toy: { kind: 'pencil', id: 'p' }, holder: A }, { at: 'held', toy, holder: A }] });
    expect(parseServerMessage(raw)).toEqual({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [{ at: 'held', toy, holder: A }] });
    expect(parseServerMessage(JSON.stringify({ type: 'toys', on: true, carried: [] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: 'toys', extras: { ...DEFAULT_EXTRAS, grab: 'on' }, carried: [] }))).toBeNull();
  });

  test('toy fields beyond the known ones are not copied', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'grab', id: CID, toy: { ...toy, author: A }, pad: 1 }))).toEqual({ type: 'grab', id: CID, toy });
    for (const known of [{ kind: 'ball', id: 'ball' }, { kind: 'plane', id: 'p3' }] as const) {
      const noisy = { ...known, author: A, text: 'hello', colour: '#ffffff' };
      expect(parseClientMessage(JSON.stringify({ type: 'grab', id: CID, toy: noisy }))).toEqual({ type: 'grab', id: CID, toy: known });
      expect(parseServerMessage(JSON.stringify({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [{ at: 'held', toy: noisy, holder: A }] }))).toEqual({
        type: 'toys',
        extras: DEFAULT_EXTRAS,
        carried: [{ at: 'held', toy: known, holder: A }],
      });
    }
  });

  test.each([
    ['grab of a non-card kind', { type: 'grab', id: CID, toy: { kind: 'pencil', id: CARD } }],
    ['grab with a malformed id', { type: 'grab', id: CID, toy: { kind: 'card', id: '__proto__' } }],
    ['grab of a plane past the last', { type: 'grab', id: CID, toy: { kind: 'plane', id: 'p16' } }],
    ['grab of a plane with a padded id', { type: 'grab', id: CID, toy: { kind: 'plane', id: 'p01' } }],
    ['grab of a plane with a numeric id', { type: 'grab', id: CID, toy: { kind: 'plane', id: 0 } }],
    ['grab of a second ball', { type: 'grab', id: CID, toy: { kind: 'ball', id: 'ball2' } }],
    ['throw with a huge velocity component', { type: 'throw', id: CID, from: v, v: { x: 1e5, y: 0, z: 0 } }],
    ['the retired grabbing flag', { type: 'grabbing', id: CID, on: true }],
    ['extras with a string value', { type: 'extras', id: CID, extras: { grab: 'off' } }],
    ['extras with an unknown key', { type: 'extras', id: CID, extras: { grab: false, eggs: false } }],
    ['extras with no key', { type: 'extras', id: CID, extras: {} }],
    ['extras without an id', { type: 'extras', extras: { grab: false } }],
    ['drop without an id', { type: 'drop' }],
  ])('rejects %s', (_label, frame) => {
    expect(parseClientMessage(JSON.stringify(frame))).toBeNull();
  });

  test('toy reject codes parse', () => {
    for (const code of ['toys-off', 'toy-unavailable', 'hands-full', 'not-holding', 'bad-throw']) {
      expect(parseServerMessage(JSON.stringify({ type: 'reject', id: CID, reason: { code } }))).not.toBeNull();
    }
  });
});

describe('player carry messages (T41)', () => {
  const B = 'bbbbbbbbbbbb' as PlayerId;
  const v = { x: 1.234, y: 9, z: -3 };

  test.each<ClientMessage>([
    { type: 'grabPlayer', id: CID, target: B },
    { type: 'throwPlayer', id: CID, target: B, v: { x: 1.23, y: 9, z: -3 } },
    { type: 'release', id: CID, target: B },
    { type: 'struggle', id: CID },
    { type: 'climb', id: CID, onto: B },
    { type: 'busy', busy: true },
  ])('client $type round-trips under 512 characters', (msg) => {
    const wire = encode(msg);
    expect(wire.length).toBeLessThan(512);
    expect(parseClientMessage(wire)).toEqual(msg);
  });

  test('a throw velocity is rounded on the wire', () => {
    expect(parseClientMessage(encode({ type: 'throwPlayer', id: CID, target: B, v }))).toMatchObject({ v: { x: 1.23, y: 9, z: -3 } });
  });

  test.each([
    ['grabPlayer with a malformed target', { type: 'grabPlayer', id: CID, target: 'x' }],
    ['throwPlayer without a velocity', { type: 'throwPlayer', id: CID, target: B }],
    ['struggle without an id', { type: 'struggle' }],
    ['busy with a string flag', { type: 'busy', busy: 'yes' }],
  ])('rejects %s', (_label, frame) => {
    expect(parseClientMessage(JSON.stringify(frame))).toBeNull();
  });

  test('riders ride the toys frame only when someone rides', () => {
    const riders = [{ rider: B, mount: A }];
    expect(encode({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [] })).not.toContain('riders');
    expect(parseServerMessage(encode({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], riders }))).toEqual({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], riders });
    expect(parseServerMessage(JSON.stringify({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], riders: [{ rider: A, mount: A }] }))).toBeNull();
  });

  test('launch round-trips with a rounded impulse', () => {
    expect(parseServerMessage(encode({ type: 'launch', player: B, v }))).toEqual({ type: 'launch', player: B, v: { x: 1.23, y: 9, z: -3 } });
  });

  test('player reject codes parse', () => {
    for (const code of ['player-unavailable', 'not-carrying']) {
      expect(parseServerMessage(JSON.stringify({ type: 'reject', id: CID, reason: { code } }))).not.toBeNull();
    }
  });
});

describe('reactions (T68)', () => {
  const THEME = 'themeAAAAAAA' as ThemeId;
  const CARD = 'cardAAAAAAAA' as CardId;
  const toys = (reactionCounts?: unknown) => JSON.stringify({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], reactionCounts });
  const bare = { type: 'toys', extras: DEFAULT_EXTRAS, carried: [] };

  test.each(REACTIONS.flatMap((reaction) => (['head', 'board'] as const).map((on) => ({ type: 'react', id: CID, reaction, on }) as const)))(
    '$reaction on the $on round-trips',
    (msg) => {
      expect(parseClientMessage(encode(msg))).toEqual(msg);
    },
  );

  test.each([
    ['no id', { type: 'react', reaction: 'clap', on: 'head' }],
    ['an unknown reaction', { type: 'react', id: CID, reaction: 'boo', on: 'head' }],
    ['an inherited name', { type: 'react', id: CID, reaction: 'constructor', on: 'head' }],
    ['no place', { type: 'react', id: CID, reaction: 'clap' }],
    ['an unknown place', { type: 'react', id: CID, reaction: 'clap', on: 'both' }],
  ])('a react with %s is dropped', (_label, frame) => {
    expect(parseClientMessage(JSON.stringify(frame))).toBeNull();
  });

  test('a react keeps only what it knows: a client cannot name a player or a target', () => {
    const msg = { type: 'react', id: CID, reaction: 'clap', on: 'board' };
    expect(parseClientMessage(JSON.stringify({ ...msg, player: A, target: { kind: 'topic', theme: THEME } }))).toEqual(msg);
  });

  test('a reaction round-trips, and one this page does not know is dropped', () => {
    const msg = { type: 'reaction', player: A, reaction: 'heart' } as const;
    expect(parseServerMessage(encode(msg))).toEqual(msg);
    expect(parseServerMessage(JSON.stringify({ ...msg, reaction: 'boo' }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...msg, player: 'x' }))).toBeNull();
  });

  test.each([{ kind: 'topic', theme: THEME }, { kind: 'crystal', card: CARD }] as const)('counts for a $kind ride the toys frame, with or without riders', (target) => {
    const reactionCounts = { target, counts: { wave: 1, heart: 12 } };
    for (const riders of [undefined, [{ rider: B, mount: A }]]) {
      const msg: ServerMessage = { type: 'toys', extras: DEFAULT_EXTRAS, carried: [], ...(riders ? { riders } : {}), reactionCounts };
      expect(parseServerMessage(encode(msg))).toEqual(msg);
    }
    expect(encode({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [] })).not.toContain('reactionCounts');
  });

  test.each([
    ['an unknown target', { target: { kind: 'flag', action: CARD }, counts: { clap: 1 } }],
    ['a bad theme id', { target: { kind: 'topic', theme: '__proto__' }, counts: { clap: 1 } }],
    ['a bad card id', { target: { kind: 'crystal', card: 7 }, counts: { clap: 1 } }],
    ['no target', { counts: { clap: 1 } }],
    ['no counts', { target: { kind: 'topic', theme: THEME } }],
    ['a string', 'clap'],
    ['null', null],
  ])('counts with %s are left out and the rest of the frame stands', (_label, counts) => {
    expect(parseServerMessage(toys(counts))).toEqual(bare);
  });

  test('a reaction or number this page cannot read is skipped, and nothing extra is copied', () => {
    const target = { kind: 'topic', theme: THEME };
    const counts = { clap: 2, boo: 3, wave: 0, laugh: -1, thinking: 1.5, heart: '4', plusOne: 1e300 };
    expect(parseServerMessage(toys({ target: { ...target, player: A }, counts, player: A }))).toEqual({ ...bare, reactionCounts: { target, counts: { clap: 2 } } });
  });

  // What a page from before T68 does with both of its messages, and a room server from before it with react.
  test('a frame type nobody knows is dropped, and a toys field nobody knows is ignored', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'from-the-future', player: A }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'from-the-future', id: CID }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...bare, fromTheFuture: { target: 1 } }))).toEqual(bare);
  });

  test('too-soon parses as a reason', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'reject', id: CID, reason: { code: 'too-soon' } }))).not.toBeNull();
  });
});
