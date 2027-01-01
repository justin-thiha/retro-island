import type { RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';

/**
 * Calls back for each change of view as it arrives, straight from the room, since React may skip a view between
 * renders. A welcome starts over from the next view, so catching up after a dropped connection is silent.
 */
export function followViews(room: Pick<RoomClient, 'getView' | 'subscribe'>, onChange: (prev: PlayerView, next: PlayerView) => void): () => void {
  let { spawn } = room.getView();
  let prev: PlayerView | null = null;
  let leaveRetro: (() => void) | null = null;
  const onRoom = () => {
    const { spawn: latest, retro } = room.getView();
    if (latest !== spawn) {
      spawn = latest;
      prev = null;
    }
    if (retro === null || leaveRetro !== null) return;
    prev = retro.view();
    leaveRetro = retro.subscribe(() => {
      const was = prev;
      prev = retro.view();
      if (was !== null) onChange(was, prev);
    });
  };
  onRoom();
  const leaveRoom = room.subscribe(onRoom);
  return () => {
    leaveRoom();
    leaveRetro?.();
  };
}
