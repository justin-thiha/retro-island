import { useEffect, useRef, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { useClientStore } from '../../app/clientStore';
import { fxTier, reducedMotion } from '../../app/motion';
import type { RoomClient } from '../../net/room';
import { celebrationsOn, followBeats, type Beat } from '../celebrations';
import type { Ground } from '../ground/ground';
import { motionTime } from '../motion/clock';
import { playShow } from './shows';

/** A beat this player saw live. */
export interface Played {
  /** When, on the frame clock. */
  readonly at: number;
  /** Whether its celebration plays. Without it the pebbles still fall. */
  readonly show: boolean;
}

/** Each beat's last playing. Frame callbacks read it; nothing renders on it. */
export type Beats = RefObject<Partial<Record<Beat, Played>>>;

/** Milliseconds since the beat, or null where nobody saw it move. */
export const sincePlayed = (played: Played | undefined): number | null => (played ? (motionTime() - played.at) * 1000 : null);

/**
 * Plays each beat's effect as it happens and notes when. A beat that comes while nothing is drawn (the tab hidden,
 * the island still loading) or while motion is reduced is let go, so the world is simply in its finished state.
 */
export function useBeats(room: RoomClient, ground: Ground): Beats {
  const get = useThree((s) => s.get);
  const played = useRef<Partial<Record<Beat, Played>>>({});
  useEffect(
    () =>
      followBeats(room, (beat, view) => {
        if (get().frameloop === 'never' || reducedMotion()) return;
        const tier = fxTier(useClientStore.getState());
        const show = tier !== 'low' && celebrationsOn(room);
        played.current[beat] = { at: motionTime(), show };
        if (show) playShow(beat, view, ground, tier);
      }),
    [room, ground, get],
  );
  return played;
}
