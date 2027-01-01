import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3, type Camera } from 'three';
import { useClientStore } from '../../app/clientStore';
import { boardOpen } from '../../app/inputMode';
import { coverMode, fxTier, reducedMotion } from '../../app/motion';
import { drawCovers } from '../../app/phaseCover';
import type { Point } from '../../net/protocol';
import type { PlayerView } from '../../retro/project';
import { motionTime } from '../motion/clock';
import type { PlayerState } from '../player/controller';
import { CoverQuad } from './quad';
import { Stage, type CoverId, type Look } from './stage';
import './cover.css';

/** The iris closes on the middle of the body, not its feet. */
const MIDDLE = 0.8;
/** Past this share the names over people's heads, which are drawn over the canvas, go with the world. */
const NAMES_GO = 0.25;

export interface CoverLog {
  readonly id: CoverId;
  readonly fade: boolean;
  /** On the game's clock, in ms. */
  readonly at: number;
  endedAt: number | null;
  /** The covered share at each frame, by ms into it. */
  readonly frames: { readonly ms: number; readonly share: number; readonly centre: readonly [number, number] }[];
}

declare global {
  interface Window {
    /** Dev only: every cover this page played, oldest first. */
    __covers?: CoverLog[];
  }
}

const clockMs = () => motionTime() * 1000;
const fades = () => coverMode(fxTier(useClientStore.getState()), reducedMotion()) === 'fade';

/** A value outside React, read in the same pass as the retro's view, so neither is drawn a render ahead of the other. */
function held() {
  let view: PlayerView | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => view,
    set(next: PlayerView | null) {
      if (view === next) return;
      view = next;
      for (const l of listeners) l();
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

export interface Covers {
  /** Runs `jump` once the iris has closed on the player. */
  gather(jump: () => void): void;
  /** The view from before a phase change until its cover hides the world, then null. */
  readonly before: PlayerView | null;
  /** Draws what covers the screen, over a finished frame. */
  draw(camera: Camera): void;
}

/** The full-screen covers and the gather's iris, on the game's clock (T95, D22). `stop` is new on each welcome, which forgets them. */
export function useCovers({ player, stop }: { player: RefObject<PlayerState>; stop: Point }): Covers {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const quad = useRef<CoverQuad | null>(null);
  const look = useRef<Look | null>(null);
  const stage = useMemo(() => new Stage(), []);
  const was = useMemo(held, []);
  const before = useSyncExternalStore(was.subscribe, was.get);
  const at = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const made = new CoverQuad(gl);
    quad.current = made;
    return () => {
      quad.current = null;
      made.dispose();
    };
  }, [gl]);

  useEffect(() => {
    const forget = () => {
      stage.clear();
      was.set(null);
    };
    const leave = drawCovers((mask, view) => {
      const { input, setupOpen } = useClientStore.getState();
      // A stopped canvas would hold it until the page is seen again, and the board and setup hide the island.
      if (get().frameloop === 'never' || boardOpen(input) || setupOpen) return false;
      const fade = fades() || !quad.current?.ready(mask);
      if (!stage.phase(mask, fade, clockMs(), () => was.set(null))) return false;
      was.set(view);
      return true;
    });
    return () => {
      leave();
      forget();
    };
  }, [stage, was, get, stop]);

  // Ahead of the player's own frame, so a jump and the first look at where it lands are the same frame.
  useFrame(() => {
    look.current = stage.frame(clockMs());
    // The canvas's own outer element, which the names are inside, or on Low beside.
    gl.domElement.parentElement?.parentElement?.toggleAttribute('data-covered', (look.current?.share ?? 0) > NAMES_GO);
  }, -0.5);

  const calls = useMemo(
    () => ({
      gather(jump: () => void) {
        // Nothing draws an iris on a stopped canvas, and a dive ends the session before one could close.
        if (get().frameloop === 'never' || player.current.mode.kind === 'diving') {
          stage.dropJump();
          jump();
        } else stage.gather(fades(), clockMs(), jump);
      },
      draw(camera: Camera) {
        const now = look.current;
        const centre = { x: 0.5, y: 0.5 };
        if (now?.id === 'teleport' && useClientStore.getState().cameraMode === 'orbit') {
          const { x, y, z } = player.current.position;
          at.set(x, y + MIDDLE, z).project(camera);
          // Following someone else can leave the body off the screen, or behind the camera.
          if (at.z < 1) Object.assign(centre, { x: Math.min(1, Math.max(0, (at.x + 1) / 2)), y: Math.min(1, Math.max(0, (at.y + 1) / 2)) });
        }
        if (import.meta.env.DEV) log(now, centre);
        if (now) quad.current?.draw(now, centre);
      },
    }),
    [get, stage, player, at],
  );
  return { before, ...calls };
}

function log(now: Look | null, centre: { readonly x: number; readonly y: number }): void {
  const list = (window.__covers ??= []);
  const last = list.at(-1);
  const open = last && last.endedAt === null ? last : null;
  if (open && (now === null || now.id !== open.id)) open.endedAt = clockMs();
  if (!now) return;
  if (!open || open.endedAt !== null) list.push({ id: now.id, fade: now.fade, at: clockMs(), endedAt: null, frames: [] });
  const playing = list.at(-1)!;
  playing.frames.push({ ms: clockMs() - playing.at, share: now.share, centre: [centre.x, centre.y] });
}
