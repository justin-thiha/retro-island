// What a first visit downloads and when it first paints, for one or more built folders, interleaved (T59).
//   npx vite build --outDir <dir>, for each build to compare, then
//   node scripts/perf/load.mjs [--runs 5] <label>=<dir> ...
// Serves each folder gzipped, as the host does, and opens the join screen with a cold cache: on the bare
// loopback, and at 1.6 Mbit/s with 150 ms latency and a 4x slower CPU, where the size of the script shows.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { createGzip } from 'node:zlib';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const at = args.indexOf('--runs');
const runs = at < 0 ? 5 : Number(args.splice(at, 2)[1]);
const builds = args.map((a) => a.split('='));
if (!builds.length || builds.some(([, dir]) => !dir || !existsSync(join(dir, 'index.html')))) throw new Error('usage: load.mjs [--runs 5] <label>=<built folder> ...');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const serve = (dir) =>
  new Promise((ready) => {
    const server = createServer((req, res) => {
      const path = normalize(new URL(req.url, 'http://x').pathname);
      const file = join(dir, path === '/' ? 'index.html' : path);
      if (!existsSync(file)) return res.writeHead(404).end();
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      const zip = /text|svg/.test(type);
      res.writeHead(200, { 'content-type': type, ...(zip && { 'content-encoding': 'gzip' }) });
      const body = createReadStream(file);
      (zip ? body.pipe(createGzip({ level: 9 })) : body).pipe(res);
    }).listen(0, '127.0.0.1', () => ready(server));
  });

const LINES = {
  loopback: null,
  slow: { cpu: 4, network: { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 } },
};

const browser = await chromium.launch({ channel: 'chromium' });
const servers = await Promise.all(builds.map(([, dir]) => serve(dir)));
const seen = {};
try {
  for (let run = 0; run < runs; run++) {
    const order = builds.map((b, i) => [b[0], servers[i].address().port]);
    for (const [label, port] of run % 2 ? order.reverse() : order) {
      for (const [line, limits] of Object.entries(LINES)) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        if (limits) {
          await cdp.send('Network.emulateNetworkConditions', limits.network);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: limits.cpu });
        }
        let bytes = 0;
        cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
        await page.goto(`http://127.0.0.1:${port}/?quality=board`, { waitUntil: 'networkidle' });
        const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null);
        if (paint === null) throw new Error(`${label} painted nothing`);
        ((seen[label] ??= {})[line] ??= []).push({ paint, kb: bytes / 1000 });
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
  for (const s of servers) s.close();
}
const spread = (list) => {
  const v = [...list].sort((a, b) => a - b);
  return `${v[v.length >> 1].toFixed(0)} [${v[0].toFixed(0)}-${v.at(-1).toFixed(0)}]`;
};
for (const [label, lines] of Object.entries(seen)) {
  for (const [line, list] of Object.entries(lines)) console.log(`${label} ${line}: first paint ${spread(list.map((r) => r.paint))} ms, downloaded ${spread(list.map((r) => r.kb))} KB, n ${list.length}`);
}
