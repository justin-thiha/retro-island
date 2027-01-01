import { expect, test } from 'vitest';
import { encode, type EventId } from '../src/net/protocol';
import type { CardId, DraftId, PlayerEvent, ThemeId } from '../src/retro/types';
import { FORMATS } from '../src/retro/formats';
import { type Delivery } from './core';
import { FAC, joinFrame, openRoom } from './roomkit';

const PLAYERS = 12;
const CARDS_EACH = 5;

const OPENERS = [
  'Pairing on the flaky tests',
  'The release checklist',
  'Standups that ran past fifteen minutes',
  'Reviews waiting more than a day',
  'Clear acceptance criteria on tickets',
  'Too many context switches between projects',
];
const ENDINGS = [
  'saved us at least a day this sprint.',
  'kept slipping because nobody owned it.',
  'made the demo much calmer than last time.',
  'should become a habit, not a one-off.',
  'needs a decision before the next planning session.',
];

const bytes = (s: string) => Buffer.byteLength(s, 'utf8');
const total = (out: Delivery[]) => out.reduce((n, d) => n + bytes(encode(d.msg)) * d.to.length, 0);
const viewFrames = (out: Delivery[]) => out.filter((d) => d.msg.type === 'view').length;

test('explain the number: one view and one accepted event across 12 connections', () => {
  const room = openRoom({ random: () => 0.37 });
  const conns = Array.from({ length: PLAYERS }, (_, i) => `c${i}`);
  let last: Delivery[] = [];
  const send = (conn: string, event: PlayerEvent) => {
    last = [...room.receive(conn, encode({ type: 'event', id: crypto.randomUUID() as EventId, event }), 1).out];
    expect(last.at(-1)?.msg.type, `${event.type} from ${conn} accepted`).toBe('ack');
    return last;
  };
  const viewOf = (out: Delivery[], conn: string) => {
    const d = out.filter((x) => x.msg.type === 'view' && x.to[0] === conn).at(-1);
    return d?.msg.type === 'view' ? d.msg : null;
  };

  conns.forEach((c, i) => room.receive(c, joinFrame(c, `P${i + 1}`, i), 0));
  room.receive('c0', encode({ type: 'claim', id: crypto.randomUUID() as EventId, facToken: FAC }), 0);
  send('c0', { type: 'phase/advance' });
  send('c0', { type: 'phase/advance' });
  conns.forEach((c, i) => {
    for (let k = 0; k < CARDS_EACH; k++) {
      const text = `${OPENERS[(i + k) % OPENERS.length]} ${ENDINGS[(i * 3 + k) % ENDINGS.length]}`;
      send(c, { type: 'card/add', column: FORMATS.classic.columns[(i + k) % 3]!.id, text });
    }
  });
  send('c0', { type: 'cards/reveal', force: false });

  const view = viewOf(last, 'c1')!;
  expect(view.view.cards).toHaveLength(PLAYERS * CARDS_EACH);
  const viewFrame = encode(view);
  const cardTexts = view.view.cards.map((c) => c.text.length);
  const parts = {
    cards: bytes(JSON.stringify(view.view.cards)),
    players: bytes(JSON.stringify(view.view.players)),
    rest: bytes(viewFrame) - bytes(JSON.stringify(view.view.cards)) - bytes(JSON.stringify(view.view.players)),
  };

  const advance = send('c0', { type: 'phase/advance' });
  expect(viewFrames(advance), 'phase/advance changes all 12 views').toBe(PLAYERS);

  const add = send('c1', { type: 'card/add', column: 'well', text: 'A late thought about the deploy pipeline.' });
  const addFrames = viewFrames(add);
  const draft = viewOf(add, 'c1')!.view.myCards.find((c) => c.ref.kind === 'draft')!.ref.id as DraftId;

  const edit = send('c1', { type: 'card/edit', card: { kind: 'draft', id: draft }, text: 'A late thought about deploys.' });
  expect(viewFrames(edit), 'editing your own draft changes only your view').toBe(1);

  const ids = view.view.cards.map((c) => c.id) as CardId[];
  send('c0', { type: 'theme/create', name: 'Release flow', cards: [ids[0]!, ids[1]!] });
  send('c0', { type: 'phase/advance' });
  const theme = viewOf(last, 'c1')!.view.themes[0]!.id as ThemeId;
  const vote = send('c2', { type: 'vote/cast', theme });
  expect(viewFrames(vote), 'a cast pebble changes only the voter’s view while voting is open').toBe(1);

  const report = {
    viewBytes: bytes(viewFrame),
    viewParts: parts,
    cardText: { min: Math.min(...cardTexts), max: Math.max(...cardTexts), mean: Math.round(cardTexts.reduce((a, b) => a + b) / cardTexts.length) },
    perEventAcross12: {
      phaseAdvance: { frames: advance.length, bytes: total(advance) },
      cardAddDraft: { viewFrames: addFrames, bytes: total(add) },
      cardEditOwnDraft: { viewFrames: viewFrames(edit), bytes: total(edit) },
      voteCast: { viewFrames: viewFrames(vote), bytes: total(vote) },
    },
  };
  console.log(JSON.stringify(report, null, 2));
});
