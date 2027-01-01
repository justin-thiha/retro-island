import { useEffect } from 'react';
import type { MutablePose } from '../net/interpolate';
import type { RoomClient } from '../net/room';
import { facilitatorStop, followable } from '../world/camera/follow';
import { useClientStore } from './clientStore';
import { stopsFollowing } from './controls';
import { useRetro } from './store';

/** Often enough that the board turns as the facilitator arrives; the camera reads every frame itself. */
const STOP_POLL_MS = 200;

/**
 * What following needs outside the canvas (T86), so the board follows with no 3D world too: which
 * stop the facilitator is at, and every way following ends other than its button.
 */
export function FollowFacilitator({ room }: { room: RoomClient }) {
  const leader = useRetro((s) => followable(s.view));
  const following = useClientStore((s) => s.following);

  // The facilitator left, or the role changed hands: the choice was to follow that person.
  useEffect(() => () => useClientStore.getState().setFollowing(false), [leader]);

  useEffect(() => {
    if (!following || leader === null) return;
    const pose: MutablePose = { x: 0, y: 0, z: 0, ry: 0, moving: false };
    const read = () => {
      if (room.sampleRemote(leader, performance.now(), pose)) useClientStore.getState().setFollowStop(facilitatorStop(pose));
    };
    read();
    const timer = setInterval(read, STOP_POLL_MS);
    return () => clearInterval(timer);
  }, [following, leader, room]);

  useEffect(() => {
    if (!following) return;
    const stop = () => useClientStore.getState().setFollowing(false);
    const down = (e: KeyboardEvent) => {
      if (stopsFollowing(e.code, useClientStore.getState().input)) stop();
    };
    window.addEventListener('keydown', down);
    // Escape under pointer lock reaches the page only as the lock ending. Switching windows ends it too, and keeps following.
    const unsubscribe = useClientStore.subscribe(({ input }, { input: was }) => {
      const released = was.mode === 'explore' && was.locked && input.mode === 'explore' && !input.locked;
      if (released && document.hasFocus()) stop();
    });
    return () => {
      window.removeEventListener('keydown', down);
      unsubscribe();
    };
  }, [following]);

  return null;
}
