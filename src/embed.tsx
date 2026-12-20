// The public entry: the page in index.html and any other host page mount the app through it.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { newBootSession } from './app/boot';
import { useClientStore } from './app/clientStore';
import { configure, type RetroIslandConfig } from './app/config';
import { mountConsole } from './facilitator/consoleEntry';
import { parseRoomHash } from './net/links';
import { preloadHouseHead } from './world/character/arms';
import { preloadKit } from './world/look/kit';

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
        mounted = false;
      },
    };
  }
  // Here, not at import: the models' address depends on the config.
  preloadHouseHead();
  preloadKit();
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
      // The settings are the player's, saved in this browser, so they outlive the mount.
      useClientStore.setState({ ...useClientStore.getInitialState(), settings: useClientStore.getState().settings }, true);
      mounted = false;
    },
  };
}
