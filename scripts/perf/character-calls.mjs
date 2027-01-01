// Draw calls per pass against the number of house-heads, in view and out of view (issue 33).
// One page renders on Metal; every other player is a WebSocket bot circling on the spot.
// Run against the dev stack, whose read hooks this needs:
//   npm run dev:all
//   node scripts/perf/character-calls.mjs [bots,bots,...] [--at summit] [--shots <dir>]
// Prints one JSON line per row: the room size, where the bots stand (ahead, behind, or in a
// row that runs off both edges of the view), and the lowest, median
// and highest count over the sampled frames (smoke puffs and blinks come and go).
// With `--at summit` (issue 133) the room first plays a whole retro up to Agree actions (retro.mjs),
// and each row is a view of the summit with one frame's calls broken down by object:
// [shadow, scene, ink].
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { PALETTE, PALETTE_NAMES } from './env.mjs';
import { bot, FLAGS, openRoom, playToSummit } from './retro.mjs';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shots = shotsAt < 0 ? null : args[shotsAt + 1];
const summit = args.includes('--at') && args[args.indexOf('--at') + 1] === 'summit';
if (args.includes('--at') && !summit) throw new Error('--at takes only summit; without it the spawn view is measured');
const counts = (args[0] && !args[0].startsWith('--') ? args[0] : summit ? '11' : '0,2,11,15').split(',').map(Number);
if (summit && counts.length > 1) throw new Error('--at summit measures one room size a run');
const FRAMES = 240;
if (shots) mkdirSync(shots, { recursive: true });

// Runs in the page: samples the render info of FRAMES distinct frames.
function sample(frames) {
  return new Promise((res) => {
    const rows = [];
    const tick = () => {
      const r = window.__renderInfo();
      rows.push([r.calls, r.passes.scene, r.passes.ink, r.meshes, r.casters, r.triangles, r.mixed]);
      if (rows.length < frames) return requestAnimationFrame(tick);
      const col = (k) => rows.map((x) => x[k]).sort((a, b) => a - b);
      const stat = (k) => {
        const s = col(k);
        return [s[0], s[s.length >> 1], s.at(-1)];
      };
      res({ calls: stat(0), scenePass: stat(1), inkPass: stat(2), meshes: stat(3), casters: stat(4), triangles: stat(5), mixed: stat(6)[2] });
    };
    requestAnimationFrame(tick);
  });
}

// Runs in the page: one frame's calls by object, checked against the renderer's own total.
async function breakdown() {
  const { draws, total } = await window.__draws();
  const objects = {};
  for (const { pass, names, what, calls } of draws) {
    const row = (objects[names[0] ? `${names[0]}` : what] ??= [0, 0, 0]);
    row[['shadow', 'scene', 'ink'].indexOf(pass)] += calls;
  }
  const sum = draws.reduce((n, d) => n + d.calls, 0);
  if (sum !== total) throw new Error(`the breakdown holds ${sum} calls of ${total}`);
  return { total, objects: Object.fromEntries(Object.entries(objects).sort(([, a], [, b]) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]))) };
}

const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const bots = [];
let timer = null;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const roomId = await openRoom(page);
  await page.waitForFunction(() => (window.__renderInfo?.().calls ?? 0) > 0, null, { timeout: 180_000 });
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  await page.locator('canvas').click({ position: { x: 640, y: 200 } });
  await page.waitForTimeout(1000);

  // Ahead of the first-person camera or behind it: rows of four, the nearest five metres off.
  // Edge: one row across the view and past both sides of it, so the end bodies circle in and out of the frame.
  const spots = (n, where) =>
    page.evaluate(
      ([n, where]) => {
        const p = window.__player.position();
        const yaw = window.__camera.look().yaw;
        const side = where === 'behind' ? -1 : 1;
        const dx = -Math.sin(yaw) * side;
        const dz = -Math.cos(yaw) * side;
        return Array.from({ length: n }, (_, i) => {
          const ahead = where === 'edge' ? 6 : 5 + Math.floor(i / 4) * 2;
          const across = where === 'edge' ? (i - (n - 1) / 2) * 1.2 : ((i % 4) - 1.5) * 1.6;
          const x = p[0] + dx * ahead - dz * across;
          const z = p[2] + dz * ahead + dx * across;
          return { x, z, y: window.__ground.heightAt(x, z) };
        });
      },
      [n, where],
    );
  let at = [];
  const t0 = Date.now();
  timer = setInterval(() => {
    const t = (Date.now() - t0) / 1000;
    bots.forEach((b, i) => {
      const a = t * 1.2 + i;
      const s = at[i];
      if (s) b.send({ type: 'pos', x: s.x + Math.cos(a) * 0.6, y: s.y, z: s.z + Math.sin(a) * 0.6, ry: -a, moving: true });
    });
  }, 100);

  const colours = PALETTE.filter((c) => PALETTE_NAMES[c] !== 'coral');
  const drawn = (page) => page.waitForFunction(() => (window.__renderInfo?.().calls ?? 0) > 0 && window.__world && window.__retro?.view(), null, { timeout: 60_000 });
  const report = async (row, shot) => {
    const stats = await page.evaluate(sample, FRAMES);
    const parts = summit ? await page.evaluate(breakdown) : {};
    if (shots) await page.screenshot({ path: join(shots, `${shot}.png`) });
    console.log(JSON.stringify({ ...row, ...stats, frames: FRAMES, load1: Math.round(loadavg()[0] * 10) / 10, ...parts }));
  };
  if (!summit) {
    for (const n of counts) {
      while (bots.length < n) bots.push(await bot(roomId, bots.length, colours[bots.length % colours.length]));
      for (const where of n === 0 ? ['alone'] : ['ahead', 'behind', 'edge']) {
        at = await spots(n, where);
        await page.waitForFunction((n) => window.__room.remotes().length === n, n, { timeout: 20_000 });
        // Long enough for the interpolated bodies to arrive and every chimney's smoke to reach its steady count.
        await page.waitForTimeout(4000);
        await report({ players: n + 1, bots: where }, `${n + 1}-players-${where}`);
      }
    }
  } else {
    const n = counts[0];
    while (bots.length < n) bots.push(await bot(roomId, bots.length, colours[bots.length % colours.length]));
    await playToSummit(page, bots);
    // The page comes back as the same player: `?study=summit` holds the look-dev framing, `?at=summit` stands at the middle.
    const open = async (search) => {
      const url = new URL(page.url());
      url.search = `${search}&quality=high`;
      await page.goto(url.toString(), { timeout: 120_000 });
      await drawn(page);
      await page.waitForFunction(([n, flags]) => window.__room.remotes().length === n && window.__world().flags.length === flags, [n, FLAGS], { timeout: 10_000 }).catch(async () => {
        throw new Error(`the summit never filled: ${JSON.stringify(await page.evaluate(() => ({ players: window.__room.remotes().length, flags: window.__world().flags.length })))}`);
      });
    };
    // Turns the first-person view back down the trail, over the whole island.
    const faceDownTrail = async () => {
      await page.locator('canvas').click({ position: { x: 640, y: 200 } });
      // Polled, since the page takes mouse movement only once it has noticed the pointer lock.
      await page.waitForFunction(() => {
        const want = (3 * Math.PI) / 4;
        const off = () => Math.atan2(Math.sin(want - window.__camera.look().yaw), Math.cos(want - window.__camera.look().yaw));
        const turn = (movementX) => document.dispatchEvent(new MouseEvent('mousemove', { movementX }));
        const before = window.__camera.look().yaw;
        turn(10);
        const perPixel = (window.__camera.look().yaw - before) / 10;
        if (perPixel !== 0) turn(off() / perPixel);
        return Math.abs(off()) < 0.01;
      }, null, { timeout: 10_000 });
    };
    const measure = async (state) => {
      // Round the middle, each at a flag, which puts one in every hand.
      at = await page.evaluate((n) => Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        const [x, z] = [46 + Math.cos(a) * 4, -46 + Math.sin(a) * 4];
        return { x, z, y: window.__ground.heightAt(x, z) };
      }), n);
      await open('?study=summit');
      await page.waitForTimeout(4000);
      await report({ players: n + 1, state, view: 'study' }, `summit-${state}-study`);
      await open('?at=summit');
      await faceDownTrail();
      at = await spots(n, 'ahead');
      await page.waitForTimeout(4000);
      await report({ players: n + 1, state, view: 'first' }, `summit-${state}-first`);
      await page.keyboard.press('KeyV');
      await page.waitForTimeout(1500);
      await report({ players: n + 1, state, view: 'orbit' }, `summit-${state}-orbit`);
    };
    await measure('full');
    await page.evaluate(() => window.__retro.dispatch({ type: 'authors/reveal' }));
    await measure('authors');
  }
  console.log(JSON.stringify({ renderer, errors }));
  if (errors.length) process.exitCode = 1;
} finally {
  clearInterval(timer);
  for (const b of bots) b.close();
  await browser.close();
}
// The bots' sockets would otherwise hold the process open.
process.exit();
