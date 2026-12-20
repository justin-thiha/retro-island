import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import type { Room, RoomError } from '../net/retroRoom';
import type { ToyStore } from '../net/toys';
import type { PlayerView } from '../retro/project';
import type { CardId, PlayerEvent } from '../retro/types';

export interface RetroStore {
  readonly view: PlayerView;
  /** The latest settled dispatch's error, cleared by the next accepted one. */
  readonly rejection: RoomError | null;
  /** Resolves null once the room accepts the event, or with why it did not. */
  readonly dispatch: (event: PlayerEvent) => Promise<RoomError | null>;
  readonly gather: () => Promise<RoomError | null>;
  readonly grabbing: boolean | null;
  readonly setGrabbing: (on: boolean) => void;
  /** Cards someone asked this player to say more about, newest last; null is a card the room did not name. Local only. */
  readonly nudges: readonly (CardId | null)[];
  readonly dismissNudge: (card: CardId | null) => void;
}

/**
 * What the board's store reads: the island's own Room, or T78's console relaying through it.
 * The console never touches toys beyond the grabbing flag, so only that part of the Room is named.
 */
export type RetroSource = Pick<Room, 'view' | 'dispatch' | 'gather' | 'subscribe' | 'onNudge' | 'setGrabbing'> & {
  readonly toys: Pick<ToyStore, 'get' | 'subscribe'>;
};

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
    grabbing: room.toys.get().on,
    setGrabbing: (on) => {
      void room.setGrabbing(on).then((rejection) => set({ rejection }));
    },
    nudges: [],
    dismissNudge: (card) => set((s) => ({ nudges: s.nudges.filter((c) => c !== card) })),
  }));
  return store;
}

/**
 * Keeps the store following the room: its view, the grabbing flag and nudges. Returns the
 * disconnect, so a provider that unmounts (the console flipping between waiting and live)
 * leaves no listener behind on the room.
 */
export function connectRetroStore(store: StoreApi<RetroStore>, room: RetroSource): () => void {
  const follow = () => {
    const view = room.view();
    // A nudge about a card that has since been deleted has nothing left to show.
    const nudges = store.getState().nudges.filter((c) => c === null || view.cards.some((x) => x.id === c));
    store.setState({ view, nudges });
  };
  const stops = [
    room.subscribe(follow),
    room.toys.subscribe(() => store.setState({ grabbing: room.toys.get().on })),
    room.onNudge((card) => store.setState((s) => ({ nudges: [...s.nudges.filter((c) => c !== card), card] }))),
  ];
  // Whatever changed between creating the store and connecting it.
  if (store.getState().view !== room.view()) follow();
  store.setState({ grabbing: room.toys.get().on });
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
