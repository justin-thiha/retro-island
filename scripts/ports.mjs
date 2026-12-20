// The ports dev-all.mjs serves a working directory on: derived from its path, so parallel
// worktrees never collide. VITE_PORT and ROOM_PORT override them.
import { createHash } from 'node:crypto';

export const HOST = '127.0.0.1';

export function devPorts(dir = process.cwd(), env = process.env) {
  const base = 20_000 + (createHash('sha256').update(dir).digest().readUInt32BE(0) % 20_000) * 2;
  const vite = Number(env.VITE_PORT ?? base);
  const room = Number(env.ROOM_PORT ?? base + 1);
  if (vite === room) throw new Error(`VITE_PORT and ROOM_PORT are both ${vite}`);
  return { vite, room };
}
