import { RemoteRoom, type Room } from '../net/retroRoom';
import type { RoomView } from '../net/room';
import type { PlayerView } from '../retro/project';

/** For tests: the room as followViews sees it, with the welcomes and views the server would send. */
export function fakeRoom() {
  const listeners = new Set<() => void>();
  let view: Pick<RoomView, 'spawn' | 'retro'> = { spawn: null, retro: null };
  let remote: RemoteRoom | null = null;
  const update = (next: Partial<typeof view>) => {
    view = { ...view, ...next };
    for (const l of listeners) l();
  };
  return {
    client: {
      getView: () => view as RoomView,
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    },
    welcome: () => update({ spawn: { x: 0, z: 0 } }),
    rosterChange: () => update({}),
    receive(next: PlayerView) {
      if (remote) return remote.receive({ type: 'view', version: 1, view: next });
      remote = new RemoteRoom(() => 'sent', next);
      update({ retro: remote as Room });
    },
  };
}
