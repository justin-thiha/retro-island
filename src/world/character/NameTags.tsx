import { useMemo, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3, type Object3D } from 'three';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { useMotionGate } from '../../app/motion';
import type { PlayerId } from '../../retro/types';
import { REACTION_FACE, type Reaction } from '../../toys/reactions';
import { gsap, useGSAP } from '../motion/clock';
import type { ShownReaction } from '../useRetroView';
import { shown } from './Smoke';

const TAG_STYLE = {
  padding: '2px 8px',
  borderRadius: 6,
  background: 'rgb(255 248 238 / 0.9)',
  color: '#2b2a33',
  font: '600 13px system-ui, sans-serif',
  whiteSpace: 'nowrap',
} as const;

/**
 * Above the name, and above a raised hand or a reaction. The tag is over eye level, so this keeps a button off
 * the middle of the screen, where the click that captures the mouse lands.
 */
const actionStyle = (lifted: boolean) => ({ position: 'absolute', left: '50%', bottom: lifted ? 66 : 28, transform: 'translateX(-50%)' }) as const;

/** Lifted clear above where the tag sits. */
const MARKS_STYLE = { position: 'relative', transform: 'translateY(-34px)' } as const;
/** A plain glyph on the tag's chip: T69's raised hand and T68's reactions. */
const MARK_STYLE = { ...TAG_STYLE, display: 'block', padding: '0 6px', font: '22px/1.3 system-ui, sans-serif' } as const;
/** Out of the flow, so the hand stays centred over the tag. */
const BESIDE_HAND = { position: 'absolute', left: 'calc(100% + 4px)', top: 0 } as const;
const POP_S = 0.25;

/** What floats over one body. */
export interface TagFace {
  readonly name: string;
  readonly playerId: PlayerId | undefined;
  /** Draws the name; a body can have a hand up or a reaction without one. */
  readonly tag: boolean;
  readonly leads: boolean;
  /** Beside the name; takes pointer events only if it asks for them itself. */
  readonly action: ReactNode;
  readonly hand: boolean;
  readonly reaction: ShownReaction | null;
}

export const hasMarks = (face: Pick<TagFace, 'hand' | 'reaction'>): boolean => face.hand || face.reaction !== null;

export function NameTag({ name, playerId, leads, action, hand, reaction }: TagFace) {
  return (
    <>
      <span style={TAG_STYLE} data-name-tag={playerId}>
        {name}
        {leads && <span data-facilitator-tag=""> · facilitator</span>}
      </span>
      {action && <div style={actionStyle(hasMarks({ hand, reaction }))}>{action}</div>}
    </>
  );
}

/** The raised hand, and a reaction in its place or to its right. */
export function Marks({ name, playerId, hand, reaction }: TagFace) {
  return (
    <div style={MARKS_STYLE}>
      {hand && (
        <span style={MARK_STYLE} role="img" aria-label={`${name} has a hand up`} data-hand-up={playerId}>
          ✋
        </span>
      )}
      {reaction && (
        <div style={hand ? BESIDE_HAND : undefined}>
          <ReactionMark key={reaction.key} name={name} playerId={playerId} reaction={reaction.reaction} />
        </div>
      )}
    </div>
  );
}

function ReactionMark({ name, playerId, reaction }: Pick<TagFace, 'name' | 'playerId'> & { reaction: Reaction }) {
  const mark = useRef<HTMLSpanElement>(null);
  const { tier, reduced } = useMotionGate();
  useGSAP(() => {
    if (tier === 'low' || reduced) return;
    gsap.from(mark.current, { scale: 0.4, y: 12, duration: POP_S, ease: 'back.out(2)', clearProps: 'transform' });
  });
  const { glyph, label } = REACTION_FACE[reaction];
  return (
    <span ref={mark} style={MARK_STYLE} role="img" aria-label={`${name}: ${label}`} data-reaction-over={playerId} data-reaction={reaction}>
      {glyph}
    </span>
  );
}

interface Entry {
  readonly key: string;
  readonly face: TagFace;
  /** The body, with its feet at the origin, and the tag's height above them. */
  readonly body: RefObject<Object3D | null>;
  readonly y: number;
  readonly el: RefObject<HTMLDivElement | null>;
}

const entries = createStore<readonly Entry[]>(() => []);

/** Puts one body's tag in the overlay until the returned function is called. */
export function showTag(tag: Omit<Entry, 'el'>): () => void {
  const entry: Entry = { ...tag, el: { current: null } };
  entries.setState((all) => [...all, entry], true);
  return () => entries.setState((all) => all.filter((e) => e !== entry), true);
}

// One stacking context under the board and the HUD (z-index 10), so the tags inside can take any order among themselves.
const OVERLAY: CSSProperties = { position: 'absolute', inset: 0, zIndex: 9, overflow: 'hidden', pointerEvents: 'none' };
// Hidden until its first pose.
const PLACED: CSSProperties = { position: 'absolute', top: 0, left: 0, display: 'none' };
const CENTRED: CSSProperties = { position: 'absolute', transform: 'translate(-50%, -50%)' };

/** Every tag, raised hand and reaction in one overlay, beside the canvas. `PoseNameTags` moves them. */
export function NameTags() {
  const all = useStore(entries);
  return (
    <div data-tag-overlay style={OVERLAY}>
      {all.map(({ key, face, el }) => (
        <div key={key} ref={el} style={PLACED}>
          {face.tag && (
            <div style={CENTRED}>
              <NameTag {...face} />
            </div>
          )}
          {hasMarks(face) && (
            <div style={CENTRED}>
              <Marks {...face} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Moves the overlay's tags to their bodies, once the bodies and the camera are posed. */
export function PoseNameTags() {
  const at = useMemo(() => new Vector3(), []);
  const near = useRef<{ el: HTMLDivElement; far: number }[]>([]);
  useFrame(({ camera, size }) => {
    const seen = near.current;
    seen.length = 0;
    camera.updateWorldMatrix(true, false);
    for (const { body, y, el: { current: el } } of entries.getState()) {
      const o = body.current;
      if (!el) continue;
      if (!o || !shown(o)) {
        el.style.display = 'none';
        continue;
      }
      o.updateWorldMatrix(true, false);
      at.set(0, y, 0).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      // Behind the camera, or level with it, as when two bodies share a spot: there it projects to infinity.
      if (at.z > -0.01) {
        el.style.display = 'none';
        continue;
      }
      seen.push({ el, far: at.length() });
      at.applyMatrix4(camera.projectionMatrix);
      el.style.display = 'block';
      el.style.transform = `translate3d(${((at.x + 1) * size.width) / 2}px,${((1 - at.y) * size.height) / 2}px,0)`;
    }
    seen.sort((a, b) => b.far - a.far).forEach(({ el }, i) => (el.style.zIndex = String(i)));
  }, 0.9);
  return null;
}
