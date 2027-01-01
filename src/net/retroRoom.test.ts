import { describe, expect, test } from 'vitest';
import { connectRetroStore, createRetroStore } from '../app/store';
import { initialState } from '../retro/initial';
import { project, type PlayerView } from '../retro/project';
import { reduce } from '../retro/reduce';
import type { CardId, PlayerEvent, PlayerId, RetroEvent, RetroState, ThemeId } from '../retro/types';
import { DEFAULT_EXTRAS } from '../toys/extras';
import type { EventId } from './protocol';
import { RemoteRoom, type Request, type SendResult } from './retroRoom';

const ME = 'me0000000000' as PlayerId;

function viewAt(...events: RetroEvent[]): PlayerView {
  let n = 0;
  const state = events.reduce<RetroState>((s, e) => {
    const r = reduce(s, e, { kind: 'room' }, { now: 0, ids: () => `id${++n}`.padStart(12, '0'), random: () => 0.5 });
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  }, initialState());
  return project(state, ME);
}

const joined = () => viewAt({ type: 'player/join', player: ME, name: 'Me', initials: 'ME', colour: '#F9E08B' });

function setup(result: SendResult = 'sent') {
  const sent: { id: EventId; event: PlayerEvent | null }[] = [];
  const room = new RemoteRoom((req) => {
    sent.push({ id: req.id, event: req.type === 'event' ? req.event : null });
    return result;
  }, joined());
  return { room, sent };
}

const settled = async <T,>(p: Promise<T>) => {
  let done = false;
  void p.then(() => (done = true));
  await Promise.resolve();
  await Promise.resolve();
  return done;
};

describe('RemoteRoom', () => {
  test('dispatch sends the event under a fresh id and waits for the ack', async () => {
    const { room, sent } = setup();
    const p = room.dispatch({ type: 'phase/advance' });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.event).toEqual({ type: 'phase/advance' });
    expect(await settled(p)).toBe(false);
    room.receive({ type: 'ack', id: sent[0]!.id });
    await expect(p).resolves.toBeNull();
  });

  test('a reject settles that dispatch with the reason and leaves the view untouched', async () => {
    const { room, sent } = setup();
    const before = room.view();
    let calls = 0;
    room.subscribe(() => calls++);
    const p = room.dispatch({ type: 'card/add', column: 'well', text: 'x' });
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'wrong-phase', opensIn: ['gather', 'cluster'] } });
    await expect(p).resolves.toEqual({ code: 'wrong-phase', opensIn: ['gather', 'cluster'] });
    expect(room.view()).toBe(before);
    expect(calls).toBe(0);
  });

  test('each reply settles only its own dispatch', async () => {
    const { room, sent } = setup();
    const first = room.dispatch({ type: 'timer/resume' });
    const second = room.dispatch({ type: 'timer/pause' });
    room.receive({ type: 'reject', id: sent[1]!.id, reason: { code: 'timer-state' } });
    await expect(second).resolves.toEqual({ code: 'timer-state' });
    expect(await settled(first)).toBe(false);
    room.receive({ type: 'ack', id: sent[0]!.id });
    await expect(first).resolves.toBeNull();
  });

  test('the view changes only when the server sends one, and subscribers hear it until they unsubscribe', () => {
    const { room } = setup();
    const first = room.view();
    let calls = 0;
    const off = room.subscribe(() => calls++);
    void room.dispatch({ type: 'phase/advance' });
    expect(room.view()).toBe(first);
    const next = { ...first, phase: 'review' as const };
    room.receive({ type: 'view', version: 2, view: next });
    expect(room.view()).toBe(next);
    expect(calls).toBe(1);
    off();
    room.receive({ type: 'view', version: 3, view: first });
    expect(calls).toBe(1);
  });

  test.each(['offline', 'too-large'] as const)('a send that returns %s resolves at once with that code', async (result) => {
    const { room } = setup(result);
    await expect(room.dispatch({ type: 'phase/advance' })).resolves.toEqual({ code: result });
  });

  test('gather is a request of its own, settled by its ack or reject', async () => {
    const { room, sent } = setup();
    const p = room.gather();
    expect(sent).toEqual([{ id: sent[0]!.id, event: null }]);
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'not-facilitator' } });
    await expect(p).resolves.toEqual({ code: 'not-facilitator' });
  });

  test('drop resolves every pending dispatch offline', async () => {
    const { room } = setup();
    const a = room.dispatch({ type: 'phase/advance' });
    const b = room.dispatch({ type: 'phase/back' });
    room.drop();
    await expect(a).resolves.toEqual({ code: 'offline' });
    await expect(b).resolves.toEqual({ code: 'offline' });
  });
});

/** A store connected to its room for the whole test. */
function liveStore(room: Parameters<typeof createRetroStore>[0]) {
  const store = createRetroStore(room);
  connectRetroStore(store, room);
  return store;
}

describe('createRetroStore', () => {
  test('gather resolves with its outcome and records a rejection', async () => {
    const { room, sent } = setup();
    const store = liveStore(room);
    const p = store.getState().gather();
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'not-facilitator' } });
    await expect(p).resolves.toEqual({ code: 'not-facilitator' });
    expect(store.getState().rejection).toEqual({ code: 'not-facilitator' });
  });

  test('dispatch resolves with its outcome: the reason when refused, null when accepted', async () => {
    const { room, sent } = setup();
    const store = liveStore(room);
    const refused = store.getState().dispatch({ type: 'timer/pause' });
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'timer-state' } });
    await expect(refused).resolves.toEqual({ code: 'timer-state' });
    const accepted = store.getState().dispatch({ type: 'phase/advance' });
    room.receive({ type: 'ack', id: sent[1]!.id });
    await expect(accepted).resolves.toBeNull();
  });

  test('records a rejection, then clears it on the next accepted dispatch and follows the view', async () => {
    const { room, sent } = setup();
    const store = liveStore(room);
    store.getState().dispatch({ type: 'timer/pause' });
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'timer-state' } });
    await Promise.resolve();
    expect(store.getState().rejection).toEqual({ code: 'timer-state' });

    store.getState().dispatch({ type: 'phase/advance' });
    const next = { ...room.view(), phase: 'review' as const };
    room.receive({ type: 'view', version: 2, view: next });
    room.receive({ type: 'ack', id: sent[1]!.id });
    await Promise.resolve();
    expect(store.getState().rejection).toBeNull();
    expect(store.getState().view).toBe(next);
  });

  test('keeps nudges deduplicated, newest last, until dismissed or the card is gone', () => {
    const { room } = setup();
    const card = (id: string, text: string) => ({ id: id as CardId, column: 'well' as const, text, theme: null });
    const [x, y] = ['cardxxxxxxxx', 'cardyyyyyyyy'] as CardId[];
    room.receive({ type: 'view', version: 2, view: { ...room.view(), cards: [card(x!, 'one'), card(y!, 'two')] } });
    const store = liveStore(room);
    room.receive({ type: 'nudge', cardId: x! });
    room.receive({ type: 'nudge', cardId: y! });
    room.receive({ type: 'nudge', cardId: x! });
    expect(store.getState().nudges).toEqual([y, x]);
    store.getState().dismissNudge(x!);
    expect(store.getState().nudges).toEqual([y]);
    room.receive({ type: 'view', version: 3, view: { ...room.view(), cards: [card(x!, 'one')] } });
    expect(store.getState().nudges).toEqual([]);
  });

  test('disconnecting stops following the room', () => {
    const { room } = setup();
    const store = createRetroStore(room);
    const disconnect = connectRetroStore(store, room);
    const followed = { ...room.view(), phase: 'review' as const };
    room.receive({ type: 'view', version: 2, view: followed });
    expect(store.getState().view).toBe(followed);
    disconnect();
    room.receive({ type: 'view', version: 3, view: { ...followed, phase: 'gather' } });
    expect(store.getState().view).toBe(followed);
  });

  test('a phase change clears every nudge, named or not', () => {
    const { room } = setup();
    const store = liveStore(room);
    const cards = [{ id: 'cardxxxxxxxx' as CardId, column: 'well' as const, text: 'one', theme: null }];
    room.receive({ type: 'view', version: 2, view: { ...room.view(), phase: 'cluster', cards } });
    room.receive({ type: 'nudge', cardId: null });
    room.receive({ type: 'nudge', cardId: cards[0]!.id });
    room.receive({ type: 'view', version: 3, view: { ...room.view(), purpose: 'same phase' } });
    expect(store.getState().nudges).toHaveLength(2);
    room.receive({ type: 'view', version: 4, view: { ...room.view(), phase: 'vote' } });
    expect(store.getState().nudges).toEqual([]);
  });

  test('nudges without a card show once and stay until dismissed', () => {
    const { room } = setup();
    const store = liveStore(room);
    room.receive({ type: 'nudge', cardId: null });
    room.receive({ type: 'nudge', cardId: null });
    room.receive({ type: 'view', version: 2, view: room.view() });
    expect(store.getState().nudges).toEqual([null]);
    store.getState().dismissNudge(null);
    expect(store.getState().nudges).toEqual([]);
  });

  test('react sends the reaction and its place, resolves with the outcome and records a rejection', async () => {
    const sent: Request[] = [];
    const room = new RemoteRoom((req) => (sent.push(req), 'sent'), joined());
    const store = liveStore(room);
    const p = store.getState().react('clap', 'board');
    expect(sent).toEqual([{ type: 'react', id: sent[0]!.id, reaction: 'clap', on: 'board' }]);
    room.receive({ type: 'reject', id: sent[0]!.id, reason: { code: 'too-soon' } });
    await expect(p).resolves.toEqual({ code: 'too-soon' });
    expect(store.getState().rejection).toEqual({ code: 'too-soon' });
    const next = store.getState().react('clap', 'head');
    room.receive({ type: 'ack', id: sent[1]!.id });
    await expect(next).resolves.toBeNull();
    expect(store.getState().rejection).toBeNull();
  });

  test('reactions follow the toys frames, and keep their reference while the totals stand', () => {
    const { room } = setup();
    const store = liveStore(room);
    const toys = (clap?: number) =>
      room.toys.receive(
        { type: 'toys', extras: DEFAULT_EXTRAS, carried: [], ...(clap ? { reactionCounts: { target: { kind: 'topic', theme: 'theme0000001' as ThemeId }, counts: { clap } } } : {}) },
        0,
      );
    expect(store.getState().reactions).toBeNull();
    toys(1);
    const first = store.getState().reactions;
    expect(first?.counts).toEqual({ clap: 1 });
    toys(1);
    expect(store.getState().reactions).toBe(first);
    toys(2);
    expect(store.getState().reactions?.counts).toEqual({ clap: 2 });
    toys();
    expect(store.getState().reactions).toBeNull();
  });
});
