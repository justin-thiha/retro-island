import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { initialState } from '../retro/initial';
import { project } from '../retro/project';
import { reduce } from '../retro/reduce';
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
  parseServerMessage,
  roomIdOf,
  type ClientMessage,
  type EventId,
  type FacToken,
  type PlayerToken,
  type ServerMessage,
} from './protocol';
import type { CardId, Initials, PlayerId } from '../retro/types';

const A = 'AAAAAAAAAAAA' as PlayerId;
const TOKEN = 'Zm9vYmFyYmF6cXV4cXV1dw' as FacToken;
const CID = '00000000-0000-4000-8000-000000000001' as EventId;
const B = 'b_b-bbbbbbbb' as PlayerId;
const PT = 'cGxheWVydG9rZW5wbGF5ZQ' as PlayerToken;

describe('round trips', () => {
  const client: ClientMessage[] = [
    { type: 'join', token: PT, name: 'Ana', initials: 'AN' as Initials, colour: '#F9E08B' },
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
      token: PT,
      name: 'Ana',
      initials: 'AN',
      colour: '#F9E08B',
    });
  });

  test('initials are trimmed and uppercased by the reducer parser', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: ' am ', colour: '#F9E08B' }))).toEqual({
      type: 'join',
      token: PT,
      name: 'Ana',
      initials: 'AM',
      colour: '#F9E08B',
    });
  });

  test('unknown fields are not copied through', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', token: PT, name: 'Ana', initials: 'AN', colour: '#F9E08B', id: A }))).toEqual({
      type: 'join',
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

  const rejected: [string, string][] = [
    ['view with version 0', JSON.stringify({ type: 'view', version: 0, view: sampleView() })],
    ['view with a fractional version', JSON.stringify({ type: 'view', version: 1.5, view: sampleView() })],
    ['view without you', JSON.stringify({ type: 'view', version: 1, view: { ...sampleView(), you: null } })],
    ['view in an unknown phase', JSON.stringify({ type: 'view', version: 1, view: { ...sampleView(), phase: 'party' } })],
    ['reject with an unknown code', JSON.stringify({ type: 'reject', id: EID, reason: { code: 'nope' } })],
    ['reject with a prototype code', JSON.stringify({ type: 'reject', id: EID, reason: { code: 'constructor' } })],
    ['ack with a bad id', JSON.stringify({ type: 'ack', id: 'abc' })],
    ['refused for an unknown reason', JSON.stringify({ type: 'refused', reason: 'bored' })],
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
    { type: 'drop', id: CID },
    { type: 'throw', id: CID, from: v, v },
    { type: 'grabbing', id: CID, on: false },
  ])('client $type round-trips under 512 characters', (msg) => {
    const wire = encode(msg);
    expect(wire.length).toBeLessThan(512);
    expect(parseClientMessage(wire)).toEqual(msg);
  });

  test('a toys frame round-trips with rounded numbers', () => {
    const msg: ServerMessage = {
      type: 'toys',
      on: true,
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

  test('a toys entry of an unknown kind is skipped, not fatal', () => {
    const raw = JSON.stringify({ type: 'toys', on: true, carried: [{ at: 'held', toy: { kind: 'pencil', id: 'p' }, holder: A }, { at: 'held', toy, holder: A }] });
    expect(parseServerMessage(raw)).toEqual({ type: 'toys', on: true, carried: [{ at: 'held', toy, holder: A }] });
  });

  test('toy fields beyond the known ones are not copied', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'grab', id: CID, toy: { ...toy, author: A }, pad: 1 }))).toEqual({ type: 'grab', id: CID, toy });
  });

  test.each([
    ['grab of a non-card kind', { type: 'grab', id: CID, toy: { kind: 'pencil', id: CARD } }],
    ['grab with a malformed id', { type: 'grab', id: CID, toy: { kind: 'card', id: '__proto__' } }],
    ['throw with a huge velocity component', { type: 'throw', id: CID, from: v, v: { x: 1e5, y: 0, z: 0 } }],
    ['grabbing with a string flag', { type: 'grabbing', id: CID, on: 'off' }],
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
    expect(encode({ type: 'toys', on: true, carried: [] })).not.toContain('riders');
    expect(parseServerMessage(encode({ type: 'toys', on: true, carried: [], riders }))).toEqual({ type: 'toys', on: true, carried: [], riders });
    expect(parseServerMessage(JSON.stringify({ type: 'toys', on: true, carried: [], riders: [{ rider: A, mount: A }] }))).toBeNull();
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
