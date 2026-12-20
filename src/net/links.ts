// The room links. All live in the URL fragment, so none reaches a server log or a
// Referer header (D3).

import { isFacToken, isRoomId, type FacToken, type RoomId } from './protocol';

export type RoomLink =
  | {
      readonly kind: 'island';
      readonly roomId: RoomId;
      /** Present only in the facilitator link. */
      readonly facToken: FacToken | null;
    }
  /** T78's facilitator console, a second tab that relays through the island tab and never joins. */
  | { readonly kind: 'console'; readonly roomId: RoomId };

/** Reads `#/r/<roomId>`, `#/r/<roomId>/f/<facToken>` or `#/r/<roomId>/console`; null when absent or malformed. */
export function parseRoomHash(hash: string): RoomLink | null {
  const m = /^#\/r\/([^/?#]+)(?:\/f\/([^/?#]+)|\/(console))?$/.exec(hash);
  const roomId = m?.[1];
  if (!roomId || !isRoomId(roomId)) return null;
  if (m[3] !== undefined) return { kind: 'console', roomId };
  const token = m[2];
  if (token === undefined) return { kind: 'island', roomId, facToken: null };
  return isFacToken(token) ? { kind: 'island', roomId, facToken: token } : null;
}

export const playerHash = (roomId: RoomId) => `#/r/${roomId}`;
export const facilitatorHash = (roomId: RoomId, facToken: FacToken) => `#/r/${roomId}/f/${facToken}`;
export const consoleHash = (roomId: RoomId) => `#/r/${roomId}/console`;
