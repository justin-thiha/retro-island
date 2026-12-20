// Mounts T78's console in a tab of its own: no room socket, no canvas, only the relay to the island tab.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { RoomId } from '../net/protocol';
import { ConsoleApp } from './Console';
import { CONSOLE_COPY } from './copy';
import { consoleWindowName, RelayRoom, webLocks } from './relay';

/** Returns the unmount. With no Web Locks (an insecure origin) the console only says it is waiting. */
export function mountConsole(element: HTMLElement, roomId: RoomId): () => void {
  const title = document.title;
  document.title = CONSOLE_COPY.chrome.tab;
  // The island's Open console and Go to console reach this tab by name, even after it reloads.
  window.name = consoleWindowName(roomId);
  const locks = webLocks();
  const relay = locks === null ? null : new RelayRoom(roomId, locks);
  const bye = () => relay?.close();
  window.addEventListener('pagehide', bye);
  const root = createRoot(element);
  root.render(<StrictMode>{relay ? <ConsoleApp relay={relay} /> : <p>{CONSOLE_COPY.waiting.body}</p>}</StrictMode>);
  return () => {
    window.removeEventListener('pagehide', bye);
    relay?.close();
    root.unmount();
    document.title = title;
  };
}
