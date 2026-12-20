import { describe, expect, test } from 'vitest';
import { consoleHash, facilitatorHash, parseRoomHash, playerHash } from './links';
import { newFacToken, roomIdOf } from './protocol';

const ROOM = 'AAAAAAAAAAAAAAAAAAAAAg';
const TOKEN = 'Zm9vYmFyYmF6cXV4cXV1dw';

describe('parseRoomHash', () => {
  test('a player link carries no token', () => {
    expect(parseRoomHash(`#/r/${ROOM}`)).toEqual({ kind: 'island', roomId: ROOM, facToken: null });
  });

  test('a facilitator link carries the room and the token', () => {
    expect(parseRoomHash(`#/r/${ROOM}/f/${TOKEN}`)).toEqual({ kind: 'island', roomId: ROOM, facToken: TOKEN });
  });

  test('both builders round-trip', async () => {
    const facToken = newFacToken();
    const roomId = await roomIdOf(facToken);
    expect(parseRoomHash(playerHash(roomId))).toEqual({ kind: 'island', roomId, facToken: null });
    expect(parseRoomHash(facilitatorHash(roomId, facToken))).toEqual({ kind: 'island', roomId, facToken });
  });

  test('a console link names the room and nothing else', async () => {
    expect(parseRoomHash(`#/r/${ROOM}/console`)).toEqual({ kind: 'console', roomId: ROOM });
    const roomId = await roomIdOf(newFacToken());
    expect(parseRoomHash(consoleHash(roomId))).toEqual({ kind: 'console', roomId });
  });

  test.each([
    ['empty', ''],
    ['bare hash', '#'],
    ['no room', '#/r/'],
    ['bad room', '#/r/AAAAAAAAAAAAAAAAAAAAAB'],
    ['bad token', `#/r/${ROOM}/f/AAAAAAAAAAAAAAAAAAAAAB`],
    ['empty token', `#/r/${ROOM}/f/`],
    ['short token', `#/r/${ROOM}/f/abc`],
    ['trailing segment', `#/r/${ROOM}/f/${TOKEN}/x`],
    ['other segment', `#/r/${ROOM}/x/${TOKEN}`],
    ['query in hash', `#/r/${ROOM}?f=${TOKEN}`],
    ['console with a token', `#/r/${ROOM}/f/${TOKEN}/console`],
    ['console with a trailing segment', `#/r/${ROOM}/console/x`],
    ['console of a bad room', '#/r/AAAAAAAAAAAAAAAAAAAAAB/console'],
  ])('%s is rejected', (_label, hash) => {
    expect(parseRoomHash(hash)).toBeNull();
  });
});
