import { createHash } from 'node:crypto';
import { encode, encodeCreateRequest, PALETTE, PROTOCOL, roomIdFromDigest, type Colour, type FacToken, type PlayerToken } from '../src/net/protocol';
import { initialsFromName } from '../src/retro/rules';
import type { Initials, PlayerId } from '../src/retro/types';
import { playerIdOf, roomIdOfSync, RoomCore, type RoomCoreOptions } from './core';

export const FAC = 'Zm9vYmFyYmF6cXV4cXV1dw' as FacToken;
export const ROOM = roomIdOfSync(FAC);
export const DAY = 86_400_000;

const base64url128 = (seed: string): string => roomIdFromDigest(createHash('sha256').update(seed).digest());

export const tokenOf = (who: string) => base64url128(`player:${who}`) as PlayerToken;
export const idOf = (who: string): PlayerId => playerIdOf(ROOM, tokenOf(who));
export const otherFac = (seed: string) => base64url128(`fac:${seed}`) as FacToken;

export const joinFrame = (who: string, name: string, colour: Colour | number = 0, initials: Initials = initialsFromName(name)) =>
  encode({ type: 'join', protocol: PROTOCOL, token: tokenOf(who), name, initials, colour: typeof colour === 'number' ? PALETTE[colour]! : colour });

/** A join at any protocol number. Undefined leaves the field out, as every page before T112 did. */
export const joinFrameAt = (protocol: number | undefined, who: string, name: string, colour = 0) =>
  JSON.stringify({ ...(JSON.parse(joinFrame(who, name, colour)) as object), protocol });

/** The join a browser holding a facilitator link sends. */
export const linkJoinFrame = (who: string, name: string, colour: number, facToken: FacToken = FAC) =>
  encode({ type: 'join', protocol: PROTOCOL, token: tokenOf(who), name, initials: initialsFromName(name), colour: PALETTE[colour]!, facToken });

export function openRoom(options: Partial<RoomCoreOptions> & { readonly createdAt?: number } = {}): RoomCore {
  const { createdAt = 0, ...rest } = options;
  const core = new RoomCore({ roomId: ROOM, ttlMs: DAY, ...rest });
  const { status } = core.create(encodeCreateRequest(FAC), createdAt);
  if (status !== 201) throw new Error(`create answered ${status}`);
  return core;
}
