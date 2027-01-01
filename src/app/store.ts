import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import type { Room, RoomError } from '../net/retroRoom';
import type { ToyStore } from '../net/toys';
import type { PlayerView } from '../retro/project';
import { type Extras, sameExtras } from '../toys/extras';
import { type Reaction, type ReactionCounts, sameReactions } from '../toys/reactions';
import type { CardId, PlayerEvent } from '../retro/types';

export interface RetroStore {
  readonly view: PlayerView;
  /** The latest settled dispatch's error, cleared by the next accepted one. */
  readonly rejection: RoomError | null;
  /** Resolves null once the room accepts the event, or with why it did not. */
  readonly dispatch: (event: PlayerEvent) => Promise<RoomError | null>;
  readonly gather: () => Promise<RoomError | null>;
  /** The room's extras; null before the first toys frame, or from a room server without them. */
  readonly extras: Extras | null;
  /** Facilitator only: switch the extras the patch names. */
  readonly setExtras: (patch: Partial<Extras>) => void;
  /** The board's reaction totals (T68), or null while there are none. */
  readonly reactions: ReactionCounts | null;
  readonly react: (reaction: Reaction, on: 'head' | 'board') => Promise<RoomError | null>;
  /** Cards someone asked this player to say more about, newest last; null is a card the room did not name. Local only. */
  readonly nudges: readonly (CardId | null)[];
  readonly dismissNudge: (card: CardId | null) => void;
  /** The last count an open mood check sent. A check closed with too few moods sends none. Local only. */
  readonly moodsSeen: number | null;
}

/**
 * What the board's store reads: the island's own Room, or T78's console relaying through it.
 * The console never touches toys beyond the extras and shows no reactions, so only that part of the Room is named.
 */
export type RetroSource = Pick<Room, 'view' | 'dispatch' | 'gather' | 'subscribe' | 'onNudge' | 'setExtras' | 'react'> & {
  readonly toys: Pick<ToyStore, 'get' | 'subscribe'>;
};

const openCount = ({ mood }: PlayerView): number | null => (mood.kind === 'open' ? mood.logged : null);

/** The store over `room`. It follows the room only while connected (connectRetroStore). */
export function createRetroStore(room: RetroSource): StoreApi<RetroStore> {
  const store = createStore<RetroStore>()((set) => ({
    view: room.view(),
    rejection: null,
    dispatch: (event) =>
      room.dispatch(event).then((rejection) => {
        set({ rejection });
        return rejection;
      }),
    gather: () =>
      room.gather().then((rejection) => {
        set({ rejection });
        return rejection;
      }),
    extras: room.toys.get().extras,
    setExtras: (patch) => {
      void room.setExtras(patch).then((rejection) => set({ rejection }));
    },
    reactions: room.toys.get().reactions,
    react: (reaction, on) =>
      room.react(reaction, on).then((rejection) => {
        set({ rejection });
        return rejection;
      }),
    nudges: [],
    dismissNudge: (card) => set((s) => ({ nudges: s.nudges.filter((c) => c !== card) })),
    moodsSeen: openCount(room.view()),
  }));
  return store;
}

/**
 * Keeps the store following the room: its view, the extras, reactions and nudges. Returns the
 * disconnect, so a provider that unmounts (the console flipping between waiting and live)
 * leaves no listener behind on the room.
 */
export function connectRetroStore(store: StoreApi<RetroStore>, room: RetroSource): () => void {
  const follow = () => {
    const view = room.view();
    const { view: seen, nudges: held } = store.getState();
    // A nudge asks for a word while its phase lasts. One about a card since deleted has nothing left to show.
    const nudges = (view.phase === seen.phase ? held : []).filter((c) => c === null || view.cards.some((x) => x.id === c));
    store.setState((s) => ({ view, nudges, moodsSeen: openCount(view) ?? s.moodsSeen }));
  };
  // Every toys frame carries both; the store keeps each reference until a value changes.
  const followToys = () => {
    const { extras, reactions } = room.toys.get();
    if (!sameExtras(extras, store.getState().extras)) store.setState({ extras });
    if (!sameReactions(reactions, store.getState().reactions)) store.setState({ reactions });
  };
  const stops = [
    room.subscribe(follow),
    room.toys.subscribe(followToys),
    room.onNudge((card) => store.setState((s) => ({ nudges: [...s.nudges.filter((c) => c !== card), card] }))),
  ];
  // Whatever changed between creating the store and connecting it.
  if (store.getState().view !== room.view()) follow();
  followToys();
  return () => {
    for (const stop of stops) stop();
  };
}

const RetroContext = createContext<StoreApi<RetroStore> | null>(null);

/** One store per Room, for the board components below it. */
export function RetroProvider({ room, children }: { room: RetroSource; children: ReactNode }) {
  const [store] = useState(() => createRetroStore(room));
  useEffect(() => connectRetroStore(store, room), [store, room]);
  return createElement(RetroContext.Provider, { value: store }, children);
}

export function useRetro<T>(selector: (s: RetroStore) => T): T {
  const store = useContext(RetroContext);
  if (!store) throw new Error('useRetro outside a RetroProvider');
  return useStore(store, selector);
}
