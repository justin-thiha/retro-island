// The public entry: the page in index.html and any other host page mount the app through it.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { newBootSession } from './app/boot';
import { startClientStore } from './app/clientStore';
import { configure, type RetroIslandConfig } from './app/config';
import { isPhone, readSignals } from './app/device';
import { markReducedMotion } from './app/motion';
import { mountConsole } from './facilitator/consoleEntry';
import { parseRoomHash } from './net/links';

export type { RetroIslandConfig };

export interface MountedRetroIsland {
  /** Leaves the room and empties the element. The room link stays in the address bar. Safe to call again, even after another mount. */
  unmount(): void;
}

let mounted = false;

/**
 * Runs the whole app inside `element`, which should fill the viewport. One at a time per page: the app
 * owns the URL fragment, the pointer lock and the keyboard while it is mounted.
 */
export function mountRetroIsland(element: HTMLElement, config: RetroIslandConfig = {}): MountedRetroIsland {
  if (mounted) throw new Error('Retro Island is already mounted on this page. Unmount it first.');
  configure(config);
  mounted = true;
  const signals = readSignals();
  startClientStore(isPhone(signals), signals.coarsePrimary);
  const unmark = markReducedMotion(element);
  // T78: the facilitator's console tab relays through the island tab and never joins the room.
  const link = parseRoomHash(location.hash);
  if (link?.kind === 'console') {
    const unmountConsole = mountConsole(element, link.roomId);
    let open = true;
    return {
      unmount() {
        if (!open) return;
        open = false;
        unmountConsole();
        unmark();
        mounted = false;
      },
    };
  }
  const session = newBootSession();
  const root = createRoot(element);
  let live = true;
  root.render(
    <StrictMode>
      <App session={session} />
    </StrictMode>,
  );
  return {
    unmount() {
      if (!live) return;
      live = false;
      session.end();
      root.unmount();
      unmark();
      mounted = false;
    },
  };
}
