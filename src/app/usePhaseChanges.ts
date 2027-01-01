import { useEffect } from 'react';
import type { RoomClient } from '../net/room';
import { followViews } from '../world/followViews';
import { transition } from '../world/transitions';
import { useClientStore } from './clientStore';
import { playCover } from './phaseCover';

export const BANNER_MS = 2000;

/** Shows each phase change as it arrives (T95): its cover on the island, or the banner, which also stands in where no cover can play. Either way a screen reader says it. */
export function usePhaseChanges(room: RoomClient): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { setPhaseBanner } = useClientStore.getState();
    const leave = followViews(room, (prev, next) => {
      const change = transition(prev, next);
      if (!change) return;
      clearTimeout(timer);
      const covered = change.kind === 'cover' && playCover(change.mask, prev);
      setPhaseBanner({ phase: next.phase, shown: !covered });
      timer = setTimeout(() => setPhaseBanner(null), BANNER_MS);
    });
    return () => {
      leave();
      clearTimeout(timer);
      setPhaseBanner(null);
    };
  }, [room]);
}
