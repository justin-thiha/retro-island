import { useEffect } from 'react';
import type { RoomClient } from '../net/room';
import { followStings } from '../world/stings';
import { play, primeAudio } from './sound';

/** The retro's sounds (T96), for the board and the world alike. */
export function useStings(room: RoomClient): void {
  useEffect(() => {
    window.addEventListener('pointerdown', primeAudio);
    window.addEventListener('keydown', primeAudio);
    return () => {
      window.removeEventListener('pointerdown', primeAudio);
      window.removeEventListener('keydown', primeAudio);
    };
  }, []);
  useEffect(() => followStings(room, play), [room]);
}
