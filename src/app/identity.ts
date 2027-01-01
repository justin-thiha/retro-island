// What this browser remembers per room. The player identity is in localStorage,
// so a refresh or a second tab comes back as the same character; the
// facilitator token is in sessionStorage, so it never outlives the tab that
// opened the link. Every read is validated: storage is user-editable.

import { cleanName, isFacToken, isPlayerToken, PALETTE, type Colour, type FacToken, type RoomId } from '../net/protocol';
import type { Identity } from '../net/room';
import { initialsFromName, parseInitials } from '../retro/rules';

const identityKey = (roomId: RoomId) => `retro-island:player:${roomId}`;
const facKey = (roomId: RoomId) => `retro-island:fac:${roomId}`;
const createdKey = (roomId: RoomId) => `retro-island:created:${roomId}`;

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // Storage blocked: this load still holds the value, a refresh will not.
  }
}

const local = () => localStorage;
const session = () => sessionStorage;

export function loadIdentity(roomId: RoomId): Identity | null {
  try {
    const v: unknown = JSON.parse(read(local, identityKey(roomId)) ?? 'null');
    if (typeof v !== 'object' || v === null) return null;
    const { token, name, initials, colour } = v as Record<string, unknown>;
    const cleaned = cleanName(name);
    if (typeof token !== 'string' || !isPlayerToken(token) || cleaned === null) return null;
    if (!(PALETTE as readonly unknown[]).includes(colour)) return null;
    // An identity stored before initials existed still rejoins; the room keeps what it first admitted anyway.
    const parsed = typeof initials === 'string' ? parseInitials(initials) : null;
    return { token, name: cleaned, initials: parsed ?? initialsFromName(cleaned), colour: colour as Colour };
  } catch {
    return null;
  }
}

export const saveIdentity = (roomId: RoomId, identity: Identity) => write(local, identityKey(roomId), JSON.stringify(identity));
export const forgetIdentity = (roomId: RoomId) => write(local, identityKey(roomId), null);

export function loadFacToken(roomId: RoomId): FacToken | null {
  const token = read(session, facKey(roomId));
  return token !== null && isFacToken(token) ? token : null;
}

/** This tab created the room, so its holder is not someone coming back through the link. */
export const markCreated = (roomId: RoomId) => write(session, createdKey(roomId), '1');
export const isCreator = (roomId: RoomId) => read(session, createdKey(roomId)) !== null;

export const saveFacToken = (roomId: RoomId, token: FacToken) => write(session, facKey(roomId), token);
export const forgetFacToken = (roomId: RoomId) => {
  write(session, facKey(roomId), null);
  write(session, createdKey(roomId), null);
};
