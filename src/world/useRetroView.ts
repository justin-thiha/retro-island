import { useCallback, useSyncExternalStore } from 'react';
import { useRoomView, type RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';

const unsubscribe = () => {};

/** The world's one read of retro state: this player's projected view, or null before the retro room exists. */
export function useRetroView(room: RoomClient): PlayerView | null {
  const { retro } = useRoomView(room);
  const subscribe = useCallback((l: () => void) => (retro ? retro.subscribe(l) : unsubscribe), [retro]);
  return useSyncExternalStore(subscribe, () => retro?.view() ?? null);
}
