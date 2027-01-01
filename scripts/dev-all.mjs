#!/usr/bin/env node
// Starts Vite and `wrangler dev` together on ports derived from the working
// directory, so parallel worktrees never collide. VITE_PORT and ROOM_PORT
// override the derived ports (the verify harness picks free ones), and
// ROOM_TTL_MS overrides how long a room lives. ROOM_HOST_KIND=node runs the
// Node room server in place of wrangler, with its rooms in .wrangler/node-rooms
// so they survive a restart as wrangler's do.
// Wrangler's inspector gets port 0, so the kernel picks one: left to itself, wrangler looks for a
// free port from 9229 up before binding it, and two stacks starting at once pick the same one.
import { spawn } from 'node:child_process';
import { devPorts, HOST } from './ports.mjs';

const { vite: vitePort, room: roomPort } = devPorts();

const children = [];

function start(label, [command, ...args], env) {
  const child = spawn(command, args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (d) => {
      for (const line of String(d).split('\n')) if (line.trim()) process.stdout.write(`[${label}] ${line}\n`);
    });
  }
  child.on('exit', (code) => {
    console.log(`[${label}] exited with ${code}`);
    shutdown(code ?? 1);
  });
  children.push(child);
}

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {}
  }
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => shutdown(0));

async function waitFor(url) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      await fetch(url);
      return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`dev:all: ${url} did not answer within 60s`);
  shutdown(1);
}

const kind = process.env.ROOM_HOST_KIND ?? 'worker';
if (kind === 'node') {
  start('room', ['npm', 'run', '--silent', 'room:node'], {
    HOST,
    PORT: String(roomPort),
    ROOM_STORE: process.env.ROOM_STORE ?? 'file:.wrangler/node-rooms',
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS ?? `http://${HOST}:${vitePort}`,
  });
} else if (kind === 'worker') {
  const ttl = process.env.ROOM_TTL_MS ? ['--var', `ROOM_TTL_MS:${process.env.ROOM_TTL_MS}`] : [];
  start('room', ['npx', 'wrangler', 'dev', '--ip', HOST, '--port', String(roomPort), '--inspector-port', '0', '--persist-to', '.wrangler/state', ...ttl], {
    WRANGLER_SEND_METRICS: 'false',
  });
} else throw new Error(`ROOM_HOST_KIND must be "worker" or "node", not "${kind}"`);
start('vite', ['npx', 'vite', '--host', HOST, '--port', String(vitePort), '--strictPort'], {
  VITE_ROOM_HOST: `${HOST}:${roomPort}`,
});

const appUrl = `http://${HOST}:${vitePort}/`;
const roomUrl = `http://${HOST}:${roomPort}/`;
await Promise.all([waitFor(appUrl), waitFor(roomUrl)]);
console.log(`dev:all ready app ${appUrl} room ${roomUrl}`);
