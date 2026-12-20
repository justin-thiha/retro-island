import { useEffect, useState } from 'react';
import type { RoomError } from '../../net/retroRoom';

/** Puts text the room refused back in its box, ahead of whatever was typed while it was away. */
export function restoreRefused(refused: string, typed: string, separator: string): string {
  return typed.trim() === '' ? refused : `${refused}${separator}${typed}`;
}

type Answer = RoomError | null;

/**
 * One request at a time. A call made while the last is unanswered is dropped, so a second
 * Enter on an editor that is still open sends nothing. `cancel` abandons the request in
 * flight: its answer is not delivered and the next call is sent.
 */
export function singleFlight() {
  let current: object | null = null;
  return {
    run(send: () => Promise<Answer>, done?: (answer: Answer) => void): void {
      if (current) return;
      const id = (current = {});
      const finish = (answer?: Answer) => {
        if (current !== id) return;
        current = null;
        if (answer !== undefined) done?.(answer);
      };
      // A send that throws or rejects still frees the next request.
      new Promise<Answer>((resolve) => resolve(send())).then(finish, () => finish());
    },
    cancel: () => void (current = null),
  };
}

/** `singleFlight` for a component: unmounting abandons the request in flight. */
export function useSingleFlight() {
  const [flight] = useState(singleFlight);
  useEffect(() => flight.cancel, [flight]);
  return flight;
}
