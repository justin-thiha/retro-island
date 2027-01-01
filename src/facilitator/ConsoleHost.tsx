import { useEffect, useRef } from 'react';
import { useClientStore } from '../app/clientStore';
import { useRetro } from '../app/store';
import { consoleHash } from '../net/links';
import type { RoomId } from '../net/protocol';
import type { RoomError } from '../net/retroRoom';
import { consoleWindowName, hostConsole, webLocks, type ConsoleHost as Host, type ConsoleRequest } from './relay';

/**
 * The island tab's half of T78's console, for the facilitator only: hosts the relay and lends
 * the command bar its console hook. Renders nothing. Handing over the role stops it, which says
 * goodbye, so a console never keeps driving for someone who is no longer the facilitator.
 */
export function ConsoleHost({ roomId }: { roomId: RoomId }) {
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  return facilitating ? <Hosting roomId={roomId} /> : null;
}

function Hosting({ roomId }: { roomId: RoomId }) {
  const view = useRetro((s) => s.view);
  const extras = useRetro((s) => s.extras);
  const dispatch = useRetro((s) => s.dispatch);
  const gather = useRetro((s) => s.gather);
  const setExtras = useRetro((s) => s.setExtras);
  const latest = useRef({ view, extras, dispatch, gather, setExtras });
  latest.current = { view, extras, dispatch, gather, setExtras };
  const host = useRef<Host | null>(null);

  useEffect(() => {
    const locks = webLocks();
    if (locks === null) return;
    const { setConsole } = useClientStore.getState();
    const url = `${location.origin}${location.pathname}${location.search}${consoleHash(roomId)}`;
    // A named window: opening it again brings the open console forward instead of a second one.
    const toConsole = () => void window.open(url, consoleWindowName(roomId));
    const lend = (open: boolean) => setConsole({ open, openConsole: toConsole, focusConsole: toConsole });
    const perform = async (r: ConsoleRequest): Promise<RoomError | null> => {
      const s = latest.current;
      switch (r.type) {
        case 'event':
          return s.dispatch(r.event);
        case 'gather':
          return s.gather();
        case 'extras':
          s.setExtras(r.extras);
          return null;
        case 'setup':
          useClientStore.getState().setSetupOpen(true);
          return null;
        default:
          // A console tab on an older build can ask for something this island no longer does.
          return { code: 'malformed' };
      }
    };
    const h = hostConsole(roomId, { view: () => latest.current.view, extras: () => latest.current.extras, perform }, locks, lend);
    host.current = h;
    lend(false);
    const bye = () => h.close();
    window.addEventListener('pagehide', bye);
    return () => {
      window.removeEventListener('pagehide', bye);
      h.close();
      host.current = null;
      setConsole(null);
    };
  }, [roomId]);

  useEffect(() => host.current?.publish(), [view, extras]);
  return null;
}
