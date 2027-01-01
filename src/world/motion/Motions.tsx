import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useClientStore } from '../../app/clientStore';
import { fxTier, reducedMotion } from '../../app/motion';
import type { RoomClient } from '../../net/room';
import type { PlayerView } from '../../retro/project';
import { eyeOf } from '../camera/firstPerson';
import { followViews } from '../followViews';
import { pebbleLands, strike } from '../fx/impact';
import type { Ground } from '../ground/ground';
import { BLOCK_SIZE, gatherBlocks, monoliths, type Point } from '../stations/layout';
import { MEANINGFUL, motionKey, motions, numberedKeys, undone, type Motion, type MotionKey } from './diff';
import { impactOf } from './impactOf';
import { clockMs, play, stopAll } from './playing';

/** One motion as it ran, on GSAP's clock in ms. `endedAt` is the frame that ended it, null while it plays. */
interface MotionLog extends Motion {
  /** Which change of view started it, counted from 1. */
  readonly view: number;
  readonly startedAt: number;
  endedAt: number | null;
}

declare global {
  interface Window {
    /** Dev only, while the island is up. */
    __motions?: () => { now: number; views: number; active: MotionLog[]; log: MotionLog[] };
  }
}

/**
 * How far from its spot each new face-down block starts. Another player's comes from its column's stone, the
 * same for every block, so nothing points at who wrote it (D5). Only the writer sees their own leave their hands.
 */
function landings(view: PlayerView, { heightAt }: Ground, hands: Point | null): ReadonlyMap<MotionKey, Point> {
  const { faceDown, drafts } = gatherBlocks(view, heightAt);
  const tops = new Map(monoliths(view.format).map((m) => [m.column.id, { x: m.x, y: heightAt(m.x, m.z) + m.height + BLOCK_SIZE, z: m.z }]));
  const keys = numberedKeys(faceDown.map((b) => b.column), (column, n) => motionKey('land', column, n));
  const away = (from: Point, to: Point): Point => ({ x: from.x - to.x, y: from.y - to.y, z: from.z - to.z });
  return new Map([
    ...faceDown.map((b, i) => [keys[i]!, away(tops.get(b.column)!, b)] as const),
    ...drafts.map((b) => [motionKey('land', b.draft), away(hands ?? tops.get(b.column)!, b)] as const),
  ]);
}

/** Starts the motions each change of view asks for, as far as this player's settings allow. */
export function Motions({ room, ground }: { room: RoomClient; ground: Ground }) {
  const three = useThree((s) => s.get);
  useEffect(() => {
    let views = 0;
    const log: MotionLog[] = [];
    const leave = followViews(room, (prev, next) => {
      views += 1;
      stopAll((key) => undone(key, next));
      // A stopped canvas would hold them all until the page is seen again.
      if (reducedMotion() || three().frameloop === 'never') return;
      const low = fxTier(useClientStore.getState()) === 'low';
      const list = motions(prev, next).filter((m) => !low || MEANINGFUL.has(m.kind));
      if (list.length === 0) return;
      const body = room.localPose();
      const from = list.some((m) => m.kind === 'land') ? landings(next, ground, body && eyeOf(body)) : null;
      for (const m of list) {
        const hit = impactOf(m, next, ground);
        const landed = hit ? () => void (hit.tower ? pebbleLands(hit.tower, hit.place) : strike(hit.effect, hit.place)) : undefined;
        const entry: MotionLog = { ...m, view: views, startedAt: play(m, from?.get(m.key), { landed, ended: () => (entry.endedAt = clockMs()) }), endedAt: null };
        if (import.meta.env.DEV) log.push(entry);
      }
    });
    if (import.meta.env.DEV) window.__motions = () => ({ now: clockMs(), views, active: log.filter((m) => m.endedAt === null), log });
    return () => {
      delete window.__motions;
      leave();
      stopAll();
    };
  }, [room, ground, three]);
  return null;
}
