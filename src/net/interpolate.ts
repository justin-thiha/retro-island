// Turns a stream of snapshots into one pose per remote player at "now minus
// 100 ms". Pure: no DOM, no three, no partysocket.
//
// Clock basis. Snapshot `t` is the server's Date.now(); arrival is the client's
// performance.now(). offset = min(arrival - t) over the last OFFSET_WINDOW
// snapshots, the least-delayed arrival, so jitter only ever makes a frame look
// late and the 100 ms delay absorbs it. Recomputed per snapshot, so drift and a
// sleeping tab self-correct within a window.

import type { PlayerId } from '../retro/types';
import type { PlayerPose, Pose } from './protocol';

export const INTERP_DELAY_MS = 100;
/** Samples further apart than this mean the room was still in between. */
export const GAP_MS = 150;
const HOLD_LEAD_MS = 100;
const TRACK_LENGTH = 12;
const OFFSET_WINDOW = 32;

export interface MutablePose {
  x: number;
  y: number;
  z: number;
  ry: number;
  moving: boolean;
}

interface Sample extends Pose {
  readonly t: number;
}

function shortestArc(from: number, to: number): number {
  const d = (to - from) % (2 * Math.PI);
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
}

function write(out: MutablePose, s: Pose): void {
  out.x = s.x;
  out.y = s.y;
  out.z = s.z;
  out.ry = s.ry;
  out.moving = s.moving;
}

export class SnapshotBuffer {
  private readonly offsets: number[] = [];
  private offset = 0;
  private readonly tracks = new Map<PlayerId, Sample[]>();

  push(serverT: number, localArrival: number, players: readonly PlayerPose[]): void {
    this.offsets.push(localArrival - serverT);
    if (this.offsets.length > OFFSET_WINDOW) this.offsets.shift();
    this.offset = Math.min(...this.offsets);

    for (const { id, x, y, z, ry, moving } of players) {
      let track = this.tracks.get(id);
      if (!track) this.tracks.set(id, (track = []));
      const last = track[track.length - 1];
      if (last && serverT <= last.t) continue;
      // Without a hold sample a player who stood still through an idle room would glide for seconds.
      if (last && serverT - last.t > GAP_MS) track.push({ ...last, t: serverT - HOLD_LEAD_MS });
      track.push({ t: serverT, x, y, z, ry, moving });
      if (track.length > TRACK_LENGTH) track.splice(0, track.length - TRACK_LENGTH);
    }
  }

  /** Writes into `out` and returns true when `id` has at least one sample. Holds at the ends, never extrapolates. */
  sample(id: PlayerId, localNow: number, out: MutablePose): boolean {
    const track = this.tracks.get(id);
    const first = track?.[0];
    if (!track || !first) return false;
    const r = localNow - this.offset - INTERP_DELAY_MS;
    if (r <= first.t) {
      write(out, first);
      return true;
    }
    for (let i = 1; i < track.length; i++) {
      const b = track[i]!;
      if (r > b.t) continue;
      const a = track[i - 1]!;
      const k = (r - a.t) / (b.t - a.t);
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      out.z = a.z + (b.z - a.z) * k;
      out.ry = a.ry + shortestArc(a.ry, b.ry) * k;
      out.moving = a.moving;
      return true;
    }
    write(out, track[track.length - 1]!);
    return true;
  }

  forget(id: PlayerId): void {
    this.tracks.delete(id);
  }

  clear(): void {
    this.tracks.clear();
    this.offsets.length = 0;
    this.offset = 0;
  }
}
