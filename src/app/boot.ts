// How one mount finds its room: from the link in the address bar, or by creating one.
import { facilitatorHash, parseRoomHash, playerHash } from '../net/links';
import type { FacToken, RoomId } from '../net/protocol';
import { createRoom } from '../net/room';
import { roomHost } from './config';
import { isCreator, loadFacToken, loadIdentity, markCreated, saveFacToken } from './identity';

export type Boot =
  | { readonly kind: 'creating' }
  | { readonly kind: 'failed'; readonly message: string }
  /** The room server cannot be reached because this device has no network. BootSession.retry starts over. */
  | { readonly kind: 'offline' }
  | {
      readonly kind: 'ready';
      readonly roomId: RoomId;
      readonly facToken: FacToken | null;
      /** Set in the tab that created the room until its creator joins: the join screen asks for the link to be saved. */
      readonly facilitatorLink: string | null;
      /** This tab created the room, rather than opening its link. */
      readonly created: boolean;
    };

const base = () => `${location.pathname}${location.search}`;
const linkOf = (roomId: RoomId, facToken: FacToken) => `${location.origin}${base()}${facilitatorHash(roomId, facToken)}`;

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
  const { roomId } = link;
  const held = facToken ?? loadFacToken(roomId);
  const created = isCreator(roomId);
  const facilitatorLink = created && held && !loadIdentity(roomId) ? linkOf(roomId, held) : null;
  return { boot: { kind: 'ready', roomId, facToken: held, facilitatorLink, created }, creating: null };
}

async function create(host: string, ended: () => boolean): Promise<Boot> {
  const created = await createRoom(host);
  // The page belongs to the host again, or to a later mount. The room nobody entered expires on its own.
  if (ended()) return { kind: 'creating' };
  if (!created.ok && created.reason === 'unreachable' && navigator.onLine === false) return { kind: 'offline' };
  if (!created.ok) {
    return {
      kind: 'failed',
      message: created.reason === 'unreachable' ? 'The room server could not be reached. Reload to try again.' : 'The room server refused to create a room.',
    };
  }
  const { roomId, facToken } = created;
  saveFacToken(roomId, facToken);
  markCreated(roomId);
  history.replaceState(null, '', base() + playerHash(roomId));
  return { kind: 'ready', roomId, facToken, facilitatorLink: linkOf(roomId, facToken), created: true };
}

export interface BootSession {
  /** Reads the address bar on the first call only: StrictMode runs initialisers twice, and a second read would create a second room. */
  current(): Boot;
  /** The room being created, if this mount is creating one. */
  created(): Promise<Boot> | null;
  /** Starts over if the last attempt ended offline, and does nothing otherwise, so two calls never create two rooms. */
  retry(): void;
  /** After this, a room still being created changes neither the address bar nor storage. */
  end(): void;
}

export function newBootSession(): BootSession {
  let started: ReturnType<typeof readBoot> | null = null;
  let offline = false;
  let over = false;
  const start = () => {
    if (started) return started;
    started = readBoot(() => over);
    void started.creating?.then((boot) => {
      offline = boot.kind === 'offline';
    });
    return started;
  };
  return {
    current: () => start().boot,
    created: () => start().creating,
    retry: () => {
      if (!offline) return;
      offline = false;
      started = null;
    },
    end: () => {
      over = true;
    },
  };
}
