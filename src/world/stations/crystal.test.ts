import { DEFAULT_MINUTES, DEFAULT_RULES } from '../../retro/plan';
import { describe, expect, test } from 'vitest';
import type { PlayerView, PublicCard } from '../../retro/project';
import { formatOf, type ColumnId } from '../../retro/formats';
import type { CardId, PlayerId, ThemeId } from '../../retro/types';
import { islandGround } from '../ground/island';
import { EYE_HEIGHT } from '../camera/firstPerson';
import {
  awayCards,
  CARD_SIZE,
  cardHome,
  flightPoint,
  flightsFor,
  plinth,
  PLINTH_SINK,
  projectable,
  projectionCentre,
  PROJECTION_BEHIND,
  socketPoint,
  SOCKET_HEIGHT,
} from './crystal';
import { gatherBlocks, towers } from './layout';
import { CRYSTAL } from './station';

const flat = () => 2;
const t1 = 'theme-1' as ThemeId;
const card = (id: string, column: ColumnId, theme: ThemeId | null = null): PublicCard => ({ id: id as CardId, column, text: id, theme });
const X = 'x' as CardId;
const Y = 'y' as CardId;

function view(crystal: CardId | null): PlayerView {
  return {
    you: { id: 'player-me' as PlayerId, isFacilitator: false, pebblesLeft: 3 },
    closed: false,
    phase: 'vote',
    startedAt: null,
    timer: { kind: 'idle', durationMs: 60_000 },
    facilitator: null,
    players: [],
    purpose: '',
    icebreaker: '',
    plan: { minutes: DEFAULT_MINUTES },
    rules: DEFAULT_RULES,
    rulesOpen: true,
    format: formatOf('classic'),
    formatOpen: false,
    mood: { kind: 'open', logged: 0, mine: null },
    health: { kind: 'off' },
    previous: [],
    pendingAt: null,
    pending: { well: 0, improve: 0, ask: 0 },
    myCards: [],
    cards: [card('a', 'well', t1), card('x', 'improve', t1), card('y', 'ask')],
    batches: 1,
    authorsRevealed: false,
    themes: [{ id: t1, name: 'One' }],
    votes: { kind: 'open', mine: [], spent: 0 },
    topic: null,
    discussed: [],
    topicNotes: {},
    confidence: { kind: 'open', answered: 0, mine: {} },
    rating: { kind: 'open', answered: 0, mine: null },
    hands: [],
    actions: [],
    nudgeDismissed: false,
    nextFacilitator: null,
    finish: null,
    crystal,
  };
}

describe('cardHome', () => {
  test('a card in a theme lives in its tower slot, a loose card at its monolith slot', () => {
    const v = view(null);
    const tower = towers(v, flat)[0]!.cards.find((b) => b.card === X)!;
    const loose = gatherBlocks(v, flat).revealed.find((b) => b.card === Y)!;
    expect(cardHome(v, flat, X)).toEqual({ x: tower.x, y: tower.y, z: tower.z });
    expect(cardHome(v, flat, Y)).toEqual({ x: loose.x, y: loose.y, z: loose.z });
    expect(cardHome(v, flat, 'gone' as CardId)).toBeNull();
  });
});

describe('flightsFor', () => {
  test('replacing X with Y sends X from the socket to its home and Y from its home to the socket', () => {
    const v = view(Y);
    const socket = socketPoint(flat);
    expect(socket).toEqual({ x: CRYSTAL.position.x, y: plinth(flat).top + SOCKET_HEIGHT, z: CRYSTAL.position.z });
    expect(flightsFor(v, flat, X, 5)).toEqual([
      { card: X, column: 'improve', from: socket, to: cardHome(v, flat, X), startedAt: 5 },
      { card: Y, column: 'ask', from: cardHome(v, flat, Y), to: socket, startedAt: 5 },
    ]);
  });

  test('clearing sends only the old card home, and a deleted card does not fly', () => {
    expect(flightsFor(view(null), flat, X, 0).map((f) => [f.card, f.to])).toEqual([[X, cardHome(view(null), flat, X)]]);
    expect(flightsFor(view(null), flat, 'gone' as CardId, 0)).toEqual([]);
  });
});

test('a flight starts at its origin, arcs above the straight line, and ends exactly at home', () => {
  const f = { from: { x: 0, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 } };
  expect(flightPoint(f, 0)).toEqual(f.from);
  expect(flightPoint(f, 0.5).y).toBeGreaterThan(0);
  expect(flightPoint(f, 1)).toEqual(f.to);
  expect(flightPoint(f, 3)).toEqual(f.to);
});

test('the projected card and every card in flight are away from home', () => {
  const flights = flightsFor(view(Y), flat, X, 0);
  expect([...awayCards(Y, flights)].sort()).toEqual([X, Y]);
  expect([...awayCards(null, [])]).toEqual([]);
});

describe('projectable', () => {
  test('keeps letters, accents, punctuation and line breaks the font draws', () => {
    expect(projectable('Déjà vu: “ship it” – 50% done…\nnext')).toBe('Déjà vu: “ship it” – 50% done…\nnext');
  });

  test('drops what the font lacks, so troika never asks a CDN for a fallback', () => {
    expect(projectable('Release 🎉 went well 数')).toBe('Release went well');
    expect(projectable('🎉')).toBe('');
  });
});

describe('the crystal on the island', () => {
  const heightAt = islandGround.heightAt;
  const { x, z } = CRYSTAL.position;

  test('the plinth sits flush: every corner of its foot is under the ground, and its top a step above the centre', () => {
    const p = plinth(heightAt);
    for (const c of p.foot) expect(c.y).toBeCloseTo(heightAt(c.x, c.z) - PLINTH_SINK, 9);
    expect(p.top - heightAt(x, z)).toBeCloseTo(0.45, 9);
    // Downhill it stands at most a couple of metres proud, never a wall above head height.
    expect(Math.max(...p.foot.map((c) => p.top - heightAt(c.x, c.z)))).toBeLessThan(2.2);
  });

  test('a player standing at the station sees the card near eye height, not overhead', () => {
    const pitches: number[] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      for (const r of [0.6, 0.9].map((f) => f * CRYSTAL.radius)) {
        const feet = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
        const eye = heightAt(feet.x, feet.z) + EYE_HEIGHT;
        const c = projectionCentre(heightAt, feet);
        pitches.push((Math.atan2(c.y - eye, Math.hypot(c.x - feet.x, c.z - feet.z)) * 180) / Math.PI);
        // Beyond the crystal from the viewer, its whole height above the ground there.
        expect(Math.hypot(c.x - x, c.z - z)).toBeCloseTo(PROJECTION_BEHIND, 9);
        expect(Math.hypot(c.x - feet.x, c.z - feet.z)).toBeGreaterThan(Math.hypot(x - feet.x, z - feet.z));
        expect(c.y - CARD_SIZE.h / 2).toBeGreaterThan(heightAt(c.x, c.z));
      }
    }
    // It was 34 m overhead (about 80 degrees up from the station); now a glance up at most,
    // and level from most of the ring.
    expect(Math.max(...pitches)).toBeLessThan(26);
    expect(pitches.filter((p) => Math.abs(p) < 15).length).toBeGreaterThan(pitches.length / 2);
  });

  test('on level ground the card hangs straight behind the crystal at head height', () => {
    const level = () => 5;
    const c = projectionCentre(level, { x: x - 10, z });
    expect(c.x).toBeCloseTo(x + PROJECTION_BEHIND, 9);
    expect(c.z).toBeCloseTo(z, 9);
    expect(c.y - 5 - EYE_HEIGHT).toBeLessThan(1.5);
  });

  test('the beam runs from the socket to the card at about the scale of the card, from every side', () => {
    const socket = socketPoint(heightAt);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const c = projectionCentre(heightAt, { x: x + Math.cos(a) * 3, z: z + Math.sin(a) * 3 });
      const len = Math.hypot(c.x - socket.x, c.y - socket.y, c.z - socket.z);
      expect(len).toBeGreaterThan(CARD_SIZE.h);
      expect(len).toBeLessThan(CARD_SIZE.w);
    }
  });
});
