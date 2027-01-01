// The two room hosts, started the way each really runs, behind one shape the contract suite drives.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHost } from './node/host';
import { fileStore } from './node/store';

export interface RunningHost {
  readonly base: string;
  stop(): Promise<void>;
}
export type StartHost = (options: { readonly ttlMs: number }) => Promise<RunningHost>;

export const nodeHost: StartHost = async ({ ttlMs }) => {
  const state = mkdtempSync(join(tmpdir(), 'room-contract-'));
  const host = await startHost({ store: fileStore(state), ttlMs, origins: ['*'], port: 0, hostname: '127.0.0.1' });
  const stop = async () => {
    await host.close();
    rmSync(state, { recursive: true, force: true });
  };
  return { base: `127.0.0.1:${host.port}`, stop };
};

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

export const workerHost: StartHost = async ({ ttlMs }) => {
  const port = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'room-contract-'));
  const args = ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--var', `ROOM_TTL_MS:${ttlMs}`];
  const child = spawn('npx', args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (log += String(d)));
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const stop = async () => {
    if (child.pid !== undefined && child.exitCode === null) process.kill(-child.pid, 'SIGTERM');
    await exited;
    rmSync(state, { recursive: true, force: true });
  };
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline && child.exitCode === null) {
    const up = await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);
    if (up) return { base: `127.0.0.1:${port}`, stop };
    await new Promise((r) => setTimeout(r, 200));
  }
  await stop();
  throw new Error(`wrangler dev did not start:\n${log}`);
};
