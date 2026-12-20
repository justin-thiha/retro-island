import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isRoomId, type RoomId } from '../../src/net/protocol';

export interface Store {
  load(id: RoomId): Promise<string | null>;
  /** Resolves only once the record is durable: the host sends nothing before that. */
  save(id: RoomId, record: string): Promise<void>;
  wipe(id: RoomId): Promise<void>;
  /** Every stored room, so a restarted host can re-arm the alarms it lost. Called once, before anything is saved. */
  list(): Promise<readonly RoomId[]>;
}

export function memoryStore(): Store {
  const records = new Map<RoomId, string>();
  return {
    load: async (id) => records.get(id) ?? null,
    save: async (id, record) => void records.set(id, record),
    wipe: async (id) => void records.delete(id),
    list: async () => [...records.keys()],
  };
}

const SUFFIX = '.json';

/** One file per room. */
export function fileStore(dir: string): Store {
  const fileOf = (id: RoomId) => {
    if (!isRoomId(id)) throw new Error('not a room id');
    return join(dir, id + SUFFIX);
  };
  return {
    async load(id) {
      try {
        return await readFile(fileOf(id), 'utf8');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    async save(id, record) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      // Written aside and renamed, so a crash leaves the old record or the new one, never half of one.
      const temp = `${fileOf(id)}.tmp`;
      const file = await open(temp, 'w', 0o600);
      try {
        await file.writeFile(record);
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temp, fileOf(id));
      // The rename itself lives in the folder, which a power cut can lose until it is synced too.
      const folder = await open(dir, 'r');
      await folder.sync().finally(() => folder.close());
    },
    async wipe(id) {
      await Promise.all([rm(fileOf(id), { force: true }), rm(`${fileOf(id)}.tmp`, { force: true })]);
    },
    async list() {
      const names = await readdir(dir).catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return [];
        throw e;
      });
      // A crash mid-write leaves one, and it may hold cards. Nothing is being written when a host lists.
      await Promise.all(names.filter((n) => n.endsWith(`${SUFFIX}.tmp`)).map((n) => rm(join(dir, n), { force: true })));
      return names.filter((n) => n.endsWith(SUFFIX)).map((n) => n.slice(0, -SUFFIX.length)).filter(isRoomId);
    },
  };
}

/** ROOM_STORE: unset or `memory`, or `file:<dir>`. A typo stops the process rather than losing rooms quietly. */
export function storeFrom(raw: string | undefined): Store {
  if (!raw || raw === 'memory') return memoryStore();
  if (raw.startsWith('file:') && raw.length > 'file:'.length) return fileStore(raw.slice('file:'.length));
  throw new Error(`ROOM_STORE must be "memory" or "file:<dir>", not "${raw}"`);
}
