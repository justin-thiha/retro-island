import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import { useClientStore } from '../../app/clientStore';
import { movementEnabled } from '../../app/inputMode';
import type { RoomClient } from '../../net/room';
import { heldBy } from '../../net/toys';
import type { PlayerId } from '../../retro/types';
import { handPoint } from '../../toys/model';
import { playerThrowVelocity, riderOf, topOf, wriggle } from '../../toys/stack';
import { REACH } from '../aim';
import { eyeOf } from '../camera/firstPerson';
import { drawnFeet } from '../RemotePlayers';
import type { Vec3 } from '../vec3';
import { aimedPlayer, type AimedPlayer } from './bodies';
import { grabIntent, throwVelocity } from './intent';

const round = (v: number) => Math.round(v * 100) / 100;

export interface CarryDevSnapshot {
  readonly you: PlayerId | null;
  readonly riders: [PlayerId, PlayerId][];
  /** Remote bodies' feet as drawn this frame. */
  readonly drawn: Record<string, [number, number, number]>;
  readonly aimedPlayer: AimedPlayer | null;
  readonly wriggles: number;
}

declare global {
  interface Window {
    __carry?: () => CarryDevSnapshot;
  }
}

export function GrabKeys({ room }: { room: RoomClient }) {
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const forward = new Vector3();
    let presses: number[] = [];
    const ready = () => {
      const { retro, you } = room.getView();
      if (!retro || retro.toys.get().on !== true || !movementEnabled(useClientStore.getState().input)) return null;
      const toys = retro.toys.get();
      // T41: the top of the stack on your head is what G and the click act on.
      const top = you && riderOf(toys.riders, you) !== null && !toys.riders.has(you) ? topOf(toys.riders, you) : null;
      return { retro, you, mine: heldBy(toys, you), top };
    };
    const look = (): Vec3 => {
      camera.getWorldDirection(forward);
      return { x: forward.x, y: forward.y, z: forward.z };
    };
    const playerInSight = (): AimedPlayer | null => {
      const pose = room.localPose();
      const { you, retro } = room.getView();
      if (!pose || !retro) return null;
      const riders = retro.toys.get().riders;
      const bodies = [...drawnFeet].filter(([id]) => id !== you && !riders.has(id)).map(([id, feet]) => ({ id, feet }));
      return aimedPlayer(eyeOf(pose), look(), bodies, REACH);
    };

    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' && useClientStore.getState().carry === 'carried') {
        const r = ready();
        if (!r) return;
        const w = wriggle(presses, performance.now());
        presses = w.presses;
        if (w.free) void r.retro.struggle();
        return;
      }
      if (e.code !== 'KeyG') return;
      const r = ready();
      if (!r) return;
      if (r.top) {
        void r.retro.setDownPlayer(r.top);
        return;
      }
      const { aim, station } = useClientStore.getState();
      const body = r.mine ? null : playerInSight();
      const toyAimed = aim?.kind === 'card';
      if (body && (!toyAimed || body.distance < aim.distance)) {
        void r.retro.grabPlayer(body.id);
        return;
      }
      const intent = grabIntent(r.retro.view(), r.mine, aim, station);
      if (intent?.kind === 'grab') void r.retro.grab(intent.toy);
      if (intent?.kind === 'place') void r.retro.dispatch({ type: 'crystal/place', card: intent.card });
      if (intent?.kind === 'drop') void r.retro.dropToy();
    };

    // The click that takes pointer lock lands before the lock exists, so it never throws.
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || !document.pointerLockElement) return;
      const r = ready();
      if (r?.top) {
        void r.retro.throwPlayer(r.top, playerThrowVelocity(look()));
        return;
      }
      const pose = room.localPose();
      if (!r?.mine || r.mine.kind !== 'card' || !pose) return;
      const hand = handPoint(pose);
      void r.retro.throwToy({
        from: { x: round(hand.x), y: round(hand.y), z: round(hand.z) },
        v: throwVelocity(look()),
      });
    };

    window.addEventListener('keydown', down);
    window.addEventListener('mousedown', click);
    if (import.meta.env.DEV) {
      window.__carry = () => ({
        you: room.getView().you,
        riders: [...(room.getView().retro?.toys.get().riders ?? [])],
        drawn: Object.fromEntries([...drawnFeet].map(([id, f]) => [id, [f.x, f.y, f.z]])),
        aimedPlayer: playerInSight(),
        wriggles: presses.length,
      });
    }
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('mousedown', click);
      if (import.meta.env.DEV) delete window.__carry;
    };
  }, [room, camera]);

  return null;
}
