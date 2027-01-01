import { useEffect } from 'react';
import { boardConfetti, stopBoardConfetti } from '../board/confetti';
import type { RoomClient } from '../net/room';
import { celebrationsOn, followBeats } from '../world/celebrations';
import { useClientStore } from './clientStore';
import { boardOpen } from './inputMode';

/** Confetti over the board when cards are revealed with it open (T71). Its other beats have scenes of their own there. */
export function useBoardConfetti(room: RoomClient): void {
  const open = useClientStore((s) => boardOpen(s.input));
  useEffect(() => {
    if (!open) return;
    const leave = followBeats(room, (beat) => {
      if (beat === 'reveal' && !document.hidden && celebrationsOn(room)) void boardConfetti();
    });
    return () => {
      leave();
      stopBoardConfetti();
    };
  }, [room, open]);
}
