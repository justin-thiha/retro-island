import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { useClientStore } from '../../app/clientStore';
import { onAct } from '../../app/gameInput';
import { movementEnabled } from '../../app/inputMode';
import type { Colour } from '../../net/protocol';
import type { RoomClient } from '../../net/room';
import { heldBy, type ToyState } from '../../net/toys';
import type { Gesture, Hold } from '../character/armPose';
import type { Motion } from '../character/locomotion';
import { PRESETS } from '../character/preset';
import { Hands } from './Hands';

const NONE: ToyState = { extras: null, carried: [], riders: new Map(), reactions: null };

const noSubscribe = () => () => {};
const none = () => NONE;

/**
 * Feeds the first-person arms what the player holds and does. A held toy is cradled, and
 * reads its draw point from firstPersonAnchor().
 */
export function FirstPersonArms({ room, colour, motion }: { room: RoomClient; colour: Colour; motion: RefObject<Motion> }) {
  const visible = useClientStore((s) => s.cameraMode === 'first' && !s.cameraAway);
  const toys = room.getView().retro?.toys ?? null;
  const toyState = useSyncExternalStore(toys?.subscribe ?? noSubscribe, toys?.get ?? none);
  const toy = heldBy(toyState, room.getView().you);
  // A carried player rides the roof, not the hands (T41).
  const hold: Hold = toy ? 'cradle' : 'none';
  const [gesture, setGesture] = useState<{ kind: Gesture; at: number } | null>(null);
  const held = useRef(toy);

  useEffect(() => {
    const was = held.current;
    held.current = toy;
    if (!was && toy) setGesture({ kind: 'grab', at: performance.now() });
    if (was && !toy) {
      const thrown = toyState.carried.some((c) => c.at === 'thrown' && c.toy.id === was.id);
      setGesture({ kind: thrown ? 'throw' : 'drop', at: performance.now() });
    }
  }, [toy, toyState]);

  // E at a station or at something aimed opens or casts there (StationPrompt); the hand taps.
  useEffect(() => {
    const tap = () => {
      const s = useClientStore.getState();
      if (!movementEnabled(s.input) || (s.station === null && s.aim === null)) return;
      setGesture({ kind: 'tap', at: performance.now() });
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyE' && !e.repeat) tap();
    };
    const offAct = onAct((a) => {
      if (a.type === 'interact') tap();
    });
    window.addEventListener('keydown', down);
    return () => {
      offAct();
      window.removeEventListener('keydown', down);
    };
  }, []);

  return (
    <Suspense fallback={null}>
      <Hands preset={PRESETS[colour]} visible={visible} motion={motion} hold={hold} gesture={gesture} />
    </Suspense>
  );
}
