import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import { useClientStore } from '../../app/clientStore';
import { onAct } from '../../app/gameInput';
import { movementEnabled } from '../../app/inputMode';
import type { RoomClient } from '../../net/room';
import { heldBy } from '../../net/toys';
import type { PlayerId } from '../../retro/types';
import { island } from '../../toys/arc';
import { throwStart } from '../../toys/model';
import { playerThrowVelocity, wriggle } from '../../toys/stack';
import { REACH } from '../aim';
import { eyeOf } from '../camera/firstPerson';
import { drawnFeet } from '../RemotePlayers';
import type { Vec3 } from '../vec3';
import { aimedPlayer, type AimedPlayer } from './bodies';
import { carriedTop, CRATE, gAction, type GAction, grabFromCrate, grabHint, throwVelocity } from './intent';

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
  const forward = useRef(new Vector3()).current;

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
  /** A send would reach the room, and the camera is this player's: not while following or on the way back (T86). */
  const ready = (): boolean => {
    const { input, cameraAway } = useClientStore.getState();
    return room.getView().status === 'open' && !cameraAway && movementEnabled(input);
  };
  /** What G does, or would do once `ready`: until then nothing counts as aimed at. */
  const actionNow = (): GAction | null => {
    const { retro, you } = room.getView();
    if (!retro) return null;
    const toys = retro.toys.get();
    const { aim, station } = useClientStore.getState();
    const aiming = ready();
    const body = aiming && toys.extras?.throwPlayers ? playerInSight() : null;
    return gAction({ view: retro.view(), toys, you, aim: aiming ? aim : null, body, station, now: performance.now() });
  };

  // Mounted after AimRay, so the hint words this frame's aim.
  useFrame(() => {
    const { players } = room.getView();
    useClientStore.getState().setGrabHint(grabHint(actionNow(), (id) => players.get(id)?.name));
  });
  useEffect(() => () => useClientStore.getState().setGrabHint(null), []);

  useEffect(() => {
    let presses: number[] = [];

    /** The room, once its toys can be used. */
    const toyRoom = () => {
      const { retro } = room.getView();
      return ready() && retro?.toys.get().extras ? retro : null;
    };
    const jumped = () => {
      const retro = toyRoom();
      if (!retro || useClientStore.getState().carry !== 'carried') return;
      const w = wriggle(presses, performance.now());
      presses = w.presses;
      if (w.free) void retro.struggle();
    };
    const grabOrPutDown = () => {
      const retro = toyRoom();
      if (!retro) return;
      const { aim } = useClientStore.getState();
      const action = actionNow();
      switch (action?.kind) {
        case 'setDownPlayer':
          return void retro.setDownPlayer(action.id);
        case 'grabPlayer':
          return void retro.grabPlayer(action.id);
        case 'grab':
          if (action.toy.kind === 'plane' && aim?.id === CRATE) return void grabFromCrate(action.toy.id, (toy) => retro.grab(toy));
          return void retro.grab(action.toy);
        case 'place':
          return void retro.dispatch({ type: 'crystal/place', card: action.card });
        case 'drop':
          return void retro.dropToy();
      }
    };

    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space') jumped();
      if (e.code === 'KeyG') grabOrPutDown();
    };

    const throwHeld = () => {
      const retro = toyRoom();
      if (!retro) return;
      const { you } = room.getView();
      const toys = retro.toys.get();
      const top = carriedTop(toys.riders, you);
      if (top) {
        void retro.throwPlayer(top, playerThrowVelocity(look()));
        return;
      }
      const mine = heldBy(toys, you);
      const pose = room.localPose();
      if (!mine || !pose) return;
      const hand = throwStart(pose, mine.kind, island);
      void retro.throwToy({
        from: { x: round(hand.x), y: round(hand.y), z: round(hand.z) },
        v: throwVelocity(look()),
      });
    };

    // The click that takes pointer lock lands before the lock exists, so it never throws.
    const click = (e: MouseEvent) => {
      if (e.button === 0 && document.pointerLockElement) throwHeld();
    };
    const offAct = onAct((a) => {
      if (a.type === 'jump') jumped();
      if (a.type === 'grab') grabOrPutDown();
      if (a.type === 'throw') throwHeld();
    });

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
      offAct();
      window.removeEventListener('keydown', down);
      window.removeEventListener('mousedown', click);
      if (import.meta.env.DEV) delete window.__carry;
    };
  }, [room, camera]);

  return null;
}
