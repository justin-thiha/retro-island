import { useEffect, useRef, useState } from 'react';
import type { Point } from '../net/protocol';
import type { RoomClient } from '../net/room';
import { heldBy } from '../net/toys';
import { seaFor } from '../retro/sea';
import { heightAt, SWIM_FLOOR } from './ground/height';
import { gatherSpot } from './spawn';
import { carriedTop } from './toys/intent';

/** Again and again, not once: a request can be refused, a pose throttled, and a carrier can act at any moment. */
const EVERY_MS = 500;

/**
 * Board only has nobody at the body's controls, so it lets go of whatever it holds, carries or rides, stands
 * on the ground (or swims) and says it is busy, which keeps others from picking it up.
 */
export function standDown(room: RoomClient, now: number, to: Point | null = null): void {
  room.setBusy(true);
  const { you, retro, status } = room.getView();
  if (!you || status !== 'open') return;
  let riding = false;
  if (retro) {
    const toys = retro.toys.get();
    if (heldBy(toys, you)) void retro.dropToy();
    const top = carriedTop(toys.riders, you);
    if (top) void retro.setDownPlayer(top);
    riding = toys.riders.has(you);
    if (riding) void retro.struggle();
  }
  const last = room.localPose();
  // A ride moves the body until it ends, except that a gather or a new welcome ends it on the server.
  if (!last || (riding && !to)) return;
  const { x, z } = to ?? last;
  const swims = retro !== null && seaFor(retro.view().phase) === 'open';
  const y = Math.max(heightAt(x, z), swims ? SWIM_FLOOR : -Infinity);
  room.sendPose({ ...last, x, y, z, moving: false }, now);
}

/**
 * Stands the body down while there is no island. Returns the stop the island starts from: the welcome's, or the
 * last gather since, which someone who has had no body yet would otherwise miss.
 */
export function useStandDown(room: RoomClient, hasIsland: boolean, welcome: Point | null): Point | null {
  const [gathered, setGathered] = useState<{ after: Point | null; stop: Point } | null>(null);
  const seen = useRef(welcome);

  useEffect(() => {
    // A reconnect is a new welcome: the body moves to the current stop, as it does on the island.
    const moved = welcome !== null && seen.current !== null && seen.current !== welcome;
    seen.current = welcome;
    if (hasIsland) return;
    standDown(room, performance.now(), moved ? gatherSpot(welcome) : null);
    const timer = setInterval(() => standDown(room, performance.now()), EVERY_MS);
    const offTeleport = room.onTeleport((x, z) => {
      setGathered({ after: welcome, stop: { x, z } });
      standDown(room, performance.now(), gatherSpot({ x, z }));
    });
    return () => {
      clearInterval(timer);
      offTeleport();
    };
  }, [room, hasIsland, welcome]);

  return gathered && gathered.after === welcome ? gathered.stop : welcome;
}
