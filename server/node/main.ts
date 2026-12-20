import { roomTtl } from '../core';
import { loadClient } from './client';
import { startHost } from './host';
import { storeFrom } from './store';

async function main(): Promise<void> {
  const { PORT = '8787', HOST, ROOM_STORE, ROOM_TTL_MS, ALLOWED_ORIGINS, CLIENT_DIR } = process.env;
  const origins = (ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length === 0) throw new Error('Set ALLOWED_ORIGINS to the site that opens rooms here, for example https://retro.example.com (comma-separated, or * for any)');
  const port = Number(PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error(`PORT must be a port number, not "${PORT}"`);

  const client = CLIENT_DIR ? loadClient(CLIENT_DIR) : undefined;
  const host = await startHost({ store: storeFrom(ROOM_STORE), ttlMs: roomTtl(ROOM_TTL_MS), origins, port, hostname: HOST, client });
  console.log(`room server on port ${host.port}, rooms in ${ROOM_STORE ?? 'memory'}${client ? `, client from ${CLIENT_DIR}` : ''}`);

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      host.close().then(
        () => process.exit(0),
        (e: unknown) => {
          console.error('shutdown failed', e);
          process.exit(1);
        },
      );
    });
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
