// How one mount finds its room: from the link in the address bar, or by creating one.
import { facilitatorHash, parseRoomHash, playerHash } from '../net/links';
import type { FacToken, RoomId } from '../net/protocol';
import { createRoom } from '../net/room';
import { roomHost } from './config';
import { loadFacToken, saveFacToken } from './identity';

export type Boot =
  | { readonly kind: 'creating' }
  | { readonly kind: 'failed'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly roomId: RoomId;
      readonly facToken: FacToken | null;
      /** Set only on the load that created the room: the one time the link is shown. */
      readonly facilitatorLink: string | null;
    };

const base = () => `${location.pathname}${location.search}`;

/**
 * A link joins an existing room and never creates one, so a closed room stays
 * closed. A facilitator link is stored and replaced by the player link, so the
 * address bar never shows the token. An empty hash creates a room.
 */
function readBoot(ended: () => boolean): { readonly boot: Boot; readonly creating: Promise<Boot> | null } {
  const host = roomHost();
  if (!host) {
    return { boot: { kind: 'failed', message: 'No room server is configured for this page.' }, creating: null };
  }
  const link = parseRoomHash(location.hash);
  if (!link) return { boot: { kind: 'creating' }, creating: create(host, ended) };
  // The console mounts on its own (embed.tsx); a console link that reaches here opens that room's island.
  const facToken = link.kind === 'island' ? link.facToken : null;
  if (facToken || link.kind === 'console') {
    if (facToken) saveFacToken(link.roomId, facToken);
    history.replaceState(null, '', base() + playerHash(link.roomId));
  }
  return { boot: { kind: 'ready', roomId: link.roomId, facToken: facToken ?? loadFacToken(link.roomId), facilitatorLink: null }, creating: null };
}

async function create(host: string, ended: () => boolean): Promise<Boot> {
  const created = await createRoom(host);
  // The page belongs to the host again, or to a later mount. The room nobody entered expires on its own.
  if (ended()) return { kind: 'creating' };
  if (!created.ok) {
    return {
      kind: 'failed',
      message: created.reason === 'unreachable' ? 'The room server could not be reached. Reload to try again.' : 'The room server refused to create a room.',
    };
  }
  const { roomId, facToken } = created;
  saveFacToken(roomId, facToken);
  history.replaceState(null, '', base() + playerHash(roomId));
  return { kind: 'ready', roomId, facToken, facilitatorLink: `${location.origin}${base()}${facilitatorHash(roomId, facToken)}` };
}

export interface BootSession {
  /** Reads the address bar on the first call only: StrictMode runs initialisers twice, and a second read would create a second room. */
  current(): Boot;
  /** The room being created, if this mount is creating one. */
  created(): Promise<Boot> | null;
  /** After this, a room still being created changes neither the address bar nor storage. */
  end(): void;
}

export function newBootSession(): BootSession {
  let started: ReturnType<typeof readBoot> | null = null;
  let over = false;
  const start = () => (started ??= readBoot(() => over));
  return {
    current: () => start().boot,
    created: () => start().creating,
    end: () => {
      over = true;
    },
  };
}
