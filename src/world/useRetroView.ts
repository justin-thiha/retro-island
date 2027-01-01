import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRoomView, type RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';
import { heldBy } from '../net/toys';
import type { PlayerId } from '../retro/types';
import type { ToyKind } from '../toys/model';
import { REACTION_SHOWN_MS, type Reaction } from '../toys/reactions';

const unsubscribe = () => {};

/** The world's one read of retro state: this player's projected view, or null before the retro room exists. */
export function useRetroView(room: RoomClient): PlayerView | null {
  const { retro } = useRoomView(room);
  const subscribe = useCallback((l: () => void) => (retro ? retro.subscribe(l) : unsubscribe), [retro]);
  return useSyncExternalStore(subscribe, () => retro?.view() ?? null);
}

/** Who facilitates, or null. Re-renders only when the role changes hands. */
export function useFacilitator(room: RoomClient): PlayerId | null {
  const { retro } = useRoomView(room);
  const subscribe = useCallback((l: () => void) => (retro ? retro.subscribe(l) : unsubscribe), [retro]);
  return useSyncExternalStore(subscribe, () => retro?.view().facilitator ?? null);
}

const NO_HANDS = '';

/**
 * The raised hands (T69), as ids. Keyed on the joined ids, so a view that leaves the queue
 * alone re-renders nothing: the bodies only re-render when a hand goes up or down.
 */
export function useHands(room: RoomClient): readonly PlayerId[] {
  const { retro } = useRoomView(room);
  const subscribe = useCallback((l: () => void) => (retro ? retro.subscribe(l) : unsubscribe), [retro]);
  const key = useSyncExternalStore(subscribe, () => retro?.view()?.hands.join(' ') ?? NO_HANDS);
  return useMemo(() => (key === NO_HANDS ? [] : (key.split(' ') as PlayerId[])), [key]);
}

/** The kind of toy a player carries, or null. */
export function useHolds(room: RoomClient, player: PlayerId | null): ToyKind | null {
  const toys = useRoomView(room).retro?.toys ?? null;
  const subscribe = useCallback((l: () => void) => (toys ? toys.subscribe(l) : unsubscribe), [toys]);
  return useSyncExternalStore(subscribe, () => (toys && player && heldBy(toys.get(), player)?.kind) || null);
}

/** A reaction over a head. `key` is new for each one, so a repeat starts over. */
export interface ShownReaction {
  readonly reaction: Reaction;
  readonly key: number;
}

/** What shows over a player's head (T68), until REACTION_SHOWN_MS after the last one. */
export function useReaction(room: RoomClient, player: PlayerId | null): ShownReaction | null {
  const [shown, setShown] = useState<ShownReaction | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = room.onReaction((from, reaction) => {
      if (from !== player) return;
      clearTimeout(timer);
      setShown((last) => ({ reaction, key: (last?.key ?? 0) + 1 }));
      timer = setTimeout(() => setShown(null), REACTION_SHOWN_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
      setShown(null);
    };
  }, [room, player]);
  return shown;
}
