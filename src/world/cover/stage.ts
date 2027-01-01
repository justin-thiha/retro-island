// When covers play and what each shows at a moment (T95), to art/motion/fx.json `covers` and `coverRules`. Times are in ms.

import fx from '../../../art/motion/fx.json';
import type { Mask } from '../transitions';

export type CoverId = Mask | 'teleport';

export interface CoverTiming {
  readonly inMs: number;
  readonly holdMs: number;
  readonly outMs: number;
}

const { easePower } = fx.coverRules;
/** The fade in a cover's place on Low and under reduced motion. It stays solid long enough for a 30 Hz frame to land on it. */
export const FADE: CoverTiming = { inMs: 40, holdMs: fx.tiers.fadeMs - 80, outMs: 40 };
/** WCAG 2.3.1: a cover is one flash, and no two start within a second. */
export const APART_MS = 1000;

/** How much of the screen is covered, 0 to 1. */
export function covered(ms: number, { inMs, holdMs, outMs }: CoverTiming): number {
  if (ms <= 0) return 0;
  if (ms < inMs) return (ms / inMs) ** easePower;
  if (ms <= inMs + holdMs) return 1;
  return Math.max(0, 1 - (ms - inMs - holdMs) / outMs) ** easePower;
}

export const fadeAlpha = (ms: number): number => Math.max(0, Math.min(1, ms / FADE.inMs, (fx.tiers.fadeMs - ms) / FADE.outMs));

export interface Look {
  readonly id: CoverId;
  readonly fade: boolean;
  /** The covered share, or the fade's alpha. */
  readonly share: number;
  /** On the way out, past full cover. */
  readonly leaving: boolean;
}

interface Playing {
  readonly id: CoverId;
  readonly fade: boolean;
  at: number;
  /** What a phase's cover hides, and the newest gather's jump. Both run once the screen is covered. */
  readonly change: (() => void) | null;
  jump: (() => void) | null;
  changed: boolean;
}

const timing = ({ id, fade }: Playing): CoverTiming => (fade ? FADE : fx.covers[id]);
const clearsAt = (p: Playing): number => timing(p).inMs + timing(p).holdMs;
const endsAt = (p: Playing): number => clearsAt(p) + timing(p).outMs;

/** One cover at a time. A phase's cover is dropped when it cannot start at once; a gather's iris waits its turn. */
export class Stage {
  private now: Playing | null = null;
  private waiting: { readonly fade: boolean; readonly jump: () => void } | null = null;
  private lastStart = -Infinity;

  /** Starts a phase's cover at `t`, and runs `change` once it covers the screen. False, and nothing runs, if it cannot start now. */
  phase(id: Mask, fade: boolean, t: number, change: () => void): boolean {
    if (!this.free(t) || this.waiting) return false;
    this.start({ id, fade, change, jump: null }, t);
    return true;
  }

  /** Runs `jump` behind the iris, or behind whatever already covers the screen. It replaces an earlier gather's still to come. */
  gather(fade: boolean, t: number, jump: () => void): void {
    const { now } = this;
    if (now && !now.changed) now.jump = jump;
    else if (now && t - now.at < clearsAt(now)) jump();
    else if (this.free(t) && !this.waiting) this.start({ id: 'teleport', fade, change: null, jump }, t);
    else this.waiting = { fade, jump };
  }

  /** Forgets a gather still to come, for one that has jumped with no cover. */
  dropJump(): void {
    this.waiting = null;
    if (this.now) this.now.jump = null;
  }

  /** Moves on to `t`: makes the changes due behind the cover, and says what to draw. */
  frame(t: number): Look | null {
    // A frame that ran past full cover is put back to it, so the change is never seen bare.
    if (this.now && !this.now.changed && t - this.now.at > clearsAt(this.now)) this.lastStart = this.now.at = t - timing(this.now).inMs;
    if (this.now && t - this.now.at >= endsAt(this.now)) this.now = null;
    if (this.waiting && this.free(t)) {
      this.start({ id: 'teleport', fade: this.waiting.fade, change: null, jump: this.waiting.jump }, t);
      this.waiting = null;
    }
    const { now } = this;
    if (!now) return null;
    const ms = t - now.at;
    if (!now.changed && ms >= timing(now).inMs) {
      now.changed = true;
      now.change?.();
      now.jump?.();
    }
    return { id: now.id, fade: now.fade, share: now.fade ? fadeAlpha(ms) : covered(ms, fx.covers[now.id]), leaving: ms > clearsAt(now) };
  }

  /** Forgets everything, changes still owed included. */
  clear(): void {
    this.now = null;
    this.waiting = null;
  }

  private free(t: number): boolean {
    return t - this.lastStart >= APART_MS && (this.now === null || (this.now.changed && t - this.now.at >= endsAt(this.now)));
  }

  private start(next: Omit<Playing, 'at' | 'changed'>, t: number): void {
    this.now = { ...next, at: t, changed: false };
    this.lastStart = t;
  }
}
