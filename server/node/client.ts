// The embed build (`npm run build:embed`) served beside the rooms, so one image carries a client and
// the server it was built with. Read once at start: a request only ever looks up a name in a map.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Readonly<Record<string, string>> = { '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary' };
// The notices of the packages bundled in the script, which have to travel with it.
const LICENCES = 'THIRD-PARTY-LICENSES.txt';

interface ClientFile {
  readonly type: string;
  readonly etag: string;
  readonly body: Buffer;
  readonly gzip: Buffer;
}
/** By path below the folder, with forward slashes. */
export type Client = ReadonlyMap<string, ClientFile>;

export function loadClient(dir: string): Client {
  const files = new Map<string, ClientFile>();
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = join(dir, name);
    const type = name === LICENCES ? 'text/plain; charset=utf-8' : TYPES[extname(name)];
    if (!type || !statSync(path).isFile()) continue;
    const body = readFileSync(path);
    const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`;
    files.set(relative(dir, path).split(sep).join('/'), { type, etag, body, gzip: gzipSync(body) });
  }
  for (const name of ['retro-island.js', 'retro-island.css']) {
    if (!files.has(name)) throw new Error(`${dir} holds no ${name}. Build it with npm run build:embed.`);
  }
  return files;
}

/** Answers a GET or HEAD for one file and returns the status. The names carry no version, so a browser asks again each time. */
export function serveClient(client: Client, name: string, req: IncomingMessage, res: ServerResponse): number {
  const file = client.get(name);
  if (!file) return 404;
  res.setHeader('Content-Type', file.type);
  res.setHeader('Cache-Control', 'no-cache');
  // Weak, because the gzipped and plain answers share it.
  res.setHeader('ETag', `W/${file.etag}`);
  res.appendHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match']?.includes(file.etag)) return 304;
  const zipped = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  if (zipped) res.setHeader('Content-Encoding', 'gzip');
  const body = zipped ? file.gzip : file.body;
  res.setHeader('Content-Length', body.length);
  res.writeHead(200).end(req.method === 'HEAD' ? undefined : body);
  return 200;
}
