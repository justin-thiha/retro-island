#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { loadavg } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { splitRestartErrors } from './restart-errors.mjs';
import { histogramLateness, walkSends, walkShortfall } from './verdicts.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const EVIDENCE_ROOT = join(ROOT, 'verify-evidence');
const VIEWPORT = { width: 1280, height: 720 };
// Headless Chromium on this machine has no GPU; without SwiftShader, WebGL context creation fails.
// SwiftShader (the default) renders on the CPU, so frame rate and walk timing track machine load.
// `--gpu` renders through ANGLE on Metal, the backend the Release 2 performance audit used.
const BACKENDS = {
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  gpu: ['--use-angle=metal', '--ignore-gpu-blocklist'],
};
let backend = 'swiftshader';
const launchBrowser = () => chromium.launch({ channel: CHANNEL, args: BACKENDS[backend] });
// The old headless shell rejects requestPointerLock ("root document is not valid");
// the full Chromium build in new headless mode grants it from a click.
const CHANNEL = 'chromium';

// The sky is a gradient from horizon to zenith whose colours move through the hour
// (art/island/look.json `sky`). A pixel is sky when it lies near the gradient of some minute.
const LOOK_SKY = JSON.parse(readFileSync(join(ROOT, 'art/island/look.json'), 'utf8')).sky;
const SKY = 'the look.json sky gradient';
const SKY_GRADIENTS = skyGradients(LOOK_SKY);
const HORIZON_ISLANDS = JSON.parse(readFileSync(join(ROOT, 'art/island/look.json'), 'utf8')).horizonIslands.islands;
// Mirrors src/world/player/controller.ts.
const SWIM_FLOOR = -1.2;
// Mirrors src/world/camera/rig.ts and src/world/player/controller.ts.
const TERRAIN_MARGIN = 0.6;
const ORBIT = { min: 3, max: 22, start: 7 };
const WALK_SPEED = 11;
// SwiftShader renders in the GPU process, so throttling the page's CPU barely changes
// the frame rate in the full Chromium build. Four times the pixels per frame does.
const HEAVY_VIEWPORT = { width: 2560, height: 1440 };
// Mirrors src/world/aim.ts, src/world/camera/firstPerson.ts and src/world/probeFixture.ts.
const REACH = 4;
const LOOK_RATE = 0.0025;
const PROBE_HALF_DEPTH = 0.3;

function fail(message) {
  throw new Error(message);
}

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

/**
 * `ports` reuses an earlier stack's ports, so open pages reconnect to the restarted one; the
 * persist directory is always under the repo's `.wrangler/`. `ttlMs` sets ROOM_TTL_MS.
 */
async function launchStack({ ports, ttlMs } = {}) {
  const [vitePort, roomPort] = ports ?? [await freePort(), await freePort()];
  const url = `http://127.0.0.1:${vitePort}/`;
  // `embed` opens rooms from a page the stack does not serve. Only the Node room server reads this.
  const env = { ALLOWED_ORIGINS: '*', ...process.env, VITE_PORT: String(vitePort), ROOM_PORT: String(roomPort) };
  if (ttlMs) env.ROOM_TTL_MS = String(ttlMs);
  else delete env.ROOM_TTL_MS;
  const child = spawn('node', ['scripts/dev-all.mjs'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {}
  };
  const stopped = async () => {
    stop();
    await waitFor('the stack to exit', 20_000, () => child.exitCode !== null || child.signalCode !== null);
    for (const port of [vitePort, roomPort]) await waitFor(`port ${port} free`, 20_000, () => portFree(port));
  };
  // Vite's first dependency scan in a fresh worktree can take a minute on a loaded machine.
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) fail(`dev:all exited early:\n${log}`);
    if (log.includes('dev:all ready')) return { url, roomPort, ports: [vitePort, roomPort], pid: child.pid, stop, stopped, log: () => log };
    await new Promise((r) => setTimeout(r, 250));
  }
  stop();
  fail(`dev:all not ready within 180s:\n${log}`);
}

function portFree(port) {
  return new Promise((res) => {
    const srv = createServer();
    srv.once('error', () => res(false));
    srv.listen(port, '127.0.0.1', () => srv.close(() => res(true)));
  });
}

function watchErrors(page, errors) {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url ?? ''}`.trim()));
}

/** The real join screen: type a name, optionally overwrite the prefilled initials, pick a swatch by its accessible name, press Join. */
async function joinIsland(page, name, colour, { timeout = 15_000, initials = null, keepSetup = false } = {}) {
  // Only the load that created the room shows the facilitator link, and only that load opens setup (T63).
  // Read it once the join screen is up: the link renders after the room is created.
  await joinScreen(page);
  const creating = (await page.locator('[data-facilitator-link]').count()) > 0;
  await submitJoin(page, name, colour, initials);
  await page.waitForSelector('canvas', { timeout });
  if (creating && !keepSetup) await skipSetup(page);
}

/** Every setup step is optional: jump to the last and open the island, changing nothing. */
async function skipSetup(page) {
  const steps = page.locator('[data-setup] [data-setup-nav]');
  await steps.first().waitFor({ timeout: 15_000 });
  await steps.last().click();
  await page.locator('[data-setup] [data-setup-action="open"]').click();
  await page.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
}

const joinScreen = (page) => page.getByText('Share this link with your team').waitFor({ timeout: 15_000 });

async function submitJoin(page, name, colour, initials = null) {
  await joinScreen(page);
  await page.getByLabel('Your name').fill(name);
  if (initials !== null) await page.getByLabel('Your initials').fill(initials);
  await page.getByRole('radio', { name: colour, exact: true }).check();
  await page.getByRole('button', { name: 'Join' }).click();
}

// Single-player features join as Walker in coral, the colour the pixel checks count.
async function openPage(url) {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: VIEWPORT });
  const errors = [];
  watchErrors(page, errors);
  await page.goto(url, { timeout: 120_000 });
  await joinIsland(page, 'Walker', 'coral', { timeout: 120_000 });
  return { browser, page, errors };
}

async function reloadAndJoin(page) {
  await page.reload();
  await page.waitForSelector('canvas', { timeout: 15_000 });
}

function pixelStats(buffer) {
  const png = PNG.sync.read(buffer);
  const at = (x, y) => {
    const i = (png.width * y + x) * 4;
    return [png.data[i], png.data[i + 1], png.data[i + 2]];
  };
  let warm = 0;
  let coral = 0;
  let bottomWarm = 0;
  let bottomSides = 0;
  let dark = 0;
  let samples = 0;
  let topSky = 0;
  let topSamples = 0;
  for (let y = 0; y < png.height; y += 2) {
    for (let x = 0; x < png.width; x += 2) {
      const [r, g, b] = at(x, y);
      samples++;
      // The verify players join as coral, a muted pink when lit; its equal green and blue set it apart from the orange hands.
      const isCoral = r > 140 && r - g > 30 && r - b > 30 && Math.abs(g - b) < 25;
      if (isCoral) coral++;
      if (isCoral || (r > 150 && r - g > 40 && r - b > 60)) {
        warm++;
        if (y >= (png.height * 3) / 4) bottomWarm++;
      }
      // The orange forearms (about 175, 75, 48 lit): far redder than sand, whose green sits near 150.
      const isHand = r > 120 && r - g > 70 && g - b > 10 && g < 110;
      if (isHand && y >= (png.height * 3) / 4 && Math.abs(x - png.width / 2) > png.width * 0.08) bottomSides++;
      if (r + g + b < 60) dark++;
      if (y < png.height / 10) {
        topSamples++;
        if (isSky([r, g, b])) topSky++;
      }
    }
  }
  return {
    topSkyShare: topSky / topSamples,
    bottom: at(png.width >> 1, png.height - 3),
    playerSamples: warm,
    coralSamples: coral,
    bottomQuarterPlayerSamples: bottomWarm,
    // Hand-orange samples either side of the middle; the orbit view's own house-head stands in it
    // and the closer orbit shows sand down there, which the warm test above also counts.
    bottomSidesPlayerSamples: bottomSides,
    darkShare: dark / samples,
  };
}

// Player-coloured (coral) samples by screen region, for the first-person arms: each lower
// corner, and a box around the crosshair the arms must stay out of.
function cornerStats(buffer) {
  const png = PNG.sync.read(buffer);
  const out = { lowerLeft: 0, lowerRight: 0, centre: 0, mean: { lowerLeft: [0, 0, 0], lowerRight: [0, 0, 0] } };
  for (let y = 0; y < png.height; y += 2) {
    for (let x = 0; x < png.width; x += 2) {
      const i = (png.width * y + x) * 4;
      const [r, g, b] = [png.data[i], png.data[i + 1], png.data[i + 2]];
      if (!(r > 140 && r - g > 30 && r - b > 30 && Math.abs(g - b) < 25)) continue;
      const fx = x / png.width;
      const fy = y / png.height;
      if (Math.abs(fx - 0.5) < 0.08 && Math.abs(fy - 0.5) < 0.1) out.centre++;
      const side = fy > 0.55 ? (fx < 0.45 ? 'lowerLeft' : fx > 0.55 ? 'lowerRight' : null) : null;
      if (!side) continue;
      out[side]++;
      out.mean[side] = out.mean[side].map((v, k) => v + [r, g, b][k]);
    }
  }
  for (const side of ['lowerLeft', 'lowerRight']) out.mean[side] = out.mean[side].map((v) => Math.round(v / Math.max(1, out[side])));
  return out;
}

async function handsNow(page) {
  return page.evaluate(() => window.__hands?.() ?? null);
}

// The largest distance either mitten moves from its first sample over `ms`.
async function handTravel(page, ms) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const start = window.__hands().hands;
        const t0 = performance.now();
        let far = 0;
        const tick = () => {
          const now = window.__hands().hands;
          for (let k = 0; k < 2; k++) far = Math.max(far, Math.hypot(now[k].x - start[k].x, now[k].y - start[k].y, now[k].z - start[k].z));
          if (performance.now() - t0 < ms) requestAnimationFrame(tick);
          else resolve(far);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

function near(a, b, tol) {
  return a.every((v, i) => Math.abs(v - b[i]) <= tol);
}

function hexLinear(hex) {
  return [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

function mixLinear(a, b, k) {
  return a.map((v, i) => v + (b[i] - v) * k);
}

function srgb8(linear) {
  return linear.map((c) => Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255));
}

/** Top and horizon colours, 8-bit sRGB, every 2.5 minutes, mixed in linear space as the game does. */
function skyGradients(sky) {
  const out = [];
  for (let m = 0; m <= 60; m += 2.5) {
    const t = m / 60;
    const [a, b, k] = t < 0.5 ? [sky.dawn, sky.day, t * 2] : [sky.day, sky.golden, (t - 0.5) * 2];
    out.push([srgb8(mixLinear(hexLinear(a.top), hexLinear(b.top), k)), srgb8(mixLinear(hexLinear(a.horizon), hexLinear(b.horizon), k))]);
  }
  return out;
}

function isSky(px, tol = 14) {
  return SKY_GRADIENTS.some(([top, horizon]) => {
    const d = top.map((v, i) => horizon[i] - v);
    const len = d.reduce((s, v) => s + v * v, 0);
    const t = len ? Math.min(1, Math.max(0, d.reduce((s, v, i) => s + v * (px[i] - top[i]), 0) / len)) : 0;
    return near(px, top.map((v, i) => v + d[i] * t), tol);
  });
}

// The player's colour is on screen as the capsule in orbit and as the hands in first person.
function assertRendered(label, stats, { player = true } = {}) {
  if (stats.topSkyShare < 0.2) fail(`${label}: only ${(stats.topSkyShare * 100).toFixed(0)}% of the top band is sky ${SKY}`);
  if (isSky(stats.bottom)) fail(`${label}: bottom of canvas is sky ${stats.bottom}, expected ground`);
  if (stats.darkShare > 0.2) fail(`${label}: ${(stats.darkShare * 100).toFixed(0)}% of the frame is near black`);
  if (player && stats.playerSamples < 100) fail(`${label}: only ${stats.playerSamples} player-coloured samples`);
}

async function doctor(page) {
  await page.waitForSelector('canvas', { timeout: 15_000 });
  await page.waitForFunction(
    () =>
      typeof window.__player?.position === 'function' &&
      typeof window.__camera?.position === 'function' &&
      typeof window.__ground?.heightAt === 'function' &&
      typeof window.__input === 'function' &&
      typeof window.__aim === 'function',
    null,
    { timeout: 15_000 },
  );
  const title = await page.title();
  if (title !== 'Retro Island') fail(`page title is "${title}", not this app`);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  if (!renderer) fail('WebGL2 unavailable in this browser');
  const position = await page.evaluate(() => window.__player.position());
  if (!position.every(Number.isFinite)) fail(`player position not finite: ${position}`);
  const mode = await page.evaluate(() => window.__player.mode());
  const camera = await page.evaluate(() => window.__camera.mode());
  return { title, renderer, position, mode, camera };
}

async function settle(page, ms = 400) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(ms);
}

/**
 * Waits until the page stops stalling: four seconds with no gap over 1.5 s between frames.
 * After a reload, software GL compiles the island's shaders in stalls of up to 20 s, and a click
 * sent into one can outlast Playwright's 30 s click timeout. Slow but steady frames are fine.
 */
async function framesSteady(page, label, timeout = 90_000) {
  const ok = await page.evaluate(
    (limit) =>
      new Promise((resolve) => {
        const end = performance.now() + limit;
        let last = performance.now();
        let calmSince = last;
        const step = (t) => {
          if (t - last > 1_500) calmSince = t;
          last = t;
          if (t - calmSince >= 4_000) resolve(true);
          else if (t > end) resolve(false);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    timeout,
  );
  if (!ok) fail(`${label}: frames still stalling over 1.5 s after ${timeout / 1000} s`);
}

async function locked(page) {
  return page.evaluate(() => document.pointerLockElement?.tagName === 'CANVAS');
}

async function input(page) {
  return page.evaluate(() => window.__input());
}

// The click is the user gesture that grants pointer lock, which turns movement on.
async function focus(page, at) {
  if (at) await page.mouse.click(at.x, at.y);
  else await page.locator('canvas').click();
  await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS', null, { timeout: 3000 }).catch(() => {});
  await settle(page);
  if (!(await locked(page))) fail(`clicking the canvas did not take pointer lock (input ${JSON.stringify(await input(page))})`);
}

async function hold(page, code, ms) {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
  await settle(page);
}

/**
 * Holds W (towards) or S (away from) a point until the player's planar distance to it crosses
 * `stop`, walks past its nearest approach, or `ms` passes. The page releases the key itself on the
 * frame the distance crosses: a release sent from here lands a round trip late, and under a loaded
 * CPU renderer that lag varies by hundreds of milliseconds, which is metres at walking speed.
 */
async function holdUntil(page, code, point, stop, ms = 6_000) {
  await page.keyboard.down(code);
  try {
    // The page's own deadline needs frames to run; this one does not, so a stalled page still lets go of the key.
    await withinMs(ms + 4_000, `holding ${code}`, page.evaluate(
      ({ code, point, stop, ms }) =>
        new Promise((done) => {
          const towards = code === 'KeyW';
          const end = performance.now() + ms;
          let nearest = Infinity;
          const tick = () => {
            const [x, , z] = window.__player.position();
            const d = Math.hypot(point.x - x, point.z - z);
            nearest = Math.min(nearest, d);
            const crossed = towards ? d <= stop || d > nearest + 0.05 : d >= stop;
            if (crossed || performance.now() > end) {
              window.dispatchEvent(new KeyboardEvent('keyup', { code }));
              done();
            } else requestAnimationFrame(tick);
          };
          tick();
        }),
      { code, point, stop, ms },
    ));
  } finally {
    await page.keyboard.up(code);
  }
  await settle(page);
}

/** Walks until the player stands between `lo` and `hi` metres of a point, aiming for the middle and correcting overshoot. */
async function walkBand(page, point, lo, hi, what, tries = 8) {
  await relock(page);
  await firstPerson(page);
  const path = [];
  for (let i = 0; i <= tries; i++) {
    // A walk that did not move the player is often a lost pointer lock (an overlay took focus).
    await relock(page);
    const [x, , z] = await position(page);
    const d = Math.hypot(point.x - x, point.z - z);
    path.push(`${x.toFixed(1)},${z.toFixed(1)}`);
    if (d >= lo && d <= hi) return d;
    if (i === tries) break;
    await face(page, point);
    await holdUntil(page, d > hi ? 'KeyW' : 'KeyS', point, (lo + hi) / 2);
  }
  fail(`could not stand ${lo} to ${hi} m from ${what} at ${point.x.toFixed(1)},${point.z.toFixed(1)} after standing at ${path.join(' ')}`);
}

/**
 * The draw calls the named objects make per frame (scene, shadow and ink passes), counted on the objects themselves
 * by `window.__drawsOf`, three frames running with the player standing still. A whole-frame count moves on its own:
 * eyelids drawn only mid-blink, chimney smoke and drifting clouds each add or drop a call per pass.
 */
async function drawsOf(page, names, what) {
  const frames = [];
  for (let i = 0; i < 3; i++) frames.push(await page.evaluate((n) => window.__drawsOf(n), names));
  if (new Set(frames).size !== 1) fail(`${what}'s draw calls changed from frame to frame: ${frames}`);
  // Zero means the names matched nothing drawn (a renamed object, or it is out of view), which would pass any budget.
  if (!(frames[0] > 0)) fail(`${what} made no draw calls: ${names.join(', ')} matched nothing drawn in this frame`);
  return { calls: frames[0], frames };
}

/** Rejects if `promise` has not settled within `ms`, so a page that stops running frames fails a step instead of hanging it. */
function withinMs(ms, what, promise) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms} ms`)), ms))),
  ]).finally(() => clearTimeout(timer));
}

async function position(page) {
  return page.evaluate(() => window.__player.position());
}

function planar(a, b) {
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

async function hintLines(page) {
  return page.$$eval('[data-control]', (els) => els.map((e) => e.getAttribute('data-control')));
}

function finish(dir, result) {
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.errors.length) fail(`page errors:\n${result.errors.join('\n')}`);
  return result;
}

async function walkCapsule(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    const beforeShot = await page.screenshot({ path: join(dir, 'before.png') });
    const before = await page.evaluate(() => window.__player.position());
    const hintBefore = await hintLines(page);

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1000);
    await page.keyboard.up('KeyW');
    await settle(page);

    const afterShot = await page.screenshot({ path: join(dir, 'after.png') });
    const after = await page.evaluate(() => window.__player.position());
    const hintAfter = await hintLines(page);
    const delta = after.map((v, i) => v - before[i]);
    const distance = planar(before, after);
    // The spawn yaw is -PI/4, so W walks towards +x and -z in equal parts.
    const heading = [delta[0] / distance, delta[2] / distance];
    const result = finish(dir, {
      feature: 'walk-capsule',
      url,
      ...health,
      before,
      after,
      delta,
      distance,
      heading,
      hint: { before: hintBefore, after: hintAfter },
      pixels: { before: pixelStats(beforeShot), after: pixelStats(afterShot) },
      errors,
    });

    assertRendered('before.png', result.pixels.before);
    assertRendered('after.png', result.pixels.after);
    if (!(distance > 6 && distance < 13)) fail(`W for 1s moved ${distance.toFixed(2)} units, expected 6 to 13 (walk speed ${WALK_SPEED})`);
    if (health.camera !== 'first') fail(`the app loaded in ${health.camera} view, expected first person`);
    if (!(heading[0] > 0.6 && heading[1] < -0.6)) fail(`W walked along ${heading}, expected the facing direction (+x, -z)`);
    if (!hintBefore.includes('walk') || hintAfter.includes('walk')) fail(`walk hint lines before ${hintBefore}, after ${hintAfter}`);
    return result;
  } finally {
    await browser.close();
  }
}

/** Records every WebSocket frame a page sends and receives, parsed, with node-side arrival time. */
function recordFrames(page) {
  const frames = { sent: [], received: [] };
  const parse = (payload) => {
    try {
      return JSON.parse(String(payload));
    } catch {
      return null;
    }
  };
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => frames.sent.push({ at: Date.now(), msg: parse(f.payload) }));
    ws.on('framereceived', (f) => frames.received.push({ at: Date.now(), msg: parse(f.payload) }));
  });
  return frames;
}

async function hasDevHook(page) {
  return page.evaluate(() => typeof window.__room?.remotes === 'function');
}

async function waitFor(what, timeoutMs, probe) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value !== undefined && value !== null && value !== false) return { value, at: Date.now() };
    await new Promise((r) => setTimeout(r, 15));
  }
  fail(`timed out after ${timeoutMs} ms waiting for ${what}`);
}

/**
 * waitFor, but a timeout keeps probing for up to 30 s more before failing, so the failure says whether the state
 * arrived late (the page was slow) or never came (it was lost). It fails either way.
 */
async function waitNoting(what, timeoutMs, probe) {
  const started = Date.now();
  try {
    return await waitFor(what, timeoutMs, probe);
  } catch (e) {
    const late = await waitFor(what, 30_000, probe).then((r) => r.at - started, () => null);
    throw new Error(`${e.message}; ${late === null ? `still not there ${Math.round((Date.now() - started) / 1000)} s after the wait began` : `${what} arrived ${late} ms after the wait began`}`);
  }
}

const ofType = (frames, type) => frames.filter((f) => f.msg?.type === type);

function rate(frames, type, from, to) {
  const n = ofType(frames, type).filter((f) => f.at >= from && f.at <= to).length;
  return { count: n, seconds: (to - from) / 1000, perSecond: Number((n / ((to - from) / 1000)).toFixed(2)) };
}

/** A's position as B knows it: the drawn position from the dev hook, or the newest snapshot frame in production. */
async function remotePosition(page, frames, id, devHook) {
  if (devHook) {
    const remotes = await page.evaluate(() => window.__room.remotes());
    return remotes.find((r) => r.id === id)?.position ?? null;
  }
  for (let i = frames.received.length - 1; i >= 0; i--) {
    const { msg } = frames.received[i];
    const p = msg?.type === 'snapshot' ? msg.players.find((q) => q.id === id) : null;
    if (p) return [p.x, p.y, p.z];
  }
  return null;
}

// Protected Vercel previews accept the linked project's development OIDC token. Scoped to the page
// origin so the token never reaches the room server.
async function newContext(browser, url) {
  const ctx = await browser.newContext({ viewport: VIEWPORT });
  const token = process.env.VERCEL_OIDC_TOKEN;
  if (token) {
    await ctx.route(`${new URL(url).origin}/**`, (route) =>
      route.continue({ headers: { ...route.request().headers(), 'x-vercel-trusted-oidc-idp-token': token } }),
    );
  }
  return ctx;
}

async function twoPlayers(url, dir) {
  const browser = await launchBrowser();
  const errors = { a: [], b: [] };
  try {
    const ctxA = await newContext(browser, url);
    const ctxB = await newContext(browser, url);
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    watchErrors(a, errors.a);
    watchErrors(b, errors.b);
    const framesA = recordFrames(a);
    const framesB = recordFrames(b);

    await a.goto(url.replace(/#.*$/, ''));
    await a.getByText('Share this link with your team').waitFor({ timeout: 15_000 });
    await a.screenshot({ path: join(dir, 'a-join-screen.png') });
    const roomUrl = a.url();
    await joinIsland(a, 'Ana', 'coral');
    const { value: aId } = await waitFor('welcome in A', 15_000, () => ofType(framesA.received, 'welcome')[0]?.msg.you);
    await b.goto(roomUrl);
    await joinIsland(b, 'Ben', 'sky');
    await waitFor('welcome in B', 15_000, () => ofType(framesB.received, 'welcome')[0]);
    const devHook = (await hasDevHook(a)) && (await hasDevHook(b));

    const { value: start } = await waitFor("A's position in B", 5_000, () => remotePosition(b, framesB, aId, devHook));
    await focus(a);
    await settle(b);
    const shotBefore = await b.screenshot({ path: join(dir, 'b-before.png') });

    // Every sendPose call A makes, on the app's own clock, cut to the span between A's own KeyW keydown and keyup on
    // that clock, so a short count can say whether the frames or the app set it, and the sends counted are the ones
    // made while walking.
    if (devHook) {
      await a.evaluate(() => {
        const keys = (window.__walkKeys = {});
        for (const [type, at] of [['keydown', 'from'], ['keyup', 'to']]) {
          window.addEventListener(type, (e) => e.code === 'KeyW' && !(at in keys) && (keys[at] = performance.now()), { capture: true });
        }
        window.__room.startPoseLog();
      });
    }
    const moveStart = Date.now();
    await a.keyboard.down('KeyW');
    const seen = await waitFor("A's movement in B", 3_000, async () => {
      const p = await remotePosition(b, framesB, aId, devHook);
      return p && Math.hypot(p[0] - start[0], p[2] - start[2]) > 0.05 ? p : null;
    });
    const positionLatencyMs = seen.at - moveStart;
    const aFirstPos = ofType(framesA.sent, 'pos').find((f) => f.at >= moveStart);
    const latencySplit = aFirstPos
      ? { keyToFirstPosMs: aFirstPos.at - moveStart, firstPosToSeenInBMs: seen.at - aFirstPos.at }
      : null;
    await a.waitForTimeout(Math.max(0, 1000 - (Date.now() - moveStart)));
    await a.keyboard.up('KeyW');
    const moveEnd = Date.now();
    const aWalk = devHook ? await a.evaluate(() => ({ log: window.__room.stopPoseLog(), keys: window.__walkKeys })).then(({ log, keys }) => walkSends(log, keys)) : null;
    await a.waitForTimeout(600);
    const windowEnd = Date.now();

    const end = await remotePosition(b, framesB, aId, devHook);
    const aOwn = devHook ? await a.evaluate(() => window.__player.position()) : null;
    const shotA = await a.screenshot({ path: join(dir, 'a-after.png') });
    const shotB = await b.screenshot({ path: join(dir, 'b-after.png') });
    const nameTagVisible = await b.getByText('Ana', { exact: true }).isVisible();
    // B never looks around after this click, so the frame after A leaves still compares with b-after.
    const tagBox = await b.getByText('Ana', { exact: true }).boundingBox();
    await b.mouse.click(tagBox.x + tagBox.width / 2, tagBox.y + tagBox.height / 2);
    const tagClickLocks = await b
      .waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS', null, { timeout: 3_000 })
      .then(() => true, () => false);

    const rates = {
      walkWindowMs: windowEnd - moveStart,
      aOutgoingPos: rate(framesA.sent, 'pos', moveStart, moveEnd),
      aWalk,
      bOutgoingPos: rate(framesB.sent, 'pos', moveStart, moveEnd),
      bSnapshotsReceived: rate(framesB.received, 'snapshot', moveStart, windowEnd),
      aPosGapsMs: ofType(framesA.sent, 'pos')
        .filter((f) => f.at >= moveStart && f.at <= moveEnd)
        .map((f, i, all) => (i ? f.at - all[i - 1].at : null))
        .slice(1),
      aOutgoingFramesTotal: framesA.sent.length,
      bOutgoingFramesTotal: framesB.sent.length,
    };

    const closeAt = Date.now();
    await ctxA.close();
    const left = await waitFor('left for A in B', 5_000, async () => {
      if (devHook) {
        const events = await b.evaluate(() => window.__room.events());
        return events.some((e) => e.type === 'left' && e.id === aId) || null;
      }
      return ofType(framesB.received, 'left').some((f) => f.msg.id === aId) || null;
    });
    const leftLatencyMs = left.at - closeAt;
    await settle(b);
    const shotGone = await b.screenshot({ path: join(dir, 'b-after-left.png') });
    const drawnAfterLeft = devHook ? await b.evaluate(() => window.__characters().map((ch) => ch.name)) : null;

    const result = {
      feature: 'two-players',
      url: roomUrl,
      source: devHook ? 'window.__room (drawn positions)' : 'snapshot frames received by B',
      aId,
      start,
      end,
      aOwn,
      positionLatencyMs,
      latencySplit,
      leftLatencyMs,
      nameTagVisible,
      tagClickLocks,
      drawnAfterLeft,
      rates,
      pixels: { a: pixelStats(shotA), bBefore: pixelStats(shotBefore), b: pixelStats(shotB), bAfterLeft: pixelStats(shotGone) },
      errors,
    };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');

    if (positionLatencyMs > 500) fail(`B saw A move ${positionLatencyMs} ms after A started, limit 500`);
    if (!(planar(start, end) > 1.5)) fail(`B saw A walk ${planar(start, end).toFixed(2)} units, expected over 1.5`);
    if (aOwn && Math.hypot(aOwn[0] - end[0], aOwn[2] - end[2]) > 0.1) fail(`B draws A at ${end}, A is at ${aOwn}`);
    if (!nameTagVisible) fail("A's name tag is not visible in B");
    if (!tagClickLocks) fail("a click on A's name tag in B does not capture the mouse");
    // B never moves, so the frame after A left is the same view without A: the improve monolith's red
    // edges, blended toward sky, read as coral and cancel out.
    const shown = result.pixels.b.coralSamples - result.pixels.bAfterLeft.coralSamples;
    if (shown < 100) fail(`B's view shows only ${shown} more coral samples with A there than after A left`);
    if (drawnAfterLeft && drawnAfterLeft.includes('Ana')) fail(`A is still drawn in B after A left (${drawnAfterLeft.join(', ')})`);
    if (rates.aOutgoingPos.perSecond > 11) fail(`A sent ${rates.aOutgoingPos.perSecond} pos/s, over 10 Hz`);
    if (rates.bSnapshotsReceived.perSecond > 11) fail(`B received ${rates.bSnapshotsReceived.perSecond} snapshots/s, over 10 Hz`);
    // Page errors first: the shortfall can be an explained failure, so it must be the last check that can fail.
    if (errors.a.length || errors.b.length) fail(`page errors:\n${[...errors.a, ...errors.b].join('\n')}`);
    const shortfall = aWalk ? walkShortfall(aWalk, 5) : rates.aOutgoingPos.count < 5 && `A sent only ${rates.aOutgoingPos.count} pos while walking for 1 s`;
    if (shortfall) fail(shortfall);
    result.summary = { positionLatencyMs, leftLatencyMs, rates, source: result.source };
    return result;
  } finally {
    await browser.close();
  }
}

/** Every frame a page sends and receives, raw text kept so absence checks search exactly what crossed the wire. */
function recordRaw(page) {
  const frames = { sent: [], received: [] };
  const entry = (f) => {
    const raw = String(f.payload);
    let msg = null;
    try {
      msg = JSON.parse(raw);
    } catch {}
    return { at: Date.now(), raw, msg };
  };
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => frames.sent.push(entry(f)));
    ws.on('framereceived', (f) => frames.received.push(entry(f)));
  });
  return frames;
}

const retroView = (page) => page.evaluate(() => window.__retro?.view() ?? null);

// Pending counts step every 30 seconds and at each reveal (T36), so a wait for
// another player's draft to show in a count must cover one step.
const PENDING_STEP_WAIT_MS = 35_000;

/**
 * The D5 card rules for one received frame. No card entry may hold a player id.
 * An `"author":` key may appear only in a view whose authorsRevealed latch is on,
 * and only where the feature ran reveal-authors; there every revealed card
 * carries exactly { colour, initials }. Until that latch, `myCards` lists drafts only (T81):
 * a client told which revealed cards are its own could show them on a shared screen.
 */
function cardLeaks(f, playerIds, { authorsMayShow = false } = {}) {
  const out = [];
  const v = f.msg?.type === 'view' ? f.msg.view : null;
  const latched = authorsMayShow && v?.authorsRevealed === true;
  if (!latched && /"author"\s*:/.test(f.raw)) out.push('author field before reveal-authors');
  if (!authorsMayShow && v?.authorsRevealed) out.push('authorsRevealed set without the action');
  if (!v) return out;
  for (const card of [...v.cards, ...v.myCards]) {
    const raw = JSON.stringify(card);
    if ([...playerIds].some((id) => raw.includes(id))) out.push('a card carries a player id');
  }
  if (!v.authorsRevealed && v.myCards.some((m) => m.ref.kind !== 'draft')) out.push('myCards lists a revealed card before reveal-authors');
  if (latched) {
    for (const card of v.cards) {
      if (Object.keys(card.author ?? {}).sort().join() !== 'colour,initials') out.push(`card ${card.id} author is ${JSON.stringify(card.author)}`);
    }
  }
  return out;
}

/**
 * Every page must draw the `count` cards `selector` matches with the same HTML in the same
 * order (T81). React numbers its generated ids per page, so those are blanked: they follow
 * render order, not who wrote the card.
 */
async function sameCardDom(pages, selector, count, where) {
  const read = (page) => page.$$eval(selector, (els) => els.map((el) => el.outerHTML.replace(/(id|aria-describedby)="[:«_]r[^"]*"/g, '$1=""')));
  let seen = {};
  await waitFor(`${count} cards drawn alike on every page ${where}`, 5_000, async () => {
    seen = Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([k, p]) => [k, await read(p)])));
    const all = Object.values(seen);
    return all.every((h) => h.length === count && h.join() === all[0].join()) ? true : null;
  }).catch(() => fail(`${where}: the pages do not draw the same ${count} cards: ${JSON.stringify(seen)}`));
  return count;
}

const retroDispatch = (page, event) => page.evaluate((e) => window.__retro.dispatch(e), event);

async function accepted(page, event, who) {
  const r = await retroDispatch(page, event);
  if (r !== null) fail(`${who} ${event.type} was refused: ${JSON.stringify(r)}`);
}

const viewsIn = (frames) => frames.filter((f) => f.msg?.type === 'view').map((f) => f.msg.view);

async function viewWhere(page, what, test, timeoutMs = 10_000) {
  return (await waitFor(what, timeoutMs, async () => {
    const v = await retroView(page);
    return v && test(v) ? v : null;
  })).value;
}

/**
 * Opens the app with an empty hash, the way a facilitator creates a room, and reads
 * the two links off the join screen. The creating tab is closed, so the facilitator
 * link must carry the role on its own.
 */
async function createRoom(ctx, url) {
  const page = await ctx.newPage();
  await page.goto(url.replace(/#.*$/, ''));
  const facLink = (await (await page.waitForSelector('[data-facilitator-link]')).textContent()).trim();
  const playerLink = page.url();
  await page.close();
  const m = /#\/r\/([A-Za-z0-9_-]{22})\/f\/([A-Za-z0-9_-]{22})$/.exec(facLink);
  if (!m) fail(`the join screen shows "${facLink}", not a facilitator link`);
  if (playerLink !== facLink.replace(/\/f\/[^/]+$/, '')) fail(`after creating, the address bar reads ${playerLink}, expected the player link`);
  return { facLink, playerLink, roomId: m[1], token: m[2] };
}

async function openFacilitatorLink(page, links, { rejoin = false } = {}) {
  await page.goto(links.facLink);
  if (rejoin) await page.waitForSelector('canvas', { timeout: 15_000 });
  else await page.getByLabel('Your name').waitFor();
  if (page.url() !== links.playerLink) fail(`the facilitator link stayed in the address bar as ${page.url()}`);
  if (await page.locator('[data-facilitator-link]').count()) fail('the facilitator link is shown again on a load that did not create the room');
}

const storedTokens = (page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('retro-island:player:'))
      .map((k) => JSON.parse(localStorage.getItem(k)).token),
  );

async function sharedRetro(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      await viewWhere(pages[k], `first view in ${k.toUpperCase()}`, () => true);
    }
    const roomUrl = links.playerLink;
    const { a, b, c } = pages;
    const ids = {};
    for (const k of ['a', 'b', 'c']) ids[k] = (await retroView(pages[k])).you.id;
    const allIds = Object.values(ids);
    await viewWhere(a, 'A facilitating through the facilitator link', (v) => v.you.isFacilitator);
    if ((await retroView(b)).you.isFacilitator || (await retroView(c)).you.isFacilitator) fail('B or C is facilitator');

    await accepted(a, { type: 'phase/advance' }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    for (const p of [b, c]) await viewWhere(p, 'gather in every view', (v) => v.phase === 'gather');

    const texts = {
      a: ['Ana one: the release checklist saved a day', 'Ana two: reviews waited too long'],
      b: ['Ben one: pairing on flaky tests helped'],
      c: ['Cyd one: who owns the staging budget?'],
    };
    await accepted(a, { type: 'card/add', column: 'well', text: texts.a[0] }, 'A');
    await accepted(a, { type: 'card/add', column: 'improve', text: texts.a[1] }, 'A');
    await accepted(b, { type: 'card/add', column: 'well', text: texts.b[0] }, 'B');
    await accepted(c, { type: 'card/add', column: 'ask', text: texts.c[0] }, 'C');
    const total = (v) => v.pending.well + v.pending.improve + v.pending.ask;
    const bBefore = await viewWhere(b, 'three pending cards in B', (v) => total(v) === 3, PENDING_STEP_WAIT_MS);
    const cBefore = await viewWhere(c, 'three pending cards in C', (v) => total(v) === 3, PENDING_STEP_WAIT_MS);
    const aDraftIds = (await retroView(a)).myCards.filter((m) => m.ref.kind === 'draft').map((m) => m.ref.id);
    if (aDraftIds.length !== 2) fail(`A sees ${aDraftIds.length} of its own drafts, expected 2`);
    const cut = { b: frames.b.received.length, c: frames.c.received.length };

    const beforeReveal = {};
    for (const k of ['b', 'c']) {
      const pre = frames[k].received.slice(0, cut[k]);
      const leakedText = texts.a.filter((t) => pre.some((f) => f.raw.includes(t)));
      const leakedDraftIds = aDraftIds.filter((id) => pre.some((f) => f.raw.includes(id)));
      const views = viewsIn(pre);
      const cardObjects = views.flatMap((v) => v.cards);
      const foreignMine = views.flatMap((v) => v.myCards).filter((m) => !texts[k].includes(m.text));
      beforeReveal[k] = { frames: pre.length, views: views.length, leakedText, leakedDraftIds, cardObjects: cardObjects.length, foreignMine: foreignMine.length };
      if (leakedText.length) fail(`before reveal a frame to ${k.toUpperCase()} holds A's card text: ${leakedText}`);
      if (leakedDraftIds.length) fail(`before reveal a frame to ${k.toUpperCase()} holds A's draft id`);
      if (cardObjects.length) fail(`before reveal a frame to ${k.toUpperCase()} holds ${cardObjects.length} card objects`);
      if (foreignMine.length) fail(`before reveal ${k.toUpperCase()}'s own cards include another player's card`);
    }
    const expectPending = (v, want, who) => {
      if (JSON.stringify(v.pending) !== JSON.stringify(want)) fail(`${who} pending ${JSON.stringify(v.pending)}, expected ${JSON.stringify(want)}`);
    };
    expectPending(bBefore, { well: 1, improve: 1, ask: 1 }, 'B');
    expectPending(cBefore, { well: 2, improve: 1, ask: 0 }, 'C');

    await accepted(a, { type: 'cards/reveal', force: false }, 'A');
    const bAfter = await viewWhere(b, 'four revealed cards in B', (v) => v.cards.length === 4);
    const cAfter = await viewWhere(c, 'four revealed cards in C', (v) => v.cards.length === 4);
    const aAfter = await viewWhere(a, 'four revealed cards in A', (v) => v.cards.length === 4);
    for (const [who, v] of [['B', bAfter], ['C', cAfter]]) {
      for (const t of texts.a) if (!v.cards.some((card) => card.text === t)) fail(`after reveal ${who} does not see "${t}"`);
    }
    const everyCard = ['a', 'b', 'c'].flatMap((k) =>
      viewsIn(frames[k].received).flatMap((v) => [...v.cards, ...v.myCards].map((card) => ({ k, card }))),
    );
    const linked = everyCard.filter(({ card }) => allIds.some((id) => JSON.stringify(card).includes(id)));
    if (linked.length) fail(`${linked.length} card entries carry a player id: ${JSON.stringify(linked[0])}`);
    const revealedIds = aAfter.cards.filter((card) => texts.a.includes(card.text)).map((card) => card.id);
    const reused = revealedIds.filter((id) => aDraftIds.includes(id));
    if (revealedIds.length !== 2 || reused.length) fail(`A's revealed ids ${revealedIds} reuse draft ids ${aDraftIds}`);

    const outOfPhase = await retroDispatch(b, { type: 'vote/cast', theme: 'AAAAAAAAAAAA' });
    if (outOfPhase?.code !== 'wrong-phase') fail(`out-of-phase vote/cast resolved ${JSON.stringify(outOfPhase)}`);
    const castFrame = frames.b.sent.filter((f) => f.msg?.type === 'event' && f.msg.event.type === 'vote/cast').at(-1);
    const rejectFrame = await waitFor('reject frame in B', 5_000, () =>
      frames.b.received.find((f) => f.msg?.type === 'reject' && f.msg.id === castFrame?.msg.id),
    );
    if (rejectFrame.value.msg.reason.code !== 'wrong-phase' || !rejectFrame.value.msg.reason.opensIn?.includes('vote')) {
      fail(`reject frame reason ${JSON.stringify(rejectFrame.value.msg.reason)}`);
    }

    await accepted(a, { type: 'phase/advance' }, 'A');
    const [first, second] = aAfter.cards;
    await accepted(a, { type: 'theme/create', name: 'Release flow', cards: [first.id, second.id] }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    const themeId = (await viewWhere(a, 'vote with a theme in A', (v) => v.phase === 'vote' && v.themes.length === 1)).themes[0].id;
    for (const p of [b, c]) await viewWhere(p, 'vote in every view', (v) => v.phase === 'vote' && v.themes.length === 1);

    const fireThree = (p) =>
      p.evaluate((theme) => Promise.all([1, 2, 3].map(() => window.__retro.dispatch({ type: 'vote/cast', theme }))), themeId);
    const castAt = Date.now();
    const [bCasts, cCasts] = await Promise.all([fireThree(b), fireThree(c)]);
    const castMs = Date.now() - castAt;
    if ([...bCasts, ...cCasts].some((r) => r !== null)) fail(`concurrent casts: B ${JSON.stringify(bCasts)}, C ${JSON.stringify(cCasts)}`);
    const fourth = { b: await retroDispatch(b, { type: 'vote/cast', theme: themeId }), c: await retroDispatch(c, { type: 'vote/cast', theme: themeId }) };
    if (fourth.b?.code !== 'pebbles-spent' || fourth.c?.code !== 'pebbles-spent') fail(`a fourth cast resolved ${JSON.stringify(fourth)}`);

    const finals = {};
    for (const k of ['a', 'b', 'c']) finals[k] = await retroView(pages[k]);
    const common = (v) => JSON.stringify({ phase: v.phase, themes: v.themes, votes: v.votes.kind, cards: v.cards, players: v.players, facilitator: v.facilitator });
    if (common(finals.a) !== common(finals.b) || common(finals.a) !== common(finals.c)) fail('the three final views disagree');
    for (const k of ['b', 'c']) {
      if (finals[k].you.pebblesLeft !== 0 || finals[k].votes.mine.length !== 3) fail(`${k.toUpperCase()} holds ${finals[k].votes.mine.length} pebbles placed, ${finals[k].you.pebblesLeft} left`);
    }
    await accepted(a, { type: 'voting/close' }, 'A');
    const tallies = await Promise.all(
      [a, b, c].map((p) => viewWhere(p, 'closed voting', (v) => v.votes.kind === 'closed').then((v) => v.votes.tallies[themeId])),
    );
    if (tallies.some((t) => t !== 6)) fail(`tallies after six casts: ${tallies}, expected 6 everywhere`);

    for (const k of ['a', 'b', 'c']) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], id: ids[k], sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await b.screenshot({ path: join(dir, 'b-after.png') });
    const summary = {
      ids,
      beforeReveal,
      cardEntriesChecked: everyCard.length,
      aDraftIds,
      aRevealedIds: revealedIds,
      outOfPhase: rejectFrame.value.msg.reason,
      concurrentCastMs: castMs,
      fourthCast: fourth,
      tallies,
      framesReceived: { a: frames.a.received.length, b: frames.b.received.length, c: frames.c.received.length },
    };
    const result = { feature: 'shared-retro', url: roomUrl, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    await browser.close();
  }
}

// Mirrors src/world/ground/stops.ts.
const STOPS = {
  fire: { x: -55, z: 55, r: 10 },
  signs: { x: -32, z: 36, r: 8 },
  meadow: { x: -6, z: 14, r: 17 },
  stack: { x: 16, z: -8, r: 10 },
  ridge: { x: 31, z: -26, r: 11 },
  summit: { x: 46, z: -46, r: 8 },
};
const PHASE_STOP = { context: 'fire', review: 'signs', gather: 'meadow', cluster: 'stack', vote: 'ridge', actions: 'summit', done: 'summit' };

// The facilitator's command bar (T64): a strip, a drawer behind More, and confirms above it.
const BAR = '[data-command-bar]';
const barCount = (page) => page.locator(BAR).count();
/** A bare id names `[data-command="<id>"]`; anything else is a selector inside the bar. */
const barSelector = (target) => (/^[\w-]+$/.test(target) ? `[data-command="${target}"]` : target);
const barOf = (page, target) => page.locator(`${BAR} ${barSelector(target)}`);

/**
 * Clicks a control in the bar. A click that fails says what the control, the bar and the page looked like, and
 * saves a screenshot: under a starved SwiftShader the click times out waiting for the page.
 */
async function barPress(page, target) {
  const control = barOf(page, target);
  await control.click({ timeout: 15_000 }).catch(async (e) => {
    const state = await withinMs(10_000, 'reading the control', control.evaluate((el) => ({ disabled: el.disabled, text: el.textContent?.trim().slice(0, 40), box: el.getBoundingClientRect().toJSON() }))).catch(() => 'not found');
    const commands = await withinMs(10_000, 'reading the bar', page.$$eval(`${BAR} [data-command]`, (els) => els.map((el) => `${el.getAttribute('data-command')}${el.disabled ? ' (disabled)' : ''}`))).catch(() => []);
    const t0 = Date.now();
    const fps = await withinMs(5_000, 'counting frames', page.evaluate(() => new Promise((done) => { let n = 0; const t = performance.now(); const f = () => (performance.now() - t < 1000 ? (n++, requestAnimationFrame(f)) : done(n)); requestAnimationFrame(f); }))).catch(() => 'no frames in 5 s');
    const health = { roundTripMs: typeof fps === 'number' ? Date.now() - t0 - 1000 : null, framesInASecond: fps };
    const count = await withinMs(10_000, 'counting matches', control.count()).catch(() => null);
    const dir = dirOf.get(page);
    if (dir) await page.screenshot({ path: join(dir, 'bar-click-failed.png') }).catch(() => {});
    throw new Error(`clicking the command bar's ${barSelector(target)} failed (${count} matches; ${e.message.split('\n').slice(0, 8).join(' | ')}): ${JSON.stringify(state)}; bar commands ${JSON.stringify(commands)}; page ${JSON.stringify(health)}`);
  });
}

async function waitBar(page, who, present) {
  await waitFor(`${who} command bar ${present ? 'shown' : 'gone'}`, 10_000, async () => (await barCount(page)) === (present ? 1 : 0));
}

/** Opens the drawer behind More, if it is not open already. */
async function barDrawer(page) {
  if (await page.locator(`${BAR} [data-more]`).count()) return;
  await barPress(page, 'more');
  await page.locator(`${BAR} [data-more]`).waitFor({ timeout: 5_000 });
}

/** Opens a room tool's panel in the drawer (people, timerLength, extras), if it is not open already. */
async function barTool(page, tool) {
  await barDrawer(page);
  if (await page.locator(`${BAR} [data-command-panel="${tool}"]`).count()) return;
  await barPress(page, tool);
  await page.locator(`${BAR} [data-command-panel="${tool}"]`).waitFor({ timeout: 5_000 });
}

/** Clicks a bar control, opening More first when it lives in the drawer rather than the strip. */
async function barClick(page, target) {
  if (!(await barOf(page, target).count())) await barDrawer(page);
  await barPress(page, target);
}

/** Shuts the drawer if it is open: open, it covers the canvas a relock clicks. */
async function barClose(page) {
  if (!(await page.locator(`${BAR} [data-more]`).count())) return;
  await barPress(page, 'more');
  await page.locator(`${BAR} [data-more]`).waitFor({ state: 'detached', timeout: 5_000 });
}

/** Flips the grabbing switch in the drawer's Extras panel, then shuts the drawer. */
async function barGrabbing(page) {
  await barTool(page, 'extras');
  await barPress(page, 'grabbing');
  await barClose(page);
}

/** Waits for a confirm of `kind` and answers it; returns what it asked. */
async function barConfirm(page, kind, { yes = true } = {}) {
  const box = page.locator(`${BAR} [data-confirm="${kind}"]`);
  await box.waitFor({ timeout: 5_000 });
  const text = (await box.locator('p').textContent()).trim();
  await barPress(page, `[data-confirm="${kind}"] ${yes ? '[data-confirm-yes]' : '[data-confirm-no]'}`);
  await box.waitFor({ state: 'detached', timeout: 5_000 });
  return text;
}

/** Presses Next and, when the room is not ready, accepts the confirm it raises. Returns that confirm's text, or null. */
async function barAdvance(page) {
  const from = (await retroView(page)).phase;
  await barPress(page, 'next');
  const { value } = await waitFor(`Next to leave ${from} or ask first`, 10_000, async () => {
    if (await page.locator(`${BAR} [data-confirm="advanceNotReady"]`).count()) return 'asked';
    return (await retroView(page)).phase !== from ? 'moved' : null;
  });
  const asked = value === 'asked' ? await barConfirm(page, 'advanceNotReady') : null;
  await viewWhere(page, `the phase after ${from}`, (v) => v.phase !== from);
  return asked;
}

/**
 * Presses the reveal primary. A batch under the minimum is refused, and the bar then asks
 * to reveal anyway: `force` accepts it, otherwise that confirm fails the run.
 */
async function barReveal(page, { force = false } = {}) {
  const before = (await retroView(page)).batches;
  await barPress(page, '[data-command="primary"][data-primary-type="cards/reveal"]');
  const { value } = await waitFor('the reveal to land or ask first', 10_000, async () => {
    if (await page.locator(`${BAR} [data-confirm="revealAnyway"]`).count()) return 'asked';
    return (await retroView(page)).batches > before ? 'revealed' : null;
  });
  if (value === 'asked') {
    if (!force) fail('the reveal was refused as too small and asked to reveal anyway');
    await barConfirm(page, 'revealAnyway');
  }
  await viewWhere(page, 'the next batch', (v) => v.batches > before);
  return value === 'asked';
}

/** Sends a hand-built frame over the page's own socket and returns the reject or ack the server answers it with. */
async function rawReply(page, frames, frame, timeoutMs = 5_000) {
  const sent = await page.evaluate((f) => window.__room.sendRaw(f), frame);
  if (!sent) fail(`the socket was not open for ${frame}`);
  const { id } = JSON.parse(frame);
  return (await waitFor(`reply to ${frame}`, timeoutMs, () =>
    frames.received.find((f) => (f.msg?.type === 'reject' || f.msg?.type === 'ack') && f.msg.id === id),
  )).value;
}

/** Where the bar's strip sits and whether anything in it, or the page, spills sideways. */
const barLayout = (page) =>
  page.evaluate(() => {
    const strip = document.querySelector('[data-command-bar] [role="toolbar"]');
    const r = strip.getBoundingClientRect();
    const spill = [...strip.querySelectorAll('*')].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && (b.right > innerWidth + 0.5 || b.left < -0.5);
    }).length;
    return {
      viewport: [innerWidth, innerHeight],
      strip: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      stripScroll: [strip.scrollWidth, strip.clientWidth],
      pageScrollWidth: document.documentElement.scrollWidth,
      spill,
    };
  });

function barFits(where, l) {
  const [w, h] = l.viewport;
  const inside = l.strip.left >= -0.5 && l.strip.right <= w + 0.5 && l.strip.top >= -0.5 && l.strip.bottom <= h + 0.5;
  if (!inside || l.pageScrollWidth > w || l.stripScroll[0] > l.stripScroll[1] + 1 || l.spill) fail(`the bar does not fit ${where}: ${JSON.stringify(l)}`);
  return l;
}

const visibleTimers = (page) => page.locator('[role="timer"]:visible').count();

/** Leaves a focused field the way a click elsewhere would, so Tab reaches the board again. */
const blurField = (page) => page.evaluate(() => document.activeElement?.blur());

/** Opens the board with Tab and closes it with Escape, as a facilitator glancing at it would. */
async function toggleBoard(page, who) {
  await blurField(page);
  await openBoard(page, who);
  await page.keyboard.press('Escape');
  await waitFor(`${who}'s board closed`, 5_000, () => page.evaluate(() => document.querySelector('[data-board]').hidden));
}

async function commandBar(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const closes = { a: 0, b: 0, c: 0 };
  const opens = { a: 0, b: 0, c: 0 };
  const ids = {};
  const playerTokens = [];
  const checks = {};
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      dirOf.set(pages[k], dir);
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      pages[k].on('websocket', (ws) => {
        if (!ws.url().includes('/parties/')) return;
        opens[k]++;
        ws.on('close', () => closes[k]++);
      });
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      await viewWhere(pages[k], `first view in ${k.toUpperCase()}`, () => true);
    }
    const { a, b, c } = pages;
    for (const k of ['a', 'b', 'c']) ids[k] = (await retroView(pages[k])).you.id;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);

    // Absent, not hidden, for players; the strip names the phase.
    await waitBar(a, 'A', true);
    checks.bars = { a: await barCount(a), b: await barCount(b), c: await barCount(c) };
    if (checks.bars.b || checks.bars.c) fail(`a command bar is mounted for a player: ${JSON.stringify(checks.bars)}`);
    checks.phaseLabel = (await barOf(a, '[data-command-phase]').textContent()).trim();
    if (checks.phaseLabel !== '1. Set the context') fail(`the strip names the phase "${checks.phaseLabel}"`);
    for (const [p, mood] of [[b, 1], [c, 3]]) await accepted(p, { type: 'mood/log', mood }, 'mood');

    // One timer for the facilitator, the bar's, on the island and on the board; players keep the HUD clock.
    checks.timers = { aIsland: await visibleTimers(a), aBarTimer: await barOf(a, '[data-timer]').count(), aHud: await a.locator('[data-hud] [data-timer]').count(), bHud: await b.locator('[data-hud] [data-timer]').count() };
    await openBoard(a, 'A');
    checks.timers.aBoard = await visibleTimers(a);
    await a.keyboard.press('Escape');
    await waitFor("A's board closed", 5_000, () => a.evaluate(() => document.querySelector('[data-board]').hidden));
    if (checks.timers.aIsland !== 1 || checks.timers.aBoard !== 1 || checks.timers.aBarTimer !== 1 || checks.timers.aHud !== 0 || checks.timers.bHud !== 1) fail(`timers: ${JSON.stringify(checks.timers)}`);
    checks.fitsWide = barFits('at 1280x720', await barLayout(a));
    await a.screenshot({ path: join(dir, 'a-bar.png') });
    await b.screenshot({ path: join(dir, 'b-no-bar.png') });

    // Players' raw facilitator frames are refused and change nothing.
    const aBefore = await retroView(a);
    const aViewsBefore = viewsIn(frames.a.received).length;
    const frameFor = (body) => JSON.stringify({ ...body, id: randomUUID() });
    const barEvents = [
      { type: 'phase/advance' },
      { type: 'phase/back' },
      { type: 'timer/set', durationMs: 60_000 },
      { type: 'timer/extend', ms: 60_000 },
      { type: 'timer/pause' },
      { type: 'timer/resume' },
      { type: 'cards/reveal', force: false },
      { type: 'cards/reveal', force: true },
      { type: 'facilitator/handover', to: ids.c },
      { type: 'player/remove', player: ids.c },
      { type: 'room/close' },
    ];
    const attempts = [
      ...barEvents.map((event) => frameFor({ type: 'event', event })),
      frameFor({ type: 'gather' }),
      frameFor({ type: 'claim', facToken: randomBytes(16).toString('base64url') }),
    ];
    const rejections = [];
    for (const frame of attempts) {
      const reply = await rawReply(b, frames.b, frame);
      rejections.push({ sent: JSON.parse(frame), reply: reply.msg });
      if (reply.msg.type !== 'reject' || reply.msg.reason.code !== 'not-facilitator') fail(`B's ${frame} got ${reply.raw}`);
    }
    writeFileSync(join(dir, 'rejections.json'), JSON.stringify(rejections, null, 2) + '\n');
    await settle(a, 300);
    if (JSON.stringify(await retroView(a)) !== JSON.stringify(aBefore) || viewsIn(frames.a.received).length !== aViewsBefore) fail("B's rejected frames changed A's view");

    // The drawer: the line to say, the checks, the room tools. Typed minutes survive the board opening and closing.
    await barDrawer(a);
    checks.drawer = {
      say: (await barOf(a, '[data-run-say]').textContent()).trim(),
      checks: await a.$$eval('[data-command-bar] [data-run-check]', (els) => els.map((e) => `${e.getAttribute('data-run-check')}:${e.getAttribute('data-ok')}`)),
      tools: await a.$$eval('[data-command-bar] [data-more] [data-command]', (els) => els.map((e) => e.getAttribute('data-command'))),
    };
    if (!checks.drawer.say || checks.drawer.checks.join() !== 'purpose:false,moods:false') fail(`the drawer reads ${JSON.stringify(checks.drawer)}`);
    for (const tool of ['people', 'timerLength', 'gather', 'editSetup', 'extras', 'revealAuthors', 'closeRoom']) {
      if (!checks.drawer.tools.includes(tool)) fail(`the drawer has no ${tool}: ${checks.drawer.tools}`);
    }
    if (checks.drawer.tools.includes('back')) fail('the first phase offers Back');
    await a.screenshot({ path: join(dir, 'a-drawer.png') });
    await barTool(a, 'timerLength');
    const minutesField = barOf(a, '[data-command-field="minutes"]');
    await minutesField.fill('7');
    await toggleBoard(a, 'A');
    checks.typedMinutes = await minutesField.inputValue();
    if (checks.typedMinutes !== '7') fail(`the minutes field reads "${checks.typedMinutes}" after the board opened and closed`);
    await barClick(a, 'timer-set');
    await viewWhere(a, 'the 7 minute timer', (v) => v.timer.durationMs === 7 * 60_000);

    // Dee logs a mood and leaves. Her mood still counts, so it must not stand in for A, who has not logged.
    const deeContext = await newContext(browser, url);
    const dee = await deeContext.newPage();
    await dee.goto(links.playerLink);
    await joinIsland(dee, 'Dee', 'lime');
    const deeId = (await viewWhere(dee, 'first view in Dee', () => true)).you.id;
    await accepted(dee, { type: 'mood/log', mood: 2 }, 'mood');
    await deeContext.close();
    await viewWhere(a, 'Dee away with three moods logged', (v) => v.mood.logged === 3 && v.players.find((p) => p.id === deeId)?.present === false);
    checks.moodsAfterLeave = (await barOf(a, '[data-run-check="moods"] span').nth(1).textContent()).trim();
    if (!checks.moodsAfterLeave.startsWith('3 of 4 logged a mood') || (await barOf(a, '[data-run-check="moods"]').getAttribute('data-ok')) !== 'false') fail(`after a player who logged leaves the mood check reads "${checks.moodsAfterLeave}"`);

    // Handover through People moves the bar; Next with moods missing asks once.
    await barTool(a, 'people');
    await barClick(a, `[data-person="${ids.b}"] [data-command="handover"]`);
    await viewWhere(b, 'B facilitating after the handover', (v) => v.you.isFacilitator);
    await waitBar(b, 'B', true);
    await waitBar(a, 'A', false);
    checks.handoverAdvance = await barAdvance(b);
    if (checks.handoverAdvance !== 'Not everyone has logged a mood (1 to go). Moving on closes the mood check. Move on anyway?') fail(`Next from context asked "${checks.handoverAdvance}"`);
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `review in ${k.toUpperCase()}`, (v) => v.phase === 'review');

    for (const k of ['a', 'b', 'c']) playerTokens.push(...(await storedTokens(pages[k])));
    await a.goto('about:blank');
    await openFacilitatorLink(a, links, { rejoin: true });
    const reclaimed = await viewWhere(a, 'A reclaiming through the link', (v) => v.you.isFacilitator);
    ids.a2 = reclaimed.you.id;
    if (ids.a2 !== ids.a) fail(`reopening the link joined as ${ids.a2}, not as A's own ${ids.a}`);
    await waitBar(a, 'A', true);
    await waitBar(b, 'B', false);
    if ((await retroView(b)).you.isFacilitator) fail('B still facilitating after A reclaimed');
    await framesSteady(a, 'A after reclaiming');

    // Gather everyone from the drawer.
    const stop = STOPS[PHASE_STOP[reclaimed.phase]];
    const fromStop = async (p) => {
      const [x, , z] = await p.evaluate(() => window.__player.position());
      return Math.hypot(x - stop.x, z - stop.z);
    };
    const beforeGather = { b: await fromStop(b), c: await fromStop(c) };
    if (beforeGather.b <= stop.r || beforeGather.c <= stop.r) fail(`B or C already stood at the stop before gather: ${JSON.stringify(beforeGather)}`);
    await barClick(a, 'gather');
    const afterGather = {};
    for (const [k, p] of [['b', b], ['c', c]]) {
      afterGather[k] = (await waitFor(`${k.toUpperCase()} within the ${PHASE_STOP[reclaimed.phase]} radius`, 5_000, async () => {
        const d = await fromStop(p);
        return d <= stop.r ? d : null;
      })).value;
    }
    const teleports = {};
    for (const k of ['a', 'b', 'c']) {
      const t = (await waitFor(`a teleport frame in ${k.toUpperCase()}`, 5_000, () => ofType(frames[k].received, 'teleport').at(-1))).value.msg;
      if (t.x !== stop.x || t.z !== stop.z) fail(`${k.toUpperCase()} got teleport ${JSON.stringify(t)}, expected the ${PHASE_STOP[reclaimed.phase]} stop`);
      teleports[k] = t;
    }

    // Remove through People and its confirm.
    await barTool(a, 'people');
    await barClick(a, `[data-person="${ids.c}"] [data-command="remove"]`);
    checks.removeConfirm = await barConfirm(a, 'removePlayer');
    if (!checks.removeConfirm.startsWith('Remove Cyd? Cannot be undone')) fail(`the remove confirm reads "${checks.removeConfirm}"`);
    const refused = (await waitFor('C refused removed', 5_000, () =>
      frames.c.received.find((f) => f.msg?.type === 'refused' && f.msg.reason === 'removed'),
    )).value;
    await waitFor("C's socket closed", 5_000, () => closes.c > 0);
    for (const [k, p] of [['a', a], ['b', b]]) {
      await viewWhere(p, `C gone from ${k.toUpperCase()}'s view`, (v) => !v.players.some((pl) => pl.id === ids.c));
      const roster = await p.evaluate((id) => ({
        left: window.__room.events().some((e) => e.type === 'left' && e.id === id),
        drawn: window.__room.remotes().some((r) => r.id === id),
      }), ids.c);
      if (!roster.left || roster.drawn) fail(`${k.toUpperCase()}'s roster still holds C: ${JSON.stringify(roster)}`);
    }
    const cStatus = await c.locator('[data-room-status]').textContent();
    await c.waitForTimeout(1500);
    if (opens.c !== 1) fail(`C opened ${opens.c} room sockets, expected no reconnect after removal`);

    // Review with nothing pasted is ready: the toast says so and Next moves at once.
    checks.reviewToast = (await waitFor('the ready toast in review', 5_000, async () => {
      const t = a.locator(`${BAR} [data-toast="ready"]`);
      return (await t.count()) ? (await t.textContent()).trim() : null;
    })).value;
    checks.reviewAdvance = await barAdvance(a);
    if (checks.reviewAdvance !== null) fail(`Next from a ready review asked "${checks.reviewAdvance}"`);
    await viewWhere(a, 'gather in A', (v) => v.phase === 'gather');

    // A one-card batch: the primary is refused with its rule, and the bar offers Reveal anyway.
    await accepted(b, { type: 'card/add', column: 'well', text: 'Ben one: pairing helped' }, 'B');
    await focus(a);
    await openBoard(a, 'A');
    const bodyTop = () => a.locator('[data-board-body]').evaluate((el) => el.getBoundingClientRect().top);
    const refusedReveal = { topBefore: await bodyTop() };
    await barPress(a, '[data-command="primary"][data-primary-type="cards/reveal"]');
    await a.locator(`${BAR} [data-confirm="revealAnyway"]`).waitFor({ timeout: 5_000 });
    refusedReveal.toast = (await waitFor('the refused reveal toast', 5_000, async () => {
      const t = (await a.locator('[data-board] [data-rejection]').textContent()).trim();
      return t === '' ? null : t;
    })).value;
    refusedReveal.confirm = (await barOf(a, '[data-confirm="revealAnyway"] p').textContent()).trim();
    refusedReveal.topAfter = await bodyTop();
    await a.screenshot({ path: join(dir, 'a-confirm.png') });
    if (refusedReveal.toast !== 'A batch needs at least 3 cards from 2 people. Use Reveal anyway to force it.') fail(`the refused reveal read "${refusedReveal.toast}"`);
    if (!refusedReveal.confirm.startsWith('A reveal normally needs 3 cards from 2 people.')) fail(`Reveal anyway asks "${refusedReveal.confirm}"`);
    if (refusedReveal.topAfter !== refusedReveal.topBefore) fail(`the toast moved the board body from ${refusedReveal.topBefore} to ${refusedReveal.topAfter}`);
    await barConfirm(a, 'revealAnyway', { yes: false });
    if ((await retroView(a)).batches !== 0) fail('Wait for more revealed the batch');
    checks.refusedReveal = refusedReveal;

    // The bar fits at 1280x720 with the board open, and at 390x844.
    checks.fitsWideBoard = barFits('at 1280x720 with the board open', await barLayout(a));
    await a.setViewportSize({ width: 390, height: 844 });
    await settle(a, 400);
    checks.fitsPhoneBoard = barFits('at 390x844 with the board open', await barLayout(a));
    await a.screenshot({ path: join(dir, 'a-phone-board.png') });
    await a.setViewportSize(VIEWPORT);
    await settle(a, 300);

    // +1 extends the phase timer; Set timer opens on the new length.
    const timerMs = (await retroView(a)).timer.durationMs;
    await barClick(a, 'extend');
    await viewWhere(a, 'the extended timer', (v) => v.timer.durationMs === timerMs + 60_000);
    await barTool(a, 'timerLength');
    checks.extend = { before: timerMs, minutesAfter: await barOf(a, '[data-command-field="minutes"]').inputValue() };
    if (Number(checks.extend.minutesAfter) !== timerMs / 60_000 + 1) fail(`Set timer opens on ${checks.extend.minutesAfter} minutes after +1`);

    // Next from gather with cards face down asks once, names them, and Stay keeps the phase.
    await barPress(a, 'next');
    await a.locator(`${BAR} [data-confirm="advanceNotReady"]`).waitFor({ timeout: 5_000 });
    checks.gatherAdvance = { confirms: await a.locator(`${BAR} [data-confirm]`).count(), text: (await barOf(a, '[data-confirm] p').textContent()).trim() };
    await barConfirm(a, 'advanceNotReady', { yes: false });
    await settle(a, 400);
    checks.gatherAdvance.after = { phase: (await retroView(a)).phase, confirms: await a.locator(`${BAR} [data-confirm]`).count() };
    if (checks.gatherAdvance.confirms !== 1 || checks.gatherAdvance.text !== 'Cards are still face down. Move on anyway?') fail(`Next from gather asked ${JSON.stringify(checks.gatherAdvance)}`);
    if (checks.gatherAdvance.after.phase !== 'gather' || checks.gatherAdvance.after.confirms !== 0) fail(`after Stay: ${JSON.stringify(checks.gatherAdvance.after)}`);

    // A full batch reveals through the primary without asking.
    await accepted(b, { type: 'card/add', column: 'improve', text: 'Ben two: reviews waited' }, 'B');
    await accepted(a, { type: 'card/add', column: 'ask', text: 'Ana one: who owns the budget?' }, 'A');
    await barReveal(a);
    await viewWhere(b, 'three revealed cards in B', (v) => v.cards.length === 3);
    const primaryDone = await barOf(a, '[data-command="primary"][data-primary-done]').textContent();
    if (primaryDone.trim() !== '✓ Cards revealed: 3') fail(`the done primary reads "${primaryDone}"`);
    await closeBoard(a);

    // Cluster and vote by hand, then start a topic from the primary.
    if ((await barAdvance(a)) !== null) fail('Next from a revealed gather asked first');
    const cards = (await viewWhere(a, 'cluster in A', (v) => v.phase === 'cluster')).cards;
    await accepted(b, { type: 'theme/create', name: 'Reviews', cards: [cards[0].id] }, 'B');
    const theme = (await viewWhere(a, 'the Reviews theme', (v) => v.themes.length === 1)).themes[0].id;
    await barAdvance(a);
    await viewWhere(a, 'vote in A', (v) => v.phase === 'vote');
    await accepted(b, { type: 'vote/cast', theme }, 'B');
    await barClick(a, '[data-command="primary"][data-primary-type="voting/close"]');
    await viewWhere(a, 'voting closed', (v) => v.votes.kind === 'closed');
    await waitFor('the topic primary', 5_000, async () => (await barOf(a, '[data-command="primary"][data-primary-type="topic/start"]').count()) === 1);
    await barClick(a, '[data-command="primary"][data-primary-type="topic/start"]');
    await viewWhere(b, 'the topic in B', (v) => v.topic?.theme === theme);

    // While a topic runs the one timer is the topic's, with no pause, on the island and on the board.
    await waitFor('the topic clock in the bar', 5_000, async () => (await barOf(a, '[data-timer]').getAttribute('data-timer-of')) === 'topic');
    await openBoard(a, 'A');
    await openBoard(b, 'B');
    checks.topicTimers = {
      aBoard: await visibleTimers(a),
      aToggle: await barOf(a, 'timer-toggle').count(),
      aBanner: await a.locator('[data-board] [data-topic] [role="timer"]').count(),
      bBoard: await visibleTimers(b),
      bBanner: await b.locator('[data-board] [data-topic] [role="timer"]').count(),
    };
    if (checks.topicTimers.aBoard !== 1 || checks.topicTimers.aToggle !== 0 || checks.topicTimers.aBanner !== 0) fail(`A's timers during a topic: ${JSON.stringify(checks.topicTimers)}`);
    if (checks.topicTimers.bBanner !== 1 || checks.topicTimers.bBoard < 2) fail(`B's timers during a topic: ${JSON.stringify(checks.topicTimers)}`);
    await closeBoard(b);

    // Back during a topic asks once, says the topic ends, and Stay keeps it running.
    await barClick(a, 'back');
    await a.locator(`${BAR} [data-confirm="back"]`).waitFor({ timeout: 5_000 });
    checks.back = { confirms: await a.locator(`${BAR} [data-confirm]`).count(), text: (await barOf(a, '[data-confirm="back"] p').textContent()).trim() };
    await barConfirm(a, 'back', { yes: false });
    await settle(a, 400);
    checks.back.after = { phase: (await retroView(a)).phase, topic: (await retroView(a)).topic?.theme ?? null, confirms: await a.locator(`${BAR} [data-confirm]`).count() };
    if (checks.back.confirms !== 1 || !checks.back.text.startsWith('Go back to Cluster and clarify?') || !checks.back.text.includes('The topic on now ends and counts as discussed.')) fail(`Back during a topic asked ${JSON.stringify(checks.back)}`);
    if (checks.back.after.phase !== 'vote' || checks.back.after.topic !== theme || checks.back.after.confirms !== 0) fail(`after Stay on Back: ${JSON.stringify(checks.back.after)}`);
    await closeBoard(a);

    // Agree actions: Finish where Next would be; the typed header survives the board; Finish asks once.
    await barClick(a, '[data-command="primary"][data-primary-type="topic/end"]');
    await viewWhere(a, 'the topic ended', (v) => v.topic === null);
    await barAdvance(a);
    await viewWhere(a, 'actions in A', (v) => v.phase === 'actions');
    checks.actionsSlot = { finish: await barOf(a, 'finish').count(), next: await barOf(a, 'next').count() };
    if (checks.actionsSlot.finish !== 1 || checks.actionsSlot.next !== 0) fail(`Agree actions shows ${JSON.stringify(checks.actionsSlot)}`);
    checks.fitsActions = barFits('in Agree actions at 1280x720', await barLayout(a));
    await barClick(a, 'finish');
    const header = 'Notes for the team page';
    const headerField = barOf(a, '[data-confirm="finish"] [data-confirm-field="header"]');
    await headerField.fill(header);
    await toggleBoard(a, 'A');
    checks.finish = { typedHeader: await headerField.inputValue(), confirms: await a.locator(`${BAR} [data-confirm]`).count() };
    if (checks.finish.typedHeader !== header || checks.finish.confirms !== 1) fail(`after the board opened and closed the finish confirm holds ${JSON.stringify(checks.finish)}`);
    await barConfirm(a, 'finish');
    const done = await viewWhere(a, 'done in A', (v) => v.phase === 'done');
    if (done.finish?.header !== header) fail(`the room finished with header ${JSON.stringify(done.finish?.header)}`);

    // Done: notes and Close room in the strip, no timer, no Next.
    checks.done = {
      downloadNotes: await barOf(a, 'downloadNotes').count(),
      closeRoom: await a.locator(`${BAR} [role="toolbar"] [data-command="closeRoom"]`).count(),
      timer: await barOf(a, '[data-timer]').count(),
      next: await barOf(a, 'next').count(),
    };
    if (JSON.stringify(checks.done) !== '{"downloadNotes":1,"closeRoom":1,"timer":0,"next":0}') fail(`done shows ${JSON.stringify(checks.done)}`);

    const tokenHash = createHash('sha256').update(links.token).digest('hex');
    const allIds = Object.values(ids);
    const leaks = [];
    let cardEntries = 0;
    if (playerTokens.length !== 3) fail(`read ${playerTokens.length} stored player tokens, expected 3`);
    for (const k of ['a', 'b', 'c']) {
      for (const f of frames[k].received) {
        if (f.raw.includes(links.token)) leaks.push(`${k}: token`);
        if (f.raw.includes(tokenHash)) leaks.push(`${k}: token hash`);
        if (playerTokens.some((t) => f.raw.includes(t))) leaks.push(`${k}: a player token`);
        for (const leak of cardLeaks(f, allIds)) leaks.push(`${k}: ${leak}`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        cardEntries += v.cards.length + v.myCards.length;
        const ownMood = k === 'b' ? 1 : k === 'c' ? 3 : null;
        if (v.mood.mine !== null && v.mood.mine !== ownMood) leaks.push(`${k}: mood.mine ${v.mood.mine}`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    await a.screenshot({ path: join(dir, 'a-end.png') });
    const summary = {
      roomId: links.roomId,
      ...checks,
      rejections: rejections.map((r) => `${r.sent.event ? r.sent.event.type : r.sent.type}${r.sent.event?.type === 'cards/reveal' ? ` force ${r.sent.event.force}` : ''}: ${r.reply.reason.code}`),
      handover: { to: ids.b },
      reclaim: { before: ids.a, after: ids.a2 },
      gather: { stop: PHASE_STOP[reclaimed.phase], radius: stop.r, beforeGather, afterGather, teleports },
      remove: { refused: refused.msg, cStatus, cSocketsOpened: opens.c, cSocketsClosed: closes.c },
      frameChecks: { cardEntries, framesReceived: { a: frames.a.received.length, b: frames.b.received.length, c: frames.c.received.length } },
    };
    const result = { feature: 'command-bar', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    // Written on failure too: the frames are the evidence for whichever step stopped.
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

async function reloadAsSame(page, who, id) {
  await page.reload();
  await page.waitForSelector('canvas', { timeout: 15_000 });
  if (await page.getByLabel('Your name').count()) fail(`${who} saw the join screen again after a reload`);
  const v = await viewWhere(page, `${who}'s view after the reload`, () => true);
  if (v.you.id !== id) fail(`${who} came back as ${v.you.id}, not ${id}`);
  return v;
}

async function checkColours(page, ids, names) {
  const players = (await viewWhere(page, 'every player in the roster', (v) => v.players.length === Object.keys(ids).length)).players;
  const held = Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, players.find((p) => p.id === id)?.colour]));
  for (const k of Object.keys(ids)) if (held[k] !== colourOf(names[k][1])) fail(`${k.toUpperCase()} holds ${held[k]}, picked ${names[k][1]}`);
  if (new Set(Object.values(held)).size !== Object.keys(ids).length) fail(`players share a colour: ${JSON.stringify(held)}`);
  return held;
}

/** Sets the purpose and icebreaker the way a facilitator does after the room opens: Edit setup, type both, Next, then Open the island. */
async function setupTexts(page, purpose, icebreaker) {
  await barClick(page, 'editSetup');
  await page.locator('[data-setup]').waitFor({ timeout: 5_000 });
  await page.locator('[data-setup] [data-setup-field="purpose"]').fill(purpose);
  await page.locator('[data-setup] [data-setup-field="icebreaker"]').fill(icebreaker);
  await page.locator('[data-setup] [data-setup-action="next"]').click();
  await viewWhere(page, 'the purpose and icebreaker saved', (v) => v.purpose === purpose && v.icebreaker === icebreaker);
  await page.locator('[data-setup] [data-setup-nav]').last().click();
  await page.locator('[data-setup] [data-setup-action="open"]').click();
  await page.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
}

/** Pastes last retro's actions the way a facilitator does after the room opens: Edit setup, the actions step, Next, then Open the island. */
async function setupPrevious(page, text) {
  await barClick(page, 'editSetup');
  await page.locator('[data-setup]').waitFor({ timeout: 5_000 });
  await page.locator('[data-setup] [data-setup-nav="1"]').click();
  await page.locator('[data-setup] [data-setup-field="previous"]').fill(text);
  await page.locator('[data-setup] [data-setup-action="next"]').click();
  await waitFor('the agenda step after the paste', 5_000, async () => (await page.locator('[data-setup]').getAttribute('data-setup')) === '2');
  await page.locator('[data-setup] [data-setup-nav]').last().click();
  await page.locator('[data-setup] [data-setup-action="open"]').click();
  await page.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
}

async function openBoard(page, who) {
  await page.keyboard.press('Tab');
  await waitFor(`${who}'s board open`, 5_000, () => page.evaluate(() => !document.querySelector('[data-board]').hidden));
}

async function closeBoard(page) {
  await page.locator('[data-board] .back').click();
  await settle(page, 300);
}

const boardText = (page, selector) => page.locator(`[data-board] ${selector}`).textContent().then((t) => t.trim());
const moodCount = (page) => page.locator('[data-board] [data-mood-count]').getAttribute('data-mood-count', { timeout: 1000 }).catch(() => null);
const histogramAttr = (page) => page.locator('[data-board] [data-mood-histogram]').getAttribute('data-mood-histogram', { timeout: 1000 }).catch(() => null);
const pressed = (page, mood) => page.locator(`[data-board] [data-mood="${mood}"]`).getAttribute('aria-pressed');

/** Takes pointer lock and turns the first-person camera toward world point (tx, tz). */
async function faceToward(page, tx, tz) {
  await focus(page);
  const [x, , z] = await page.evaluate(() => window.__player.position());
  const { yaw } = await page.evaluate(() => window.__camera.look());
  const want = Math.atan2(-(tx - x), -(tz - z));
  const turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
  await page.mouse.move(640 - turn / LOOK_RATE, 360, { steps: 12 });
  await settle(page, 300);
  return { want, yaw: (await page.evaluate(() => window.__camera.look())).yaw };
}

const faceFire = (page) => faceToward(page, STOPS.fire.x, STOPS.fire.z);

async function campfire(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const purpose = 'Look back on the last two weeks and pick one thing to change';
  const icebreaker = 'What is one small thing that made you smile lately?';
  try {
    let links;
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${k.toUpperCase()}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    const colours = await checkColours(a, ids, names);
    const facing = await faceFire(a);
    await a.screenshot({ path: join(dir, 'a-world-empty.png') });
    for (const [k, p] of Object.entries(pages)) await openBoard(p, k.toUpperCase());
    const empty = { purpose: await boardText(b, '[data-context-purpose]'), icebreaker: await boardText(b, '[data-context-icebreaker]') };
    if (empty.purpose.includes(purpose) || empty.icebreaker.includes(icebreaker)) fail(`the board shows text before the facilitator set any: ${JSON.stringify(empty)}`);

    // T63 moved both texts to setup, reopened from the bar's Edit setup; it closes the board.
    await setupTexts(a, purpose, icebreaker);
    await openBoard(a, 'A');
    for (const [k, p] of [['b', b], ['c', c]]) {
      await waitFor(`the purpose in ${k.toUpperCase()}`, 5_000, async () => (await boardText(p, '[data-context-purpose]')) === purpose);
      await waitFor(`the icebreaker in ${k.toUpperCase()}`, 5_000, async () => (await boardText(p, '[data-context-icebreaker]')) === icebreaker);
    }

    const toss = (p, mood) => p.locator(`[data-board] [data-mood="${mood}"]`).click();
    await toss(b, 0);
    await toss(c, 4);
    await waitFor('B pressing Rough', 5_000, async () => (await pressed(b, 0)) === 'true');
    await toss(b, 2);
    await waitFor('B pressing Okay instead of Rough', 5_000, async () => (await pressed(b, 2)) === 'true' && (await pressed(b, 0)) === 'false');
    const counts = {};
    for (const [k, p] of Object.entries(pages)) {
      counts[k] = (await waitFor(`two logs counted in ${k.toUpperCase()}`, 5_000, async () => ((await moodCount(p)) === '2' ? 2 : null))).value;
    }
    const reloaded = (await reloadAsSame(b, 'B', ids.b)).mood;
    if (reloaded.mine !== 2 || reloaded.logged !== 2) fail(`B's mood after the reload: ${JSON.stringify(reloaded)}`);
    await openBoard(b, 'B');
    await waitFor('B pressing Okay after the reload', 5_000, async () => (await pressed(b, 2)) === 'true');
    await b.screenshot({ path: join(dir, 'b-open.png') });
    await closeBoard(a);
    await a.screenshot({ path: join(dir, 'a-world-open.png') });
    await openBoard(a, 'A');

    await toss(a, 3);
    await waitFor('three logs counted in A', 5_000, async () => (await moodCount(a)) === '3');
    const closeAt = Date.now();
    await barClick(a, '[data-command="primary"][data-primary-type="moods/close"]');
    // All three pages watched together from the close, each on its own poll, so one frozen page cannot delay
    // another's reading. A late page fails only after every other check below has run (histogramLateness).
    const arrivedMs = {};
    await Promise.all(
      Object.entries(pages).map(async ([k, p]) => {
        const got = await waitFor(`the histogram in ${k.toUpperCase()}`, 35_000 - (Date.now() - closeAt), async () => (await histogramAttr(p)) === '0,0,1,1,1').catch(() => null);
        if (got) arrivedMs[k] = got.at - closeAt;
      }),
    );
    const lateness = histogramLateness(arrivedMs, Object.keys(pages), 5_000);
    if (Object.keys(arrivedMs).length < Object.keys(pages).length) fail(lateness);
    const histograms = {};
    for (const [k, p] of Object.entries(pages)) {
      const v = await retroView(p);
      histograms[k] = v.mood.histogram?.join();
      if (JSON.stringify(v.mood.histogram) !== '[0,0,1,1,1]') fail(`${k.toUpperCase()}'s view histogram is ${JSON.stringify(v.mood.histogram)}`);
    }
    const stillEnabled = await b.locator('[data-board] [data-mood]:not([disabled])').count();
    if (stillEnabled !== 0) fail(`${stillEnabled} mood buttons stay enabled in B after close`);
    const closedPrimary = await waitFor('the done primary in A', 5_000, async () => {
      const el = barOf(a, '[data-command="primary"][data-primary-done]');
      return (await el.count()) && (await el.isDisabled()) ? (await el.textContent()).trim() : null;
    });
    if (closedPrimary.value !== '✓ Mood check closed') fail(`after closing the primary reads "${closedPrimary.value}"`);
    await b.screenshot({ path: join(dir, 'b-closed.png') });
    await closeBoard(a);
    await a.screenshot({ path: join(dir, 'a-world-closed.png') });

    const leaks = [];
    const checked = {};
    for (const k of ['a', 'b', 'c']) {
      const own = new Set(frames[k].sent.flatMap((f) => (f.msg?.type === 'event' && f.msg.event?.type === 'mood/log' ? [f.msg.event.mood] : [])));
      let n = 0;
      for (const f of frames[k].received) {
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        n++;
        const m = v.mood;
        if (m.mine !== null && !own.has(m.mine)) leaks.push(`${k}: mood.mine ${m.mine}, sent only ${[...own]}`);
        if (m.kind === 'open' && Object.keys(m).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(m)}`);
        if (m.kind === 'closed' && f.at < closeAt) leaks.push(`${k}: a closed mood before the close click`);
        if (m.kind === 'closed' && Object.keys(m).sort().join() !== 'histogram,kind,mine') leaks.push(`${k}: closed mood carries ${Object.keys(m)}`);
      }
      if (n === 0) leaks.push(`${k}: no view frames recorded`);
      checked[k] = { viewFrames: n, ownMoodsSent: [...own] };
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = { roomId: links.roomId, colours, reloaded, facing, empty, counts, histograms, histogramArrivalsMs: arrivedMs, frameChecks: checked };
    const result = { feature: 'campfire', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    if (lateness) fail(lateness);
    result.summary = summary;
    return result;
  } finally {
    // Written on failure too: the frames are the evidence for whichever step stopped.
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

async function controlsHint(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    const fresh = await hintLines(page);
    await page.screenshot({ path: join(dir, 'fresh.png') });

    await page.keyboard.press('KeyE');
    await settle(page, 100);
    const afterE = await hintLines(page);

    await reloadAndJoin(page);
    await doctor(page);
    const afterReload = await hintLines(page);
    const stored = await page.evaluate(() => window.localStorage.getItem('retro-island.controls-used'));

    await focus(page);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('KeyV');
    await page.keyboard.press('Tab');
    await settle(page, 100);
    const afterAll = await hintLines(page);
    await page.screenshot({ path: join(dir, 'all-used.png') });

    const result = finish(dir, { feature: 'controls-hint', url, ...health, fresh, afterE, afterReload, stored, afterAll, errors });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(fresh, ['walk', 'interact', 'board', 'view'])) fail(`fresh page shows ${fresh}`);
    if (!same(afterE, ['walk', 'board', 'view'])) fail(`after E the hint shows ${afterE}`);
    if (!same(afterReload, ['walk', 'board', 'view'])) fail(`after reload the hint shows ${afterReload}, stored ${stored}`);
    if (afterAll.length !== 0) fail(`after every control was used the hint still shows ${afterAll}`);
    return result;
  } finally {
    await browser.close();
  }
}

async function timedWalk(page, ms) {
  await page.evaluate(() => {
    window.__fps = { frames: 0, start: performance.now(), last: performance.now(), maxFrameMs: 0, on: true };
    const tick = (now) => {
      const f = window.__fps;
      if (!f.on) return;
      f.frames++;
      f.maxFrameMs = Math.max(f.maxFrameMs, now - f.last);
      f.last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const before = await page.evaluate(() => window.__player.position());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(ms);
  await page.keyboard.up('KeyW');
  const { fps, maxFrameMs } = await page.evaluate(() => {
    const f = window.__fps;
    f.on = false;
    return { fps: (f.frames * 1000) / (performance.now() - f.start), maxFrameMs: f.maxFrameMs };
  });
  await settle(page);
  const after = await page.evaluate(() => window.__player.position());
  return { before, after, distance: planar(before, after), fps, maxFrameMs };
}

async function frameRate(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    const normal = await timedWalk(page, 3000);
    await page.screenshot({ path: join(dir, 'normal.png') });

    await page.setViewportSize(HEAVY_VIEWPORT);
    await reloadAndJoin(page);
    await doctor(page);
    await focus(page);
    const heavy = await timedWalk(page, 3000);
    await page.screenshot({ path: join(dir, 'heavy.png') });

    const ratio = heavy.distance / normal.distance;
    const result = finish(dir, { feature: 'frame-rate', url, ...health, heavyViewport: HEAVY_VIEWPORT, normal, heavy, ratio, errors });
    if (health.camera !== 'first') fail(`ran in ${health.camera} view, expected first person`);
    if (normal.distance < 15) fail(`normal run only moved ${normal.distance.toFixed(2)} units in 3 s`);
    if (!(heavy.fps < normal.fps * 0.7)) fail(`the heavy viewport did not lower fps enough: ${normal.fps.toFixed(1)} vs ${heavy.fps.toFixed(1)}`);
    if (Math.abs(ratio - 1) > 0.1) fail(`distances differ by ${((ratio - 1) * 100).toFixed(1)}%: ${normal.distance.toFixed(2)} vs ${heavy.distance.toFixed(2)} (longest heavy frame ${heavy.maxFrameMs.toFixed(0)} ms; frames past the 250 ms clamp lose time by design)`);
    return result;
  } finally {
    await browser.close();
  }
}

async function seaRespawn(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    await page.screenshot({ path: join(dir, 'before.png') });
    const start = await page.evaluate(() => window.__player.position());

    // The camera looks inland from the beach spawn, so S walks out to sea.
    await page.keyboard.down('KeyS');
    await page.waitForFunction(() => window.__player.mode() === 'respawning', null, { polling: 'raf', timeout: 8000 });
    await page.keyboard.up('KeyS');
    const entry = await page.evaluate(() => {
      const [x, , z] = window.__player.position();
      return { position: window.__player.position(), water: window.__ground.isWater(x, z) };
    });
    // The full-black hold lasts 0.15 s; a screenshot taken mid-ramp is only partly dark.
    await page.waitForFunction(() => Number(document.querySelector('[data-fade]').style.opacity) >= 0.99, null, {
      polling: 'raf',
      timeout: 2000,
    });
    const fadeOpacity = await page.evaluate(() => Number(document.querySelector('[data-fade]').style.opacity));
    const midFade = await page.screenshot({ path: join(dir, 'mid-fade.png') });

    await page.waitForFunction(() => window.__player.mode() === 'grounded', null, { polling: 'raf', timeout: 5000 });
    await settle(page);
    const afterShot = await page.screenshot({ path: join(dir, 'after.png') });
    const landed = await page.evaluate(() => {
      const [x, y, z] = window.__player.position();
      const g = window.__ground;
      const nearest = Math.min(...g.trail.map((p) => Math.hypot(p.x - x, p.z - z)));
      return { position: [x, y, z], nearestTrail: nearest, water: g.isWater(x, z), fade: Number(document.querySelector('[data-fade]').style.opacity) };
    });

    const result = finish(dir, {
      feature: 'sea-respawn',
      url,
      ...health,
      start,
      entry,
      fadeOpacity,
      landed,
      pixels: { midFade: pixelStats(midFade), after: pixelStats(afterShot) },
      errors,
    });
    if (!entry.water) fail(`respawn started at ${entry.position}, which is not water`);
    if (result.pixels.midFade.darkShare < 0.6) fail(`mid-fade frame is only ${(result.pixels.midFade.darkShare * 100).toFixed(0)}% dark`);
    if (landed.water) fail(`landed in water at ${landed.position}`);
    if (landed.nearestTrail > 0.5) fail(`landed ${landed.nearestTrail.toFixed(2)} from the nearest trail point`);
    if (landed.fade !== 0) fail(`fade still at ${landed.fade} after respawn`);
    assertRendered('after.png', result.pixels.after);
    return result;
  } finally {
    await browser.close();
  }
}

/** Counts every player mode the page steps through, one sample per animation frame. */
async function watchModes(page) {
  await page.evaluate(() => {
    const seen = (window.__modesSeen = {});
    const tick = () => {
      const m = window.__player?.mode();
      if (m) seen[m] = (seen[m] ?? 0) + 1;
      window.__modesRaf = requestAnimationFrame(tick);
    };
    tick();
  });
  return async () => page.evaluate(() => {
    cancelAnimationFrame(window.__modesRaf);
    return { ...window.__modesSeen };
  });
}

/**
 * Walks (or swims) to within `reach` of a target in legs of up to 20 s, each aimed afresh,
 * each ended by the animation frame that arrives, so a low frame rate never overshoots.
 * `until`, a selector, also ends the walk once an element matches it. Returns the leg ends.
 */
async function legsTo(page, target, reach, startedAt, until = null, budgetMs = 240_000) {
  const trip = [];
  const arrived = ({ t, reach, until }) => {
    if (until !== null && document.querySelector(until)) return true;
    const [x, , z] = window.__player?.position() ?? [t.x, 0, t.z];
    return Math.hypot(t.x - x, t.z - z) < reach;
  };
  try {
    for (;;) {
      if (Date.now() - startedAt > budgetMs) fail(`never reached ${target.name ?? JSON.stringify(target)}; legs ${JSON.stringify(trip)}`);
      await face(page, target);
      await page.keyboard.down('KeyW');
      const there = await page
        .waitForFunction(arrived, { t: target, reach, until }, { polling: 'raf', timeout: 20_000 })
        .then(() => true, () => false);
      await page.keyboard.up('KeyW');
      if (until !== null && (await page.locator(until).count())) return trip;
      const [x, , z] = await position(page);
      trip.push([Math.round(x), Math.round(z), Math.round(Math.hypot(target.x - x, target.z - z))]);
      if (there || (until !== null && (await page.locator(until).count()))) return trip;
    }
  } finally {
    await page.keyboard.up('KeyW');
  }
}

const promptState = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-whirlpool-prompt]');
    return el ? { open: el.getAttribute('data-whirlpool-open'), text: el.textContent.trim() } : null;
  });

/** Loads the page's room again with `?at=<stop>`; the stored identity and facilitator token rejoin at once. */
async function rejoinAt(page, stop) {
  const u = new URL(page.url());
  u.search = `?at=${stop}`;
  await page.goto(u.toString(), { timeout: 180_000 });
  await page.waitForSelector('canvas', { timeout: 180_000 });
  await viewWhere(page, `a view after rejoining at ${stop}`, () => true, 60_000);
  // The canvas and the view come before the world mounts its dev hook; under load, seconds before.
  await page.waitForFunction(() => typeof window.__world === 'function' && typeof window.__player?.position === 'function', null, { timeout: 180_000 });
}

/** Holds W into the whirlpool's centre until the dived screen replaces the island. */
async function diveIn(page, pool, dir, name) {
  const modes = await watchModes(page);
  await focus(page);
  const started = Date.now();
  const legs = await legsTo(page, pool, 0, started, '[data-dived-screen]').catch(async (e) => {
    await page.screenshot({ path: join(dir, `${name}-stuck.png`) }).catch(() => {});
    throw e;
  });
  return { legs, seconds: (Date.now() - started) / 1000, modes: await modes() };
}

async function whirlpool(url, dir) {
  const browser = await launchBrowser();
  const errors = { f: [], a: [], f2: [] };
  const pages = {};
  let links;
  try {
    const ctxF = await newContext(browser, url);
    links = await createRoom(ctxF, url);
    pages.f = await ctxF.newPage();
    watchErrors(pages.f, errors.f);
    await openFacilitatorLink(pages.f, links);
    await joinIsland(pages.f, 'Ben', 'sky', { timeout: 180_000 });
    const ctxA = await newContext(browser, url);
    pages.a = await ctxA.newPage();
    watchErrors(pages.a, errors.a);
    await pages.a.goto(links.playerLink, { timeout: 180_000 });
    await joinIsland(pages.a, 'Ana', 'coral', { timeout: 180_000 });
    const { a, f } = pages;
    await rejoinAt(a, 'summit');
    await rejoinAt(f, 'summit');
    const ids = { a: (await retroView(a)).you.id, f: (await retroView(f)).you.id };
    await viewWhere(f, 'Ben facilitating', (v) => v.you.isFacilitator);
    const pool = await a.evaluate(() => window.__whirlpool());

    // Before the summit phase: walking down toward it shows the closed line, short of the water.
    await focus(a);
    await legsTo(a, pool, 0, Date.now(), '[data-whirlpool-prompt]', 120_000);
    await settle(a, 400);
    const closedPrompt = await promptState(a);
    const closedMode = await a.evaluate(() => window.__player.mode());
    await a.screenshot({ path: join(dir, 'a-prompt-closed.png') });
    if (closedPrompt?.open !== 'false') fail(`before the summit the prompt is ${JSON.stringify(closedPrompt)}`);

    for (const phase of ['review', 'gather', 'cluster', 'vote', 'actions']) {
      await accepted(f, { type: 'phase/advance' }, 'Ben');
      await viewWhere(a, `${phase} in A`, (v) => v.phase === phase);
    }
    await waitFor('the open prompt in A', 30_000, async () => (await promptState(a))?.open === 'true');
    const openPrompt = await promptState(a);
    await a.screenshot({ path: join(dir, 'a-prompt-open.png') });

    // A swims in: pulled, spun down, and the session ends with a leave the room sees.
    const leftBefore = await f.evaluate((id) => window.__room.events().filter((e) => e.type === 'left' && e.id === id).length, ids.a);
    const watchDive = a.waitForFunction(() => window.__player?.mode() === 'diving', null, { polling: 'raf', timeout: 240_000 }).then(async () => {
      await a.screenshot({ path: join(dir, 'a-diving.png') });
      return a.evaluate(() => ({ position: window.__player.position(), fade: Number(document.querySelector('[data-fade]').style.opacity) }));
    });
    const diveA = await diveIn(a, pool, dir, 'a');
    const diving = await watchDive;
    await a.locator('[data-dived-screen]').waitFor({ timeout: 60_000 });
    const divedText = (await a.locator('[data-dived-screen]').innerText()).replace(/\s+/g, ' ').trim();
    await a.screenshot({ path: join(dir, 'a-dived.png') });
    const canvasAfter = await a.locator('canvas').count();
    await waitFor('Ben sees Ana leave', 30_000, () =>
      f.evaluate((id) => window.__room.events().filter((e) => e.type === 'left' && e.id === id).length, ids.a).then((n) => n > leftBefore),
    );
    const remotesAfterDive = await f.evaluate(() => window.__room.remotes().map((r) => r.id));
    const presentAfterDive = (await retroView(f)).players.find((p) => p.id === ids.a)?.present;
    await f.screenshot({ path: join(dir, 'f-after-a-dived.png') });

    // Rejoin as the same player.
    await a.locator('[data-rejoin]').click();
    await a.waitForSelector('canvas', { timeout: 180_000 });
    const rejoined = await viewWhere(a, 'Ana back in the room', (v) => v.you.id === ids.a, 60_000);
    await waitFor('Ben sees Ana again', 30_000, () => f.evaluate((id) => window.__room.remotes().some((r) => r.id === id), ids.a));

    // The facilitator dives too: the room carries on, and the secret link brings the command bar back.
    const fLeftBefore = await a.evaluate((id) => window.__room.events().filter((e) => e.type === 'left' && e.id === id).length, ids.f);
    const diveF = await diveIn(f, pool, dir, 'f');
    await f.locator('[data-dived-screen]').waitFor({ timeout: 60_000 });
    await f.screenshot({ path: join(dir, 'f-dived.png') });
    await waitFor('Ana sees Ben leave', 30_000, () =>
      a.evaluate((id) => window.__room.events().filter((e) => e.type === 'left' && e.id === id).length, ids.f).then((n) => n > fLeftBefore),
    );
    await settle(a, 1500);
    const roomAfterF = { closed: await a.locator('[data-closed-screen]').count(), phase: (await retroView(a)).phase, status: await a.locator('[data-room-status]').count() };
    pages.f2 = await ctxF.newPage();
    watchErrors(pages.f2, errors.f2);
    await openFacilitatorLink(pages.f2, links, { rejoin: true });
    const f2 = await viewWhere(pages.f2, 'Ben facilitating again', (v) => v.you.isFacilitator, 60_000);
    await waitBar(pages.f2, 'Ben (secret link)', true);
    await pages.f2.screenshot({ path: join(dir, 'f-secret-link.png') });

    const result = finish(dir, {
      feature: 'whirlpool',
      url,
      pool,
      ids,
      closedPrompt,
      closedMode,
      openPrompt,
      diveA,
      diving,
      divedText,
      canvasAfter,
      remotesAfterDive,
      presentAfterDive,
      rejoined: rejoined.you,
      diveF,
      roomAfterF,
      f2: { id: f2.you.id, isFacilitator: f2.you.isFacilitator, phase: f2.phase },
      errors,
    });
    const errs = [...errors.f, ...errors.a, ...errors.f2];
    if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
    if (diveA.modes.respawning || diveF.modes.respawning) fail(`a diver was respawned on the way in: ${JSON.stringify([diveA.modes, diveF.modes])}`);
    if (!diveA.modes.diving) fail('no frame of the spin-down was drawn');
    if (closedMode !== 'grounded') fail(`walking to the closed prompt ended ${closedMode}`);
    if (!/opens once the retro reaches the summit/.test(closedPrompt.text)) fail(`closed prompt reads "${closedPrompt.text}"`);
    if (!/swim into it to leave/.test(openPrompt.text)) fail(`open prompt reads "${openPrompt.text}"`);
    if (Math.hypot(diving.position[0] - pool.x, diving.position[2] - pool.z) > pool.core + 0.5) fail(`the dive began ${JSON.stringify(diving.position)}, outside the core`);
    if (!divedText.includes('You dived into the whirlpool.') || !divedText.includes('Your session has ended.')) fail(`the dived screen reads "${divedText}"`);
    if (canvasAfter !== 0) fail('the island is still drawn behind the dived screen');
    if (remotesAfterDive.includes(ids.a)) fail('Ben still draws Ana after she dived');
    if (presentAfterDive !== false) fail(`Ana is still present in the retro after diving (${presentAfterDive})`);
    if (roomAfterF.closed || roomAfterF.phase !== 'actions') fail(`the room did not carry on after the facilitator dived: ${JSON.stringify(roomAfterF)}`);
    if (f2.you.id !== ids.f) fail(`the secret link rejoined as ${f2.you.id}, not Ben`);
    result.summary = { pool, diveSeconds: diveA.seconds, divedText };
    return result;
  } finally {
    await browser.close();
  }
}

// Timeouts are generous: under load SwiftShader frames pass the 250 ms clamp, and the body then moves in game time, not wall time.
async function openSea(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await viewWhere(page, 'the facilitator view', (v) => v.you.isFacilitator && v.phase === 'context');
    await focus(page);

    // Before the summit: the sea still sends a wader back to the trail.
    await page.keyboard.down('KeyS');
    await page.waitForFunction(() => window.__player.mode() === 'respawning', null, { polling: 'raf', timeout: 90_000 }).catch(() => fail('the closed sea never respawned the wader in the context phase'));
    await page.keyboard.up('KeyS');
    await page.waitForFunction(() => window.__player.mode() === 'grounded', null, { polling: 'raf', timeout: 90_000 }).catch(async () => fail(`no landing after the closed-sea respawn: ${await page.evaluate(() => window.__player.mode())} at ${JSON.stringify(await position(page))}`));
    const closedLanding = await position(page);

    for (const phase of ['review', 'gather', 'cluster', 'vote', 'actions']) {
      await accepted(page, { type: 'phase/advance' }, 'the facilitator');
      await viewWhere(page, `the ${phase} phase`, (v) => v.phase === phase);
    }
    await settle(page, 300);

    // From the summit phase on: S walks out to sea and keeps going.
    const modes = await watchModes(page);
    await focus(page);
    await page.keyboard.down('KeyS');
    await page.waitForFunction((swim) => {
      const [x, y, z] = window.__player.position();
      return window.__ground.heightAt(x, z) < swim - 0.3 && Math.abs(y - swim) < 1e-6;
    }, SWIM_FLOOR, { polling: 'raf', timeout: 60_000 }).catch(async () => fail(`never swam out: at ${JSON.stringify(await position(page))}, mode ${await page.evaluate(() => window.__player.mode())}`));
    await page.waitForTimeout(800);
    await page.keyboard.up('KeyS');
    await settle(page);
    const swimming = await page.evaluate(() => {
      const [x, y, z] = window.__player.position();
      return { position: [x, y, z], floor: window.__ground.heightAt(x, z), water: window.__ground.isWater(x, z), mode: window.__player.mode() };
    });
    const swimFirst = await page.screenshot({ path: join(dir, 'swimming-first.png') });
    await page.keyboard.press('KeyV');
    await settle(page, 800);
    const swimOrbit = await page.screenshot({ path: join(dir, 'swimming-orbit.png') });
    await page.keyboard.press('KeyV');
    await settle(page, 400);

    // Swim to the nearest horizon island and walk up onto it.
    const [px, , pz] = swimming.position;
    const target = HORIZON_ISLANDS.reduce((best, h) => (Math.hypot(h.x - px, h.z - pz) < Math.hypot(best.x - px, best.z - pz) ? h : best));
    const departed = Date.now();
    await page.keyboard.down('ShiftLeft');
    let trip;
    try {
      trip = await legsTo(page, target, target.r * 0.6, departed);
    } catch (e) {
      await page.screenshot({ path: join(dir, 'stuck.png') });
      throw e;
    } finally {
      await page.keyboard.up('ShiftLeft');
    }
    const tripSeconds = (Date.now() - departed) / 1000;
    await settle(page, 600);
    const seen = await modes();
    const ashore = await page.evaluate(() => {
      const [x, y, z] = window.__player.position();
      return { position: [x, y, z], floor: window.__ground.heightAt(x, z), water: window.__ground.isWater(x, z), mode: window.__player.mode() };
    });
    await face(page, { x: 0, z: 0 });
    const ashoreShot = await page.screenshot({ path: join(dir, 'on-island.png') });
    // The orbit camera trails the player; facing inland keeps it over the beach, not up among
    // the island's crowns, which the rig only clips below trunk height.
    await face(page, target);
    await page.keyboard.press('KeyV');
    await settle(page, 800);
    const ashoreOrbit = await page.screenshot({ path: join(dir, 'on-island-orbit.png') });

    const result = finish(dir, {
      feature: 'open-sea',
      url,
      ...health,
      closedLanding,
      swimming,
      target,
      tripSeconds,
      legs: trip,
      ashore,
      modesSeen: seen,
      pixels: { swimFirst: pixelStats(swimFirst), swimOrbit: pixelStats(swimOrbit), ashore: pixelStats(ashoreShot), ashoreOrbit: pixelStats(ashoreOrbit) },
      errors,
    });
    if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
    if (!swimming.water || swimming.mode !== 'grounded') fail(`out at sea the player is ${JSON.stringify(swimming)}`);
    if (Math.abs(swimming.position[1] - SWIM_FLOOR) > 1e-6) fail(`the swimmer's feet are at ${swimming.position[1]}, not the swimming level ${SWIM_FLOOR}`);
    if (seen.respawning) fail(`the open sea respawned the player (${seen.respawning} frames in respawning)`);
    if (ashore.water || ashore.mode !== 'grounded' || Math.abs(ashore.position[1] - ashore.floor) > 1e-6) fail(`not standing on ${target.name}: ${JSON.stringify(ashore)}`);
    if (Math.hypot(ashore.position[0] - target.x, ashore.position[2] - target.z) > target.r * 0.7) fail(`stopped short of ${target.name}`);
    for (const [label, stats] of [['swimming-orbit.png', result.pixels.swimOrbit], ['on-island-orbit.png', result.pixels.ashoreOrbit]]) assertRendered(label, stats);
    for (const [label, stats] of [['swimming-first.png', result.pixels.swimFirst], ['on-island.png', result.pixels.ashore]]) assertRendered(label, stats, { player: false });
    result.summary = { target: target.name, tripSeconds, swimming: swimming.position, ashore: ashore.position };
    return result;
  } finally {
    await browser.close();
  }
}

function clipReport(cam, target, heights) {
  const len = Math.hypot(cam[0] - target[0], cam[1] - target[1], cam[2] - target[2]);
  const under = heights.filter((s) => s.y < s.h);
  return { len, samples: heights.length, under };
}

async function cameraClip(url, dir) {
  const { browser, page, errors } = await openPage(`${url}?at=ridge`);
  try {
    const health = await doctor(page);
    await focus(page, { x: 900, y: 360 });
    await page.keyboard.press('KeyV');
    await settle(page);
    const view = await page.evaluate(() => window.__camera.mode());
    await page.screenshot({ path: join(dir, 'before.png') });

    // Swing the camera about 190 degrees to look back from the summit side, and drop it
    // to the lowest pitch, so the orbit position wants to sit inside the mountain. Under
    // pointer lock each move arrives as movementX and movementY.
    for (let i = 1; i <= 20; i++) await page.mouse.move(900 - i * 28, 360 - i * 5);
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
    await settle(page, 2500);

    const shot = await page.screenshot({ path: join(dir, 'clip.png') });
    const state = await page.evaluate((margin) => {
      const g = window.__ground;
      const cam = window.__camera.position();
      const target = window.__camera.target();
      const orbit = window.__camera.orbit();
      const cp = Math.cos(orbit.pitch);
      const dir = [Math.sin(orbit.yaw) * cp, Math.sin(orbit.pitch), Math.cos(orbit.yaw) * cp];
      const wanted = target.map((v, i) => v + dir[i] * orbit.distance);
      const len = Math.hypot(cam[0] - target[0], cam[1] - target[1], cam[2] - target[2]);
      const heights = [];
      for (let t = 0; t <= len; t += 0.05) {
        const p = target.map((v, i) => v + ((cam[i] - v) * t) / len);
        heights.push({ t, y: p[1], h: g.heightAt(p[0], p[2]) });
      }
      let wantedHitsAt = null;
      for (let t = 0; t <= orbit.distance && wantedHitsAt === null; t += 0.05) {
        const p = target.map((v, i) => v + dir[i] * t);
        if (p[1] < g.heightAt(p[0], p[2])) wantedHitsAt = t;
      }
      return {
        cam,
        target,
        orbit,
        wanted,
        wantedHitsAt,
        camClearance: cam[1] - g.heightAt(cam[0], cam[2]),
        heights,
        margin,
      };
    }, TERRAIN_MARGIN);
    const segment = clipReport(state.cam, state.target, state.heights);
    const { heights, ...rest } = state;
    const result = finish(dir, { feature: 'camera-clip', url: `${url}?at=ridge`, ...health, view, ...rest, segment, pixels: pixelStats(shot), errors });

    if (view !== 'orbit') fail(`V did not switch to the orbit view (${view})`);
    if (state.orbit.distance < ORBIT.max - 0.1) fail(`wheel did not zoom out to the limit: distance ${state.orbit.distance}`);
    if (state.wantedHitsAt === null) fail('the unclipped orbit line never enters the terrain, so nothing needed clipping');
    if (state.camClearance < TERRAIN_MARGIN - 1e-6) fail(`camera is only ${state.camClearance.toFixed(3)} above the terrain`);
    if (segment.under.length) fail(`${segment.under.length} samples between target and camera are under the terrain`);
    if (segment.len >= state.orbit.distance - 1) fail(`camera sits at ${segment.len.toFixed(2)}, it never pulled in`);
    assertRendered('clip.png', result.pixels);
    return result;
  } finally {
    await browser.close();
  }
}

async function crosshairShown(page) {
  return page.evaluate(() => document.querySelector('[data-crosshair]') !== null);
}

async function view(page) {
  return page.evaluate(() => {
    const c = window.__camera;
    return { mode: c.mode(), look: c.look(), orbit: c.orbit(), position: c.position(), target: c.target() };
  });
}

async function firstPersonView(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    const spawnYaw = (await view(page)).look.yaw;
    await page.mouse.move(840, 360, { steps: 8 });
    await settle(page);
    const first = await view(page);
    const firstShot = await page.screenshot({ path: join(dir, 'first.png') });
    const firstCrosshair = await crosshairShown(page);

    await page.keyboard.press('KeyV');
    await settle(page);
    const orbit = await view(page);
    const orbitShot = await page.screenshot({ path: join(dir, 'orbit.png') });
    const orbitCrosshair = await crosshairShown(page);
    const back = [orbit.position[0] - orbit.target[0], orbit.position[2] - orbit.target[2]];
    const backLen = Math.hypot(...back);
    const behind = (back[0] * Math.sin(orbit.orbit.yaw) + back[1] * Math.cos(orbit.orbit.yaw)) / backLen;

    await page.mouse.move(690, 360, { steps: 8 });
    await settle(page);
    const turned = await view(page);
    await page.keyboard.press('KeyV');
    await settle(page);
    const again = await view(page);
    const againShot = await page.screenshot({ path: join(dir, 'first-again.png') });

    // The arms at idle, walking and sprinting: same corners, same colour, a pose that moves.
    // Looking up puts sky behind the crosshair, so no coral-ish path stone can stand in for an arm there.
    await page.mouse.move(690, 160, { steps: 8 });
    await settle(page, 600);
    const idleShot = await page.screenshot({ path: join(dir, 'arms-idle.png') });
    const idleHands = await handsNow(page);
    const idleTravel = await handTravel(page, 1200);
    const moving = {};
    for (const [label, keys] of [['walking', ['KeyW']], ['sprinting', ['ShiftLeft', 'KeyW']]]) {
      for (const k of keys) await page.keyboard.down(k);
      await page.waitForTimeout(500);
      // Software GL can drop to a few frames a second; sample over more than one gait cycle.
      const travel = await handTravel(page, 1500);
      const hands = await handsNow(page);
      const shot = await page.screenshot({ path: join(dir, `arms-${label}.png`) });
      for (const k of [...keys].reverse()) await page.keyboard.up(k);
      moving[label] = { travel, loco: hands.loco, corners: cornerStats(shot) };
      await settle(page, 300);
    }
    const arms = { idle: { hands: idleHands, travel: idleTravel, corners: cornerStats(idleShot) }, ...moving };

    const pixels = { first: pixelStats(firstShot), orbit: pixelStats(orbitShot), again: pixelStats(againShot) };
    const result = finish(dir, {
      feature: 'first-person-view',
      arms,
      url,
      ...health,
      spawnYaw,
      first,
      orbit,
      behind,
      turned,
      again,
      crosshair: { first: firstCrosshair, orbit: orbitCrosshair },
      pixels,
      errors,
    });

    if (health.camera !== 'first') fail(`loaded in ${health.camera} view, expected first person`);
    if (!(Math.abs(first.look.yaw - spawnYaw) > 0.3)) fail(`a 200 px mouse move under lock turned only ${(first.look.yaw - spawnYaw).toFixed(3)} rad`);
    if (orbit.mode !== 'orbit') fail(`V gave ${orbit.mode}, expected orbit`);
    if (orbit.orbit.yaw !== first.look.yaw) fail(`facing changed on the switch to orbit: ${first.look.yaw} became ${orbit.orbit.yaw}`);
    if (!(behind > 0.99)) fail(`orbit camera is not behind the player along the yaw (alignment ${behind.toFixed(4)})`);
    if (!(Math.abs(turned.orbit.yaw - orbit.orbit.yaw) > 0.3)) fail('mouse look under lock did not swing the orbit camera');
    if (again.mode !== 'first') fail(`second V gave ${again.mode}, expected first`);
    if (again.look.yaw !== turned.orbit.yaw) fail(`facing changed on the switch back: ${turned.orbit.yaw} became ${again.look.yaw}`);
    if (!firstCrosshair || orbitCrosshair) fail(`crosshair shown in first ${firstCrosshair}, in orbit ${orbitCrosshair}`);
    assertRendered('first.png', pixels.first);
    assertRendered('orbit.png', pixels.orbit);
    assertRendered('first-again.png', pixels.again);
    // Coral only: sunlit sand passes the generic warm test, and the orbit view often looks down on a beach.
    const corners = { first: cornerStats(firstShot), orbit: cornerStats(orbitShot) };
    result.corners = corners;
    if (corners.first.lowerLeft + corners.first.lowerRight < 300) fail(`first.png has ${corners.first.lowerLeft + corners.first.lowerRight} coral samples in the lower corners`);
    if (corners.orbit.lowerLeft + corners.orbit.lowerRight > 20) fail(`orbit.png still shows ${corners.orbit.lowerLeft + corners.orbit.lowerRight} coral samples in the lower corners`);
    for (const [label, a] of Object.entries(arms)) {
      const c = a.corners;
      if (c.lowerLeft < 150 || c.lowerRight < 150) fail(`arms-${label}.png: only ${c.lowerLeft} left and ${c.lowerRight} right corner samples in the player's coral`);
      if (c.centre > 0) fail(`arms-${label}.png: ${c.centre} coral samples cover the crosshair`);
    }
    if (arms.idle.hands?.visible !== true || arms.idle.hands.loco !== 'idle') fail(`idle hands snapshot ${JSON.stringify(arms.idle.hands)}`);
    if (arms.walking.loco !== 'walk' || arms.sprinting.loco !== 'run') fail(`hands read ${arms.walking.loco} walking and ${arms.sprinting.loco} sprinting`);
    if (!(arms.idle.travel > 0.0005 && arms.idle.travel < 0.02)) fail(`idle mittens moved ${arms.idle.travel.toFixed(4)}, expected a gentle breathing sway`);
    if (!(arms.walking.travel > arms.idle.travel * 3 && arms.walking.travel > 0.03)) fail(`walking mittens moved only ${arms.walking.travel.toFixed(4)}`);
    if (!(arms.sprinting.travel > arms.walking.travel)) fail(`sprinting mittens moved ${arms.sprinting.travel.toFixed(4)}, no more than walking ${arms.walking.travel.toFixed(4)}`);
    return result;
  } finally {
    await browser.close();
  }
}

async function typingMode(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    await page.evaluate(() => {
      const field = document.createElement('input');
      field.type = 'text';
      field.setAttribute('data-fixture', 'text-field');
      Object.assign(field.style, { position: 'fixed', top: '16px', left: '16px', zIndex: '10' });
      document.body.append(field);
    });
    const field = page.locator('[data-fixture="text-field"]');

    // Under pointer lock the mouse cannot reach a field, so later tickets focus one in
    // code (an interact key at a pillar); this mirrors that entry.
    await field.focus();
    await settle(page);
    const focused = { input: await input(page), locked: await locked(page) };
    const start = await position(page);
    await page.keyboard.type('wasd', { delay: 60 });
    const typedValue = await field.inputValue();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');
    await settle(page);
    const typed = { value: typedValue, heldValue: await field.inputValue(), position: await position(page), input: await input(page), view: await page.evaluate(() => window.__camera.mode()) };
    await page.screenshot({ path: join(dir, 'typing.png') });

    await page.keyboard.press('Escape');
    await settle(page);
    const escaped = { input: await input(page), locked: await locked(page), fieldFocused: await field.evaluate((el) => el === document.activeElement) };
    await hold(page, 'KeyW', 500);
    const afterEscapeW = await position(page);
    const prompt = await page.evaluate(() => document.querySelector('[data-explore-prompt]')?.textContent ?? null);
    await page.screenshot({ path: join(dir, 'escaped.png') });

    await field.click();
    await settle(page);
    const clicked = { input: await input(page) };
    await page.keyboard.type('!');
    await focus(page);
    const relocked = { input: await input(page), value: await field.inputValue() };
    const beforeWalk = await position(page);
    await hold(page, 'KeyW', 500);
    const afterWalk = await position(page);
    await page.screenshot({ path: join(dir, 'relocked.png') });

    // Stands in for the browser's own Escape, which synthetic keys cannot trigger.
    await page.evaluate(() => document.exitPointerLock());
    await settle(page);
    const released = { input: await input(page) };
    await hold(page, 'KeyW', 500);
    const afterReleaseW = await position(page);

    const result = finish(dir, {
      feature: 'typing-mode',
      url,
      ...health,
      focused,
      start,
      typed,
      escaped,
      afterEscapeW,
      prompt,
      clicked,
      relocked,
      walked: planar(beforeWalk, afterWalk),
      released,
      afterReleaseMoved: planar(afterWalk, afterReleaseW),
      errors,
    });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(focused.input, { mode: 'typing', from: 'explore' })) fail(`focusing the field gave ${JSON.stringify(focused.input)}`);
    if (focused.locked) fail('pointer lock was not released when the field took focus');
    if (typed.value !== 'wasd') fail(`the field holds "${typed.value}", expected "wasd"`);
    if (typed.heldValue !== 'wasdw') fail(`holding W in the field left "${typed.heldValue}", expected "wasdw"`);
    if (planar(start, typed.position) > 1e-6) fail(`typing moved the player ${planar(start, typed.position)} units`);
    if (typed.view !== 'first') fail('typing V in the field switched the view');
    if (!same(escaped.input, { mode: 'explore', locked: false }) || escaped.locked || escaped.fieldFocused) fail(`Escape left ${JSON.stringify(escaped)}`);
    if (planar(start, afterEscapeW) > 1e-6) fail(`W moved the player ${planar(start, afterEscapeW)} units while unlocked`);
    if (prompt !== 'Click to explore') fail(`unlocked explore shows prompt ${prompt}`);
    if (!same(clicked.input, { mode: 'typing', from: 'explore' })) fail(`clicking the field gave ${JSON.stringify(clicked.input)}`);
    if (!same(relocked.input, { mode: 'explore', locked: true })) fail(`clicking the canvas gave ${JSON.stringify(relocked.input)}`);
    if (relocked.value !== 'wasdw!') fail(`the field holds "${relocked.value}" after the second edit`);
    if (!(result.walked > 3)) fail(`W after relocking moved only ${result.walked.toFixed(2)} units`);
    if (!same(released.input, { mode: 'explore', locked: false })) fail(`losing pointer lock gave ${JSON.stringify(released.input)}`);
    if (result.afterReleaseMoved > 1e-6) fail(`W moved the player ${result.afterReleaseMoved} units after the lock was lost`);
    return result;
  } finally {
    await browser.close();
  }
}

async function aimSamples(page, frames) {
  return page.evaluate(
    (n) =>
      new Promise((res) => {
        const out = [];
        const tick = () => {
          out.push(window.__aim());
          if (out.length >= n) res(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    frames,
  );
}

// Distance walked along the spawn facing, which is where the probes stand.
function alongSpawn(start, p, yaw) {
  return (p[0] - start[0]) * -Math.sin(yaw) + (p[2] - start[2]) * -Math.cos(yaw);
}

async function walkUntil(page, code, start, yaw, past) {
  await page.keyboard.down(code);
  await page.waitForFunction(
    ({ start, yaw, past }) => {
      const p = window.__player.position();
      const along = (p[0] - start[0]) * -Math.sin(yaw) + (p[2] - start[2]) * -Math.cos(yaw);
      return past < 0 ? along < past : along > past;
    },
    { start, yaw, past },
    { polling: 'raf', timeout: 5000 },
  );
  await page.keyboard.up(code);
  await settle(page);
  const p = await position(page);
  return { position: p, along: alongSpawn(start, p, yaw), mode: await page.evaluate(() => window.__player.mode()) };
}

async function aimReach(url, dir) {
  const { browser, page, errors } = await openPage(`${url}?probes=3,6`);
  try {
    const health = await doctor(page);
    await focus(page);
    const start = await position(page);
    const yaw = (await view(page)).look.yaw;
    const atSpawn = await aimSamples(page, 20);
    await page.screenshot({ path: join(dir, 'spawn.png') });

    const back = await walkUntil(page, 'KeyS', start, yaw, -1.5);
    const backAim = await aimSamples(page, 10);
    await page.screenshot({ path: join(dir, 'out-of-reach.png') });

    const ahead = await walkUntil(page, 'KeyW', start, yaw, 3.6);
    const aheadAim = await aimSamples(page, 10);
    await page.screenshot({ path: join(dir, 'past-the-near-probe.png') });

    const result = finish(dir, { feature: 'aim-reach', url: `${url}?probes=3,6`, ...health, start, atSpawn, back, backAim, ahead, aheadAim, errors });
    const near = 3 - PROBE_HALF_DEPTH;
    for (const a of atSpawn) {
      if (a?.kind !== 'probe' || a.id !== 'probe-3') fail(`at spawn the aim was ${JSON.stringify(a)}, expected probe-3`);
      if (Math.abs(a.distance - near) > 0.05) fail(`probe-3 aimed at ${a.distance}, expected ${near}`);
    }
    if (back.mode !== 'grounded') fail(`walking back left the player ${back.mode}`);
    const nearFromBack = near - back.along;
    if (!(nearFromBack > REACH)) fail(`walked back only to ${back.along.toFixed(2)}, probe-3 is ${nearFromBack.toFixed(2)} away`);
    if (backAim.some((a) => a !== null)) fail(`probe-3 at ${nearFromBack.toFixed(2)} m is past the ${REACH} m reach but aim was ${JSON.stringify(backAim.find((a) => a))}`);
    const farFromAhead = 6 - PROBE_HALF_DEPTH - ahead.along;
    for (const a of aheadAim) {
      if (a?.id !== 'probe-6') fail(`past probe-3 the aim was ${JSON.stringify(a)}, expected probe-6`);
      if (Math.abs(a.distance - farFromAhead) > 0.1) fail(`probe-6 aimed at ${a.distance}, expected ${farFromAhead.toFixed(3)}`);
    }
    return result;
  } finally {
    await browser.close();
  }
}

async function settingsPanel(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    const fovBefore = await page.evaluate(() => window.__camera.fov());
    await focus(page);
    const yaw0 = (await view(page)).look.yaw;
    await page.mouse.move(740, 360, { steps: 5 });
    await settle(page);
    const turnAtDefault = (await view(page)).look.yaw - yaw0;

    await page.keyboard.press('Tab');
    await settle(page, 100);
    const { total } = await page.evaluate(describeFocus);
    // Settings sit behind the header's gear button: closed until it is pressed.
    const hiddenAtOpen = await page.evaluate(() => document.querySelector('[data-settings]') === null);
    for (let i = 0; i < total; i++) {
      if (await page.evaluate(() => document.activeElement?.hasAttribute('data-settings-toggle'))) break;
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await settle(page, 100);
    const gearExpanded = await page.evaluate(() => document.querySelector('[data-settings-toggle]')?.getAttribute('aria-expanded'));
    for (let i = 0; i < total + 4; i++) {
      if (await page.evaluate(() => document.activeElement?.getAttribute('data-setting') === 'fov')) break;
      await page.keyboard.press('Tab');
    }
    const opened = { input: await input(page), locked: await locked(page), focused: await page.evaluate(() => document.activeElement?.getAttribute('data-setting')) };
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Tab');
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    await settle(page);
    const labels = await page.$$eval('[data-setting-value]', (els) => Object.fromEntries(els.map((e) => [e.getAttribute('data-setting-value'), e.textContent])));
    const fovAfter = await page.evaluate(() => window.__camera.fov());
    await page.screenshot({ path: join(dir, 'panel.png') });
    await page.keyboard.press('Escape');
    await settle(page);
    const closed = { input: await input(page), panel: await page.evaluate(() => document.querySelector('[data-settings]')?.getClientRects().length > 0) };

    await focus(page);
    const yaw1 = (await view(page)).look.yaw;
    await page.mouse.move(840, 360, { steps: 5 });
    await settle(page);
    const turnAfter = (await view(page)).look.yaw - yaw1;

    await reloadAndJoin(page);
    await doctor(page);
    const reloaded = { fov: await page.evaluate(() => window.__camera.fov()), stored: await page.evaluate(() => window.localStorage.getItem('retro-island.settings')) };

    const result = finish(dir, { feature: 'settings', url, ...health, fovBefore, turnAtDefault, hiddenAtOpen, gearExpanded, opened, labels, fovAfter, closed, turnAfter, reloaded, errors });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (fovBefore !== 75) fail(`default field of view is ${fovBefore}, expected 75`);
    if (Math.abs(turnAtDefault + 100 * LOOK_RATE) > 1e-9) fail(`100 px at sensitivity 1 turned ${turnAtDefault}, expected ${-100 * LOOK_RATE}`);
    if (!hiddenAtOpen) fail('settings were open before the gear button was pressed');
    if (gearExpanded !== 'true') fail(`the gear button reads aria-expanded=${gearExpanded} after Enter`);
    if (!same(opened.input, { mode: 'board' }) || opened.locked || opened.focused !== 'fov') fail(`Tab to the board's settings gave ${JSON.stringify(opened)}`);
    if (labels.fov !== '85' || labels.sensitivity !== '2.0') fail(`after ten steps each the labels read ${JSON.stringify(labels)}`);
    if (fovAfter !== 85) fail(`camera field of view is ${fovAfter}, expected 85`);
    if (!same(closed.input, { mode: 'explore', locked: false }) || closed.panel) fail(`Escape left ${JSON.stringify(closed)}`);
    if (Math.abs(turnAfter + 200 * LOOK_RATE * 2) > 1e-9) fail(`200 px at sensitivity 2 turned ${turnAfter}, expected ${-400 * LOOK_RATE}`);
    if (reloaded.fov !== 85) fail(`after reload the field of view is ${reloaded.fov}, stored ${reloaded.stored}`);
    return result;
  } finally {
    await browser.close();
  }
}

// Runs in the page. Mirrors src/board/focus.ts: the trap is the board, then the facilitator's command bar.
function describeFocus() {
  const roots = [document.querySelector('[data-board]'), document.querySelector('[data-command-bar]')].filter((r) => r !== null);
  const a = document.activeElement;
  const list = roots.flatMap((root) =>
    [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
    ),
  );
  const cs = getComputedStyle(a);
  return {
    tag: a.tagName.toLowerCase(),
    label: (a.getAttribute('aria-label') ?? a.textContent).trim().replace(/\s+/g, ' '),
    index: list.indexOf(a),
    total: list.length,
    inTrap: roots.some((r) => r.contains(a)),
    outlineStyle: cs.outlineStyle,
    outlineWidth: parseFloat(cs.outlineWidth),
  };
}

async function boardState(page) {
  return page.evaluate(() => {
    const board = document.querySelector('[data-board]');
    return {
      hidden: board.hidden,
      visible: board.getClientRects().length > 0,
      focusInBoard: board.contains(document.activeElement),
      focusOnCanvas: document.activeElement?.tagName === 'CANVAS',
    };
  });
}

function clockSeconds(text) {
  const m = /^(\d+):(\d\d)$/.exec(text.trim());
  if (!m) fail(`timer reads "${text}", not m:ss`);
  return Number(m[1]) * 60 + Number(m[2]);
}

async function holdW(page, ms) {
  const before = await page.evaluate(() => window.__player.position());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(ms);
  await page.keyboard.up('KeyW');
  await settle(page, 200);
  const after = await page.evaluate(() => window.__player.position());
  return { before, after, distance: planar(before, after) };
}

async function boardShell(url, dir) {
  const { browser, page, errors } = await openPage(url);
  try {
    const health = await doctor(page);
    await focus(page);
    const hud = await page.evaluate(() => ({
      phases: document.querySelectorAll('[data-hud] [data-phase]').length,
      current: [...document.querySelectorAll('[data-hud] [aria-current="step"]')].map((e) => e.getAttribute('data-phase')),
      hudTimer: document.querySelector('[data-hud] [data-timer]') !== null,
      timer: document.querySelector('[data-command-bar] [data-timer]')?.textContent.replace('Time left', '').trim() ?? null,
      goal: document.querySelector('[data-hud] [data-goal]')?.textContent ?? '',
    }));
    const closed = await boardState(page);

    await page.keyboard.press('Tab');
    await settle(page, 100);
    const opened = await boardState(page);
    const first = await page.evaluate(describeFocus);

    const cycle = [first];
    for (let i = 0; i < first.total; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(describeFocus);
      if (i === 0) await page.screenshot({ path: join(dir, 'focus.png') });
      if (f.index === first.index && f.inTrap) break;
      cycle.push(f);
    }
    await page.keyboard.press('Shift+Tab');
    const backFromFirst = await page.evaluate(describeFocus);
    await page.keyboard.press('Tab');

    for (let i = 0; i < first.total; i++) {
      const f = await page.evaluate(describeFocus);
      if (f.label === 'Start') break;
      await page.keyboard.press('Tab');
    }
    const startButton = await page.evaluate(describeFocus);
    await page.keyboard.press('Enter');
    await settle(page, 100);
    const barClock = async () => (await page.textContent('[data-command-bar] [data-timer]')).replace('Time left', '').trim();
    const t1 = await barClock();
    await page.waitForTimeout(2000);
    const t2 = await barClock();
    const afterStart = await page.evaluate(describeFocus);

    const walkWhileOpen = await holdW(page, 500);
    const beforeEscape = await page.evaluate(describeFocus);

    const openInput = await input(page);
    const openLocked = await locked(page);

    await page.keyboard.press('Escape');
    await settle(page, 100);
    const afterEscape = { ...(await boardState(page)), input: await input(page), prompt: await page.evaluate(() => document.querySelector('[data-explore-prompt]')?.textContent ?? null) };
    const walkUnlocked = await holdW(page, 500);
    await focus(page);
    const walkAfterClose = await holdW(page, 500);

    await page.keyboard.press('Tab');
    await settle(page, 100);
    const reopened = await boardState(page);
    const restored = await page.evaluate(describeFocus);

    // T50: settings wait behind the gear, so the phase panel takes most of the board body. T64: the command bar sits outside the board, which ends above its strip.
    const layout = await page.evaluate(() => {
      const w = (sel) => document.querySelector(sel)?.getBoundingClientRect().width ?? 0;
      return {
        settingsInBoard: document.querySelector('[data-board] [data-settings]') !== null,
        gear: document.querySelector('[data-board] [data-settings-toggle]') !== null,
        phase: w('.board-phase'),
        body: w('[data-board-body]'),
        barInBoard: document.querySelector('[data-board] [data-command-bar]') !== null,
        boardBottom: document.querySelector('.board-panel').getBoundingClientRect().bottom,
        stripTop: document.querySelector('[data-command-bar] [role="toolbar"]')?.getBoundingClientRect().top ?? null,
      };
    });
    layout.share = layout.phase / layout.body;
    // T50: a phase change scrolls the board back to the top. The bar no longer sits inside the board,
    // so context fits at 720 high; a short window makes the body overflow for this step.
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: viewport.width, height: 420 });
    await settle(page, 200);
    const scroll = { before: await page.locator('[data-board-body]').evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; }) };
    const advanced = await page.evaluate(() => window.__retro.dispatch({ type: 'phase/advance' }));
    await waitFor('the review phase', 15_000, () => page.evaluate(() => window.__retro.view()?.phase === 'review'));
    await settle(page, 200);
    scroll.after = await page.locator('[data-board-body]').evaluate((el) => el.scrollTop);
    scroll.advanced = advanced;
    await page.setViewportSize(viewport);
    await settle(page, 200);

    const overflow = await page.evaluate(() => {
      const board = document.querySelector('[data-board]');
      const panel = document.querySelector('.board-panel');
      return {
        documentScrollWidth: document.documentElement.scrollWidth,
        boardScrollWidth: board.scrollWidth,
        boardClientWidth: board.clientWidth,
        panelWidth: panel.getBoundingClientRect().width,
      };
    });
    await page.screenshot({ path: join(dir, 'board.png') });

    const result = finish(dir, {
      feature: 'board-shell',
      url,
      ...health,
      hud,
      closed,
      opened,
      cycle,
      backFromFirst,
      startButton,
      timer: { t1, t2, drop: clockSeconds(t1) - clockSeconds(t2) },
      afterStart,
      walkWhileOpen,
      openInput,
      openLocked,
      beforeEscape,
      afterEscape,
      walkUnlocked,
      walkAfterClose,
      reopened,
      restored,
      layout,
      scroll,
      overflow,
      errors,
    });

    if (hud.phases !== 7) fail(`HUD shows ${hud.phases} phase steps, expected 7 (the six trail phases and done)`);
    if (JSON.stringify(hud.current) !== '["context"]') fail(`current step is ${hud.current}, expected context`);
    // The verify page facilitates, so its one clock is the command bar's (T64), not the HUD's.
    if (hud.hudTimer || hud.timer === null) fail(`the facilitator's clock: HUD ${hud.hudTimer}, bar ${hud.timer}`);
    clockSeconds(hud.timer);
    if (hud.goal.trim() === '') fail('HUD goal line is empty');
    if (!closed.hidden || closed.visible) fail(`board is showing before Tab: ${JSON.stringify(closed)}`);
    if (opened.hidden || !opened.visible || !opened.focusInBoard) fail(`Tab did not open the board with focus inside: ${JSON.stringify(opened)}`);

    const reached = new Set(cycle.map((f) => f.index));
    if (reached.size !== first.total) fail(`Tab reached ${reached.size} of ${first.total} board and bar controls: ${cycle.map((f) => f.label).join(', ')}`);
    const strayed = cycle.filter((f) => !f.inTrap || f.index === -1);
    if (strayed.length) fail(`focus left the board and the command bar: ${JSON.stringify(strayed)}`);
    const ringless = cycle.filter((f) => f.outlineStyle === 'none' || f.outlineWidth < 2);
    if (ringless.length) fail(`controls without a visible focus ring: ${JSON.stringify(ringless)}`);
    if (backFromFirst.index !== first.total - 1) fail(`Shift+Tab from the first control went to index ${backFromFirst.index}, expected the last`);

    if (startButton.label !== 'Start') fail(`never reached the timer Start button: ${JSON.stringify(startButton)}`);
    const drop = clockSeconds(t1) - clockSeconds(t2);
    if (drop < 1 || drop > 3) fail(`timer went from ${t1} to ${t2} in 2 s, a drop of ${drop}`);
    if (afterStart.label !== 'Pause') fail(`timer button reads "${afterStart.label}" after starting, expected Pause`);

    if (walkWhileOpen.distance > 0.01) fail(`player moved ${walkWhileOpen.distance.toFixed(3)} with the board open`);
    if (JSON.stringify(openInput) !== '{"mode":"board"}' || openLocked) fail(`the open board left input ${JSON.stringify(openInput)}, pointer locked ${openLocked}`);
    if (!afterEscape.hidden || !afterEscape.focusOnCanvas) fail(`Escape did not close to the canvas: ${JSON.stringify(afterEscape)}`);
    if (JSON.stringify(afterEscape.input) !== '{"mode":"explore","locked":false}' || afterEscape.prompt !== 'Click to explore') fail(`closing the board left ${JSON.stringify(afterEscape)}`);
    if (walkUnlocked.distance > 0.01) fail(`player moved ${walkUnlocked.distance.toFixed(3)} after closing, before the click that locks`);
    if (walkAfterClose.distance < 2) fail(`player moved only ${walkAfterClose.distance.toFixed(2)} after the board closed`);
    if (!reopened.visible || restored.label !== beforeEscape.label || restored.index !== beforeEscape.index) {
      fail(`reopening focused ${JSON.stringify(restored)}, expected ${JSON.stringify(beforeEscape)}`);
    }

    if (layout.settingsInBoard || !layout.gear) fail(`settings show in the board without the gear: ${JSON.stringify(layout)}`);
    if (layout.share < 0.6) fail(`the phase panel takes ${(layout.share * 100).toFixed(0)}% of the board body: ${JSON.stringify(layout)}`);
    if (layout.barInBoard || layout.stripTop === null || layout.boardBottom > layout.stripTop + 0.5) fail(`the board and the command bar overlap: ${JSON.stringify(layout)}`);
    if (scroll.advanced !== null || scroll.before <= 0 || scroll.after !== 0) fail(`the board did not scroll to the top on a phase change: ${JSON.stringify(scroll)}`);
    if (overflow.documentScrollWidth > VIEWPORT.width) fail(`page is ${overflow.documentScrollWidth} px wide at ${VIEWPORT.width}`);
    if (overflow.boardScrollWidth > overflow.boardClientWidth) fail(`board scrolls sideways: ${JSON.stringify(overflow)}`);
    return result;
  } finally {
    await browser.close();
  }
}

const GATHER_COLUMNS = ['well', 'improve', 'ask'];
// Mirrors COLUMN_INFO in src/board/phases.ts.
const COLUMN_RGB = { well: [0x1a, 0x7a, 0x42], improve: [0xc9, 0x3f, 0x27], ask: [0x24, 0x59, 0xb8] };

// A board screenshot covers the island, so the sky and ground checks do not apply.
// Each column's colour on screen is what proves the board rendered.
async function boardShot(page, path, label) {
  await page.locator('[data-gather]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const png = PNG.sync.read(await page.screenshot({ path }));
  const counts = { well: 0, improve: 0, ask: 0 };
  for (let i = 0; i < png.data.length; i += 8) {
    const rgb = [png.data[i], png.data[i + 1], png.data[i + 2]];
    for (const col of GATHER_COLUMNS) if (near(rgb, COLUMN_RGB[col], 6)) counts[col]++;
  }
  for (const col of GATHER_COLUMNS) if (counts[col] < 200) fail(`${label}: the ${col} column colour shows in only ${counts[col]} samples`);
  return counts;
}

async function gatherDom(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-gather]');
    if (!root) return null;
    const cols = {};
    for (const col of root.querySelectorAll('[data-gather-column]')) {
      cols[col.getAttribute('data-gather-column')] = {
        faceDown: col.querySelectorAll('[data-face-down]').length,
        faceDownLabel: col.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null,
        revealed: [...col.querySelectorAll('[data-card-revealed]')].map((c) => c.innerText),
        own: [...col.querySelectorAll('[data-card-own]')].map((c) => c.innerText),
      };
    }
    const actions = [...root.querySelectorAll('[data-card-action]')];
    return {
      cols,
      text: root.innerText,
      html: document.body.innerHTML,
      strayActions: actions.filter((a) => !a.closest('[data-card-own]')).length,
      ownActions: actions.length,
      ownCards: root.querySelectorAll('[data-card-own]').length,
      statuses: [...root.querySelectorAll('[data-card-status]')].map((s) => s.textContent),
    };
  });
}

// Mirrors PALETTE in src/net/protocol.ts, in preset order, with the swatch names the join screen uses.
const PALETTE = [
  ['#F9E08B', 'butter'], ['#F7B6C8', 'pink'], ['#A8E6C4', 'mint'], ['#C9B8F0', 'lavender'],
  ['#FBC49A', 'peach'], ['#A9D8F5', 'sky'], ['#F4A6A6', 'coral'], ['#B9E3A0', 'lime'],
  ['#FFD6A5', 'apricot'], ['#BDE0FE', 'baby blue'], ['#E4C1F9', 'lilac'], ['#FFC8DD', 'bubblegum'],
  ['#CDEAC0', 'sage'], ['#FDE2E4', 'blush'], ['#A0E7E5', 'aqua'], ['#D7C4A3', 'sand'],
];
const colourOf = (name) => PALETTE.find(([, n]) => n === name)[0];
const DO_DIR = join(ROOT, '.wrangler/state/v3/do/retro-island-room-RetroRoom');
// dev-all.mjs reads the same variable: `node` runs the Node room server, which keeps one JSON file per room.
const NODE_HOST = process.env.ROOM_HOST_KIND === 'node';
const NODE_ROOMS_DIR = join(ROOT, '.wrangler/node-rooms');
const sql = (file, query) => execFileSync('sqlite3', [file, query], { encoding: 'utf8' }).trim();

/** Rows in a Durable Object's key-value table, or 1 for a Node host's room file. deleteAll drops the table, which counts as zero. */
function kvRows(file) {
  if (!existsSync(file)) return 0;
  if (NODE_HOST) return 1;
  if (sql(file, "SELECT count(*) FROM sqlite_master WHERE name = '_cf_KV'") === '0') return 0;
  return Number(sql(file, 'SELECT count(*) FROM _cf_KV'));
}

function roomFile(playerId) {
  if (NODE_HOST) {
    const held = readdirSync(NODE_ROOMS_DIR).filter((f) => f.endsWith('.json') && readFileSync(join(NODE_ROOMS_DIR, f), 'utf8').includes(playerId));
    if (held.length !== 1) fail(`found ${held.length} room files holding player ${playerId}`);
    return join(NODE_ROOMS_DIR, held[0]);
  }
  const hits = readdirSync(DO_DIR)
    .filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite')
    .filter((f) => {
      try {
        return sql(join(DO_DIR, f), `SELECT count(*) FROM _cf_KV WHERE key = 'room' AND instr(value, CAST('${playerId}' AS BLOB)) > 0`) !== '0';
      } catch {
        return false;
      }
    });
  if (hits.length !== 1) fail(`found ${hits.length} room records holding player ${playerId}`);
  return join(DO_DIR, hits[0]);
}

function rawJoin(roomPort, roomId, i) {
  const token = randomBytes(16).toString('base64url');
  const received = [];
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${roomPort}/parties/retro-room/${roomId}`);
    const timer = setTimeout(() => rej(new Error(`raw socket ${i} got no welcome in 20 s`)), 20_000);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', token, name: `Raw ${i + 1}`, initials: `R${i + 1}`, colour: PALETTE[i][0] }));
    ws.onmessage = (e) => {
      const raw = String(e.data);
      received.push({ at: Date.now(), raw, msg: JSON.parse(raw) });
      const { type } = received.at(-1).msg;
      if (type === 'welcome' || type === 'refused') clearTimeout(timer);
      if (type === 'welcome') res({ ws, token, id: received.at(-1).msg.you, received });
      if (type === 'refused') rej(new Error(`raw socket ${i} refused: ${raw}`));
    };
  });
}

async function reflections(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const marker = (k, n) => `q${k}${n}${tag}`;
  /** Every card ever written, in add order: { k, n, column, text, alive, batch }. */
  const cards = [];
  const shots = {};
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    const colours = await checkColours(a, ids, names);
    for (const [p, mood] of [[b, 1], [c, 3]]) await accepted(p, { type: 'mood/log', mood }, 'mood');

    for (const [k, p] of Object.entries(pages)) await openBoard(p, K(k));
    await barAdvance(a);
    await viewWhere(a, 'review in A', (v) => v.phase === 'review');
    await barAdvance(a);
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `gather in ${K(k)}`, (v) => v.phase === 'gather');
      await p.locator('[data-gather]').waitFor({ timeout: 5_000 });
    }

    const composer = (p, column) => p.locator(`[data-gather-column="${column}"] [data-composer="${column}"]`);
    const ownCount = async (p) => (await retroView(p)).myCards.length;
    const before = await ownCount(a);
    await composer(a, 'well').click();
    const typingInput = await input(a);
    if (typingInput.mode !== 'typing' || typingInput.from !== 'board') fail(`a focused composer left the input in ${JSON.stringify(typingInput)}`);
    await a.keyboard.press('Enter');
    await a.keyboard.type('   ');
    await a.keyboard.press('Enter');
    await settle(a, 300);
    if ((await ownCount(a)) !== before) fail('an empty or blank composer added a card on Enter');
    await composer(a, 'well').fill('');
    await a.keyboard.type('x'.repeat(150));
    const limit = {
      length: (await composer(a, 'well').inputValue()).length,
      remaining: (await a.locator('[data-gather-column="well"] [data-card-remaining]').textContent()).trim(),
    };
    if (limit.length !== 140 || limit.remaining !== '0 left') fail(`the composer took 150 characters as ${JSON.stringify(limit)}`);
    await composer(a, 'well').fill('');

    const compose = async (k, n, column, phrase) => {
      const p = pages[k];
      const text = `${marker(k, n)} ${phrase}`;
      await composer(p, column).click();
      const lines = text.split('\n');
      for (const [i, line] of lines.entries()) {
        await p.keyboard.type(line);
        if (i < lines.length - 1) await p.keyboard.press('Shift+Enter');
      }
      await p.keyboard.press('Enter');
      await viewWhere(p, `${K(k)}'s "${text}" accepted`, (v) => v.myCards.some((m) => m.text === text));
      const left = await composer(p, column).inputValue();
      if (left !== '') fail(`${K(k)}'s ${column} composer kept "${left}" after Enter`);
      const card = { k, n, column, text, marker: marker(k, n), alive: true, batch: null };
      cards.push(card);
      return card;
    };
    await compose('a', 1, 'well', 'pairing on the hard bits');
    await compose('b', 1, 'well', 'releases felt calm');
    await compose('c', 1, 'improve', 'too many meetings');
    await compose('a', 2, 'improve', 'reviews waited\nfor days');
    await compose('b', 2, 'ask', 'who owns the budget');
    await compose('c', 2, 'ask', 'when is the next demo');
    await compose('b', 3, 'improve', 'flaky builds');
    await compose('c', 3, 'well', 'good docs');

    const live = () => cards.filter((x) => x.alive);
    const faceDownFor = (k, col) => live().filter((x) => x.k !== k && x.column === col && x.batch === null).length;
    const checkPending = async (stage, status) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        const dom = (await waitFor(`${K(k)} face-down counts ${stage}`, PENDING_STEP_WAIT_MS, async () => {
          const d = await gatherDom(p);
          return d && GATHER_COLUMNS.every((col) => d.cols[col]?.faceDown === faceDownFor(k, col)) ? d : null;
        })).value;
        // A revealed card is nobody's own until reveal-authors, which this feature never runs (T81).
        const mine = live().filter((x) => x.k === k && x.batch === null);
        for (const x of cards) {
          const shown = dom.html.includes(x.marker);
          const expected = x.alive && (x.k === k || x.batch !== null);
          if (shown !== expected) fail(`${stage}: ${K(k)} ${shown ? 'shows' : 'lacks'} ${K(x.k)}'s card ${x.marker}`);
        }
        if (dom.strayActions !== 0) fail(`${stage}: ${K(k)} has ${dom.strayActions} edit or delete controls outside its own cards`);
        if (dom.ownCards !== mine.length || dom.ownActions !== 2 * mine.length) fail(`${stage}: ${K(k)} has ${dom.ownCards} own cards and ${dom.ownActions} controls for ${mine.length} cards`);
        if (dom.statuses.length !== mine.length || dom.statuses.some((s) => s !== status)) fail(`${stage}: ${K(k)} draft status lines read ${JSON.stringify(dom.statuses)}`);
        for (const col of GATHER_COLUMNS) {
          const n = faceDownFor(k, col);
          const label = dom.cols[col].faceDownLabel;
          if (n > 0 && label !== `${n} face-down ${n === 1 ? 'card' : 'cards'}`) fail(`${stage}: ${K(k)} ${col} tiles are labelled "${label}"`);
        }
        out[k] = Object.fromEntries(GATHER_COLUMNS.map((col) => [col, dom.cols[col].faceDown]));
      }
      return out;
    };
    const pendingBefore = await checkPending('before reveal', 'Face down until the reveal');
    for (const [k, p] of Object.entries(pages)) shots[`${k}-before`] = await boardShot(p, join(dir, `${k}-before.png`), `${K(k)} before reveal`);

    const b2 = cards.find((x) => x.k === 'b' && x.n === 2);
    const b2Card = b.locator('[data-card-own]', { hasText: b2.marker });
    await b2Card.locator('[data-card-action="edit"]').click();
    await b.locator('[data-card-editor]').waitFor({ timeout: 5_000 });
    const editingInput = await input(b);
    await b.keyboard.press('Escape');
    await waitFor('the editor gone after Escape', 5_000, async () => (await b.locator('[data-card-editor]').count()) === 0);
    const afterEscape = { input: await input(b), boardOpen: await b.locator('[data-board]').evaluate((el) => !el.hidden) };
    if (editingInput.mode !== 'typing' || afterEscape.input.mode !== 'board' || !afterEscape.boardOpen) {
      fail(`Escape in the editor did not leave just the field: editing ${JSON.stringify(editingInput)}, after ${JSON.stringify(afterEscape)}`);
    }
    await b2Card.locator('[data-card-action="edit"]').click();
    const edited = `${marker('b', 5)} who owns the cloud budget`;
    await b.locator('[data-card-editor]').fill(edited);
    await b.keyboard.press('Enter');
    await viewWhere(b, "B's edit accepted", (v) => v.myCards.some((m) => m.text === edited) && !v.myCards.some((m) => m.text === b2.text));
    b2.alive = false;
    cards.splice(cards.indexOf(b2) + 1, 0, { ...b2, n: 5, text: edited, marker: marker('b', 5), alive: true, editOf: b2.marker });

    const c3 = cards.find((x) => x.k === 'c' && x.n === 3);
    await c.locator('[data-card-own]', { hasText: c3.marker }).locator('[data-card-action="delete"]').click();
    await viewWhere(c, "C's delete accepted", (v) => !v.myCards.some((m) => m.text === c3.text));
    c3.alive = false;
    const reloadedC = (await reloadAsSame(c, 'C', ids.c)).myCards.map((m) => m.text).sort();
    const expectedC = live().filter((x) => x.k === 'c').map((x) => x.text).sort();
    if (JSON.stringify(reloadedC) !== JSON.stringify(expectedC)) fail(`C's cards after the reload: ${JSON.stringify(reloadedC)}`);
    await openBoard(c, 'C');
    await c.locator('[data-gather]').waitFor({ timeout: 5_000 });
    const pendingAfterEdit = await checkPending('after the edit and the delete', 'Face down until the reveal');

    const addOrder = live().map((x) => x.text);
    await barReveal(a);
    for (const x of live()) x.batch = 1;
    const reveal1 = {};
    for (const [k, p] of Object.entries(pages)) {
      reveal1[k] = (await viewWhere(p, `the first batch in ${K(k)}`, (v) => v.cards.length === addOrder.length && v.batches === 1)).cards;
    }
    const order = (cs) => cs.map((x) => `${x.id} ${x.text}`).join('|');
    if (order(reveal1.a) !== order(reveal1.b) || order(reveal1.a) !== order(reveal1.c)) fail('the three clients hold the revealed cards in different orders');
    const revealOrder = reveal1.a.map((x) => x.text);
    if ([...revealOrder].sort().join('|') !== [...addOrder].sort().join('|')) fail(`the first batch holds ${JSON.stringify(revealOrder)}, expected ${JSON.stringify(addOrder)}`);
    await checkPending('after the first reveal', 'Waiting for the next reveal');
    for (const [k, p] of Object.entries(pages)) {
      const dom = await gatherDom(p);
      for (const col of GATHER_COLUMNS) {
        const want = reveal1.a.filter((x) => x.column === col).map((x) => x.text.slice(0, 9));
        const got = dom.cols[col].revealed.map((t) => t.slice(0, 9));
        if (got.join() !== want.join()) fail(`${K(k)}'s ${col} column shows ${JSON.stringify(got)}, not the view order ${JSON.stringify(want)}`);
      }
      const named = ['Ana', 'Ben', 'Cyd', 'Yours'].filter((n) => new RegExp(`\\b${n}\\b`).test(dom.text));
      if (named.length) fail(`${K(k)}'s gather panel names ${named.join(', ')}`);
      shots[`${k}-reveal1`] = await boardShot(p, join(dir, `${k}-reveal1.png`), `${K(k)} after the first reveal`);
    }

    const revealedCount = () => live().filter((x) => x.batch !== null).length;
    const sameDom = { gather: await sameCardDom(pages, '[data-card-revealed]', revealedCount(), 'in gather') };
    const locked = reveal1.a.find((x) => x.text.startsWith(marker('b', 1)));
    const refusals = {};
    for (const [k, p] of [['writer', b], ['other', c]]) {
      for (const event of [{ type: 'card/edit', card: { kind: 'revealed', id: locked.id }, text: 'x' }, { type: 'card/delete', card: { kind: 'revealed', id: locked.id } }]) {
        const r = await retroDispatch(p, event);
        if (r?.code !== 'card-locked') fail(`${event.type} of a revealed card by its ${k} gave ${JSON.stringify(r)}, expected card-locked`);
        refusals[`${k} ${event.type}`] = r.code;
      }
    }

    const late = await compose('b', 6, 'ask', 'can we pair on the late bugs');
    const lateStatus = (await b.locator('[data-card-draft]', { hasText: late.marker }).locator('[data-card-status]').textContent()).trim();
    if (lateStatus !== 'Waiting for the next reveal') fail(`B's late card says "${lateStatus}"`);
    await checkPending('with a late card', 'Waiting for the next reveal');
    await barReveal(a, { force: true });
    late.batch = 2;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `the second batch in ${K(k)}`, (v) => v.batches === 2 && v.cards.some((x) => x.text === late.text));
    await checkPending('after the second reveal', 'Waiting for the next reveal');
    for (const [k, p] of Object.entries(pages)) shots[`${k}-reveal2`] = await boardShot(p, join(dir, `${k}-reveal2.png`), `${K(k)} after the second reveal`);

    await b.setViewportSize({ width: 390, height: 844 });
    await settle(b, 300);
    const narrow = await b.$$eval('[data-gather-column]', (els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { column: el.getAttribute('data-gather-column'), x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width) };
    }));
    await b.screenshot({ path: join(dir, 'b-narrow.png') });
    const stacked = narrow.every((r, i) => i === 0 || (Math.abs(r.x - narrow[0].x) <= 2 && r.y > narrow[i - 1].y));
    if (!stacked) fail(`the columns do not stack at 390 px: ${JSON.stringify(narrow)}`);
    await b.setViewportSize(VIEWPORT);

    // The same cards on the cluster and vote boards: every page must draw each one alike.
    await accepted(a, { type: 'phase/advance' }, 'A');
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `cluster in ${K(k)}`, (v) => v.phase === 'cluster');
      await p.locator('[data-cluster]').waitFor({ timeout: 5_000 });
    }
    sameDom.cluster = await sameCardDom(pages, '[data-cluster] [data-card]', revealedCount(), 'in cluster');
    const grouped = (await retroView(a)).cards.slice(0, 2);
    await accepted(a, { type: 'theme/create', name: 'Flow', cards: grouped.map((x) => x.id) }, 'A');
    await viewWhere(a, 'a theme in A', (v) => v.themes.length === 1);
    await accepted(a, { type: 'phase/advance' }, 'A');
    const theme = (await viewWhere(a, 'vote in A', (v) => v.phase === 'vote')).themes[0].id;
    await accepted(b, { type: 'vote/cast', theme }, 'B');
    await accepted(a, { type: 'voting/close' }, 'A');
    await accepted(a, { type: 'topic/start', theme }, 'A');
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `a topic running in ${K(k)}`, (v) => v.topic?.theme === theme);
    sameDom.vote = await sameCardDom(pages, '[data-topic-card]', grouped.length, 'in vote');

    const playerIds = new Set(Object.values(ids));
    for (const k of ['a', 'b', 'c']) for (const v of viewsIn(frames[k].received)) for (const p of v.players) playerIds.add(p.id);
    const leaks = [];
    const counted = { viewFrames: 0, cardEntries: 0, markerHits: 0 };
    for (const k of ['a', 'b', 'c']) {
      const ownMood = k === 'b' ? 1 : k === 'c' ? 3 : null;
      for (const f of frames[k].received) {
        for (const leak of cardLeaks(f, playerIds)) leaks.push(`${k}: ${leak}`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        for (const x of cards) {
          if (x.k === k || !f.raw.includes(x.marker)) continue;
          counted.markerHits++;
          if (!v || !v.cards.some((card) => card.text.includes(x.marker))) leaks.push(`${k}: ${x.marker} before its reveal`);
        }
        if (!v) continue;
        counted.viewFrames++;
        counted.cardEntries += v.cards.length + v.myCards.length;
        if (v.mood.mine !== null && v.mood.mine !== ownMood) leaks.push(`${k}: mood.mine ${v.mood.mine}`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = {
      roomId: links.roomId,
      colours,
      reloadedC,
      limit,
      pendingBefore,
      pendingAfterEdit,
      edit: { from: b2.text, to: edited, editingInput, afterEscape },
      deleted: c3.text,
      addOrder,
      revealOrder,
      shuffled: revealOrder.join('|') !== addOrder.join('|'),
      late: { text: late.text, status: lateStatus },
      sameDom,
      refusals,
      narrow,
      colourSamples: shots,
      frameChecks: { ...counted, framesReceived: { a: frames.a.received.length, b: frames.b.received.length, c: frames.c.received.length } },
    };
    const result = { feature: 'reflections', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, cards, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

/**
 * The D5 checks over one viewer's raw frames: no secret (player tokens, facilitator tokens and
 * their SHA-256), no author field, no card entry carrying any player ID, no other player's card
 * text outside a view that lists it as revealed, and no mood value but the viewer's own.
 */
function frameLeaks(label, frames, { secrets, playerIds, othersTexts, ownMoods }) {
  const leaks = [];
  let cards = 0;
  let textHits = 0;
  for (const f of frames) {
    for (const s of secrets) if (f.raw.includes(s)) leaks.push(`${label}: a secret (${s.slice(0, 6)}...)`);
    if (/"author"\s*:/.test(f.raw)) leaks.push(`${label}: author field`);
    const v = f.msg?.type === 'view' ? f.msg.view : null;
    for (const text of othersTexts) {
      if (!f.raw.includes(text)) continue;
      textHits++;
      if (!v?.cards.some((c) => c.text === text)) leaks.push(`${label}: "${text.slice(0, 12)}..." before its reveal`);
    }
    if (!v) continue;
    for (const card of [...v.cards, ...v.myCards]) {
      cards++;
      if (playerIds.some((id) => JSON.stringify(card).includes(id))) leaks.push(`${label}: card carries a player id`);
    }
    const m = v.mood;
    if (m.mine !== null && !ownMoods.includes(m.mine)) leaks.push(`${label}: mood.mine ${m.mine}, logged only ${ownMoods}`);
    const keys = Object.keys(m).sort().join();
    if (keys !== (m.kind === 'open' ? 'kind,logged,mine' : 'histogram,kind,mine')) leaks.push(`${label}: ${m.kind} mood carries ${keys}`);
  }
  return { leaks: [...new Set(leaks)], cards, textHits };
}


async function lifecycle(url, dir, ctl) {
  if (!ctl) fail('lifecycle restarts the stack it launched, so it has no --url mode');
  const browser = await launchBrowser();
  const errors = {};
  const frames = {};
  const pages = {};
  const result = { feature: 'lifecycle' };
  const secrets = new Set();
  const playerIds = new Set();
  const open = async (key, target) => {
    const ctx = await newContext(browser, target);
    const page = await ctx.newPage();
    errors[key] = [];
    watchErrors(page, errors[key]);
    frames[key] = recordRaw(page);
    pages[key] = page;
    if (target) await page.goto(target);
    return page;
  };
  const shot = (page, name) => page.screenshot({ path: join(dir, name) });
  const remember = async (page) => {
    for (const t of await storedTokens(page)) secrets.add(t);
    const you = await page.evaluate(() => window.__room?.you() ?? null);
    if (you) playerIds.add(you);
  };
  const closedScreen = (page, who) => page.locator('[data-closed-screen]').waitFor({ timeout: 20_000 }).catch(() => fail(`${who} shows no closed screen`));

  try {
    const links = await createRoom(await newContext(browser, url), url);
    secrets.add(links.token);
    secrets.add(createHash('sha256').update(links.token).digest('hex'));
    const a = await open('a', null);
    await openFacilitatorLink(a, links);
    await joinIsland(a, 'Ana', 'coral');
    const b = await open('b', links.playerLink);
    await joinIsland(b, 'Ben', 'sky');
    for (const p of [a, b]) {
      await viewWhere(p, 'a first view', () => true);
      await remember(p);
    }
    await viewWhere(a, 'A facilitating', (v) => v.you.isFacilitator);
    const ids = { a: await a.evaluate(() => window.__room.you()), b: await b.evaluate(() => window.__room.you()) };
    const moods = { a: 1, b: 3 };
    await accepted(a, { type: 'mood/log', mood: moods.a }, 'A');
    await accepted(b, { type: 'mood/log', mood: moods.b }, 'B');
    await viewWhere(a, 'two moods logged in A', (v) => v.mood.logged === 2);
    await accepted(a, { type: 'phase/advance' }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    await viewWhere(b, 'gather in B', (v) => v.phase === 'gather');
    const texts = ['Ben one: pairing on flaky tests helped', 'Ben two: reviews waited too long', 'Ana one: who owns the staging budget?'];
    const textsBy = { a: texts.slice(2), b: texts.slice(0, 2) };
    await accepted(b, { type: 'card/add', column: 'well', text: texts[0] }, 'B');
    await accepted(b, { type: 'card/add', column: 'improve', text: texts[1] }, 'B');
    await accepted(a, { type: 'card/add', column: 'ask', text: texts[2] }, 'A');
    const rosterBefore = (await viewWhere(a, '2 players in A', (v) => v.players.length === 2)).players.map((p) => p.id).sort();

    const bFramesBefore = frames.b.received.length;
    await b.reload();
    await b.waitForSelector('canvas', { timeout: 15_000 });
    if (await b.getByLabel('Your name').count()) fail('the join screen showed again after a refresh');
    const bAfter = await viewWhere(b, "B's view after the refresh", (v) => v.myCards.length === 2);
    const afterRefresh = {
      you: await b.evaluate(() => window.__room.you()),
      myCards: bAfter.myCards.map((c) => c.text).sort(),
      welcome: frames.b.received.slice(bFramesBefore).find((f) => f.msg?.type === 'welcome')?.msg ?? null,
      position: (await waitFor("B's body after the refresh", 10_000, () => b.evaluate(() => window.__player?.position() ?? null))).value,
    };
    afterRefresh.mood = bAfter.mood;
    afterRefresh.othersCardShown = await b.evaluate((t) => document.body.innerHTML.includes(t), texts[2]);
    if (afterRefresh.you !== ids.b) fail(`B came back as ${afterRefresh.you}, not ${ids.b}`);
    if (bAfter.mood.mine !== moods.b) fail(`B's mood after the refresh: ${JSON.stringify(bAfter.mood)}`);
    if (bAfter.cards.length !== 0 || afterRefresh.othersCardShown) fail("B sees A's unrevealed card after the refresh");
    if (JSON.stringify(afterRefresh.myCards) !== JSON.stringify(texts.slice(0, 2).sort())) fail(`B's cards after the refresh: ${afterRefresh.myCards}`);
    const meadow = STOPS[PHASE_STOP.gather];
    if (afterRefresh.welcome?.spawn?.x !== meadow.x || afterRefresh.welcome?.spawn?.z !== meadow.z) fail(`welcome after the refresh spawned at ${JSON.stringify(afterRefresh.welcome?.spawn)}`);
    afterRefresh.fromStop = Math.hypot(afterRefresh.position[0] - meadow.x, afterRefresh.position[2] - meadow.z);
    if (afterRefresh.fromStop > meadow.r) fail(`B stands ${afterRefresh.fromStop.toFixed(1)} from the meadow after the refresh`);
    await settle(a, 500);
    const rosterAfter = (await retroView(a)).players.map((p) => p.id).sort();
    if (JSON.stringify(rosterAfter) !== JSON.stringify(rosterBefore)) fail(`A's roster went from ${rosterBefore} to ${rosterAfter}`);
    await shot(b, 'b-after-refresh.png');

    await accepted(a, { type: 'cards/reveal', force: true }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    const revealed = (await viewWhere(a, 'three revealed cards in A', (v) => v.cards.length === 3)).cards;
    await accepted(a, { type: 'theme/create', name: 'Review flow', cards: [revealed[0].id, revealed[1].id] }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    const themeId = (await viewWhere(b, 'vote with a theme in B', (v) => v.phase === 'vote' && v.themes.length === 1)).themes[0].id;
    await accepted(b, { type: 'vote/cast', theme: themeId }, 'B');
    await accepted(b, { type: 'vote/cast', theme: themeId }, 'B');
    await b.reload();
    await b.waitForSelector('canvas', { timeout: 15_000 });
    const pebbles = (await viewWhere(b, 'B voting after a second refresh', (v) => v.phase === 'vote' && v.votes.mine.length === 2)).you.pebblesLeft;
    if (pebbles !== 1) fail(`B has ${pebbles} pebbles left after a refresh, expected 1`);
    result.refresh = { ids, rosterBefore, rosterAfter, ...afterRefresh, pebblesLeftAfterRefresh: pebbles };

    const file = roomFile(ids.b);
    const rowsBeforeRestart = kvRows(file);
    if (rowsBeforeRestart < 1) fail('the room record is not in Durable Object storage');
    const restartAt = Date.now();
    const restartWindow = Object.fromEntries(Object.entries(errors).map(([k, e]) => [k, [e.length, Infinity]]));
    await ctl.relaunch({ ports: ctl.stack.ports });
    const bBack = await waitFor('B reconnected with its state after the restart', 90_000, async () => {
      const v = await retroView(b).catch(() => null);
      const you = await b.evaluate(() => window.__room?.you() ?? null).catch(() => null);
      return v && you === ids.b && v.phase === 'vote' && v.votes.mine.length === 2 && v.cards.length === 3 ? v : null;
    });
    await viewWhere(a, 'A facilitating after the restart', (v) => v.you.isFacilitator && v.phase === 'vote');
    await waitBar(a, 'A', true);
    for (const [k, e] of Object.entries(errors)) if (restartWindow[k]) restartWindow[k][1] = e.length;
    result.restart = {
      rowsBeforeRestart,
      rowsAfterRestart: kvRows(file),
      reconnectMs: bBack.at - restartAt,
      cards: bBack.value.cards.map((c) => c.text).sort(),
      players: bBack.value.players.map((p) => [p.id, p.present]),
    };
    if (JSON.stringify(result.restart.cards) !== JSON.stringify([...texts].sort())) fail(`cards after the restart: ${result.restart.cards}`);
    if (result.restart.rowsAfterRestart < 1) fail('storage is empty after the restart');
    await shot(b, 'b-after-restart.png');

    await barClick(a, 'closeRoom');
    await barConfirm(a, 'closeRoom');
    await closedScreen(a, 'A');
    await closedScreen(b, 'B');
    await shot(a, 'a-closed.png');
    const forgotten = {};
    for (const [k, p] of [['a', a], ['b', b]]) {
      forgotten[k] = await p.evaluate((roomId) => ({
        player: localStorage.getItem(`retro-island:player:${roomId}`),
        fac: sessionStorage.getItem(`retro-island:fac:${roomId}`),
      }), links.roomId);
      if (forgotten[k].player !== null || forgotten[k].fac !== null) fail(`${k.toUpperCase()} still stores ${JSON.stringify(forgotten[k])}`);
    }
    const rowsAfterClose = kvRows(file);
    // A link alone cannot tell a closed room from a live one, so the visitor sees the join screen first.
    const d = await open('d', links.playerLink);
    await submitJoin(d, 'Dee', 'lime');
    await closedScreen(d, 'a new visitor to the player link');
    const dRefused = (await waitFor('room-closed in D', 10_000, () => frames.d.received.find((f) => f.msg?.type === 'refused'))).value.msg;
    const f = await open('f', links.facLink);
    await submitJoin(f, 'Fox', 'lime');
    await closedScreen(f, 'a new visitor to the facilitator link');
    await shot(d, 'd-closed.png');
    const rowsAfterVisits = kvRows(file);
    result.close = { rowsAfterClose, rowsAfterVisits, forgotten, dRefused };
    if (dRefused.reason !== 'room-closed') fail(`D was refused ${JSON.stringify(dRefused)}`);
    if (rowsAfterClose !== 0 || rowsAfterVisits !== 0) fail(`storage holds ${rowsAfterClose} rows after close, ${rowsAfterVisits} after the link was reopened`);
    if (await d.locator('canvas').count()) fail('a closed room drew the island');

    const full = await createRoom(await newContext(browser, url), url);
    secrets.add(full.token);
    const raws = [];
    for (let i = 0; i < 16; i++) raws.push(await rawJoin(ctl.stack.roomPort, full.roomId, i));
    for (const r of raws) {
      secrets.add(r.token);
      playerIds.add(r.id);
    }
    const late = await open('late', full.playerLink);
    await submitJoin(late, 'Late', 'coral');
    await late.getByRole('alert').filter({ hasText: 'This room is full. All 16 places are taken.' }).waitFor({ timeout: 10_000 });
    const lateRefused = frames.late.received.find((x) => x.msg?.type === 'refused')?.msg;
    if (lateRefused?.reason !== 'room-full') fail(`the 17th join got ${JSON.stringify(lateRefused)}`);
    await shot(late, 'late-room-full.png');
    for (const r of raws) r.ws.close();

    const dup = await createRoom(await newContext(browser, url), url);
    secrets.add(dup.token);
    const fay = await open('fay', dup.playerLink);
    await joinIsland(fay, 'Fay', 'coral');
    await viewWhere(fay, 'a first view in Fay', () => true);
    await remember(fay);
    const gus = await open('gus', dup.playerLink);
    await submitJoin(gus, 'Gus', 'coral');
    await gus.getByRole('alert').filter({ hasText: 'That colour was just taken.' }).waitFor({ timeout: 10_000 });
    const colourRefused = frames.gus.received.find((x) => x.msg?.type === 'refused')?.msg;
    const expectedFree = PALETTE.map(([c]) => c).filter((c) => c !== colourOf('coral'));
    if (colourRefused?.reason !== 'colour-taken' || JSON.stringify(colourRefused.free) !== JSON.stringify(expectedFree)) {
      fail(`a duplicate colour got ${JSON.stringify(colourRefused)}`);
    }
    if (!(await gus.getByRole('radio', { name: 'coral', exact: true }).isDisabled())) fail('the taken swatch is still offered');
    await shot(gus, 'gus-colour-taken.png');
    await gus.getByRole('radio', { name: 'sky', exact: true }).check();
    await gus.getByRole('button', { name: 'Join' }).click();
    await gus.waitForSelector('canvas', { timeout: 15_000 });
    await viewWhere(gus, 'Gus admitted in sky', (v) => v.players.find((p) => p.id === v.you.id)?.colour === colourOf('sky'));
    await remember(gus);
    result.limits = { rawSockets: raws.length, lateRefused, colourRefused };

    // Earlier pages would keep reconnecting to the stopped stack and rendering, starving the cold one.
    for (const p of Object.values(pages)) await p.context().close();
    const ttlStack = await ctl.relaunch({ ttlMs: 60_000 });
    const ttlRoom = await createRoom(await newContext(browser, ttlStack.url), ttlStack.url);
    const createdAt = Date.now();
    secrets.add(ttlRoom.token);
    const t = await open('ttl', ttlRoom.playerLink);
    // The first island on a freshly started Vite transforms the 3D modules cold.
    await joinIsland(t, 'Tia', 'mint', { timeout: 60_000 });
    await viewWhere(t, 'a first view in Tia', () => true);
    await remember(t);
    const ttlFile = roomFile(await t.evaluate(() => window.__room.you()));
    const rowsLive = kvRows(ttlFile);
    await t.locator('[data-closed-screen]').waitFor({ timeout: 120_000 });
    const closedAfterMs = Date.now() - createdAt;
    await shot(t, 'ttl-closed.png');
    const rowsAfterAlarm = kvRows(ttlFile);
    const late2 = await open('ttl2', ttlRoom.playerLink);
    await submitJoin(late2, 'Ty', 'mint');
    await closedScreen(late2, 'a visitor after the alarm');
    result.ttl = { rowsLive, closedAfterMs, rowsAfterAlarm, rowsAfterRevisit: kvRows(ttlFile) };
    if (rowsLive < 1) fail('the TTL room never reached storage');
    if (closedAfterMs < 59_000) fail(`the room closed ${closedAfterMs} ms after creation, before its TTL`);
    if (rowsAfterAlarm !== 0 || result.ttl.rowsAfterRevisit !== 0) fail(`storage after the alarm: ${JSON.stringify(result.ttl)}`);

    const checks = {};
    const allLeaks = [];
    const sources = [...Object.entries(frames).map(([k, fr]) => [k, fr.received]), ...raws.map((r, i) => [`raw${i}`, r.received])];
    for (const [k, received] of sources) {
      const { leaks, cards, textHits } = frameLeaks(k, received, {
        secrets: [...secrets],
        playerIds: [...playerIds],
        othersTexts: texts.filter((t) => !textsBy[k]?.includes(t)),
        ownMoods: k in moods ? [moods[k]] : [],
      });
      checks[k] = { frames: received.length, cards, textHits };
      allLeaks.push(...leaks);
    }
    result.frameChecks = { secrets: secrets.size, playerIds: playerIds.size, checks };
    if (allLeaks.length) fail(`frame leaks: ${allLeaks.join(', ')}`);

    const { real: realErrors, fontsIgnored } = splitRestartErrors(errors, restartWindow, new URL(url).origin);
    result.ignoredConsoleErrors = Object.values(errors).flat().length - Object.values(realErrors).flat().length;
    result.restartFontsIgnored = fontsIgnored;
    if (Object.values(realErrors).flat().length) fail(`page errors:\n${Object.values(realErrors).flat().join('\n')}`);
    result.summary = { refresh: result.refresh, restart: result.restart, close: result.close, limits: { rawSockets: raws.length }, ttl: result.ttl };
    return result;
  } finally {
    writeFileSync(join(dir, 'result.json'), JSON.stringify({ ...result, errors }, null, 2) + '\n');
    for (const [k, fr] of Object.entries(frames)) writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify(fr, null, 2) + '\n');
    await browser.close();
  }
}

const signpostDom = (page) =>
  page.$$eval('[data-board] [data-signpost]', (els) =>
    els.map((el) => ({ id: el.getAttribute('data-signpost'), status: el.getAttribute('data-signpost-status'), text: el.innerText })),
  );

async function signposts(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'] };
  const errors = { a: [], b: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const K = (k) => k.toUpperCase();
  const paste = ['Write the deploy runbook | Sam | 2026-10-20', '', 'Pair on the flaky tests | Ana', 'Tidy the backlog'].join('\n');
  const rescope = { outcome: 'Draft one page of the runbook', ownerHint: 'Cyd', due: '2026-11-03' };
  let links;
  try {
    for (const k of ['a', 'b']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink.replace('#', '?at=signs#'));
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);

    // T63 moved the paste to setup, reopened from the bar's Edit setup.
    const field = a.locator('[data-setup] [data-setup-field="previous"]');
    const setupNext = a.locator('[data-setup] [data-setup-action="next"]');
    const toPaste = async () => {
      await barClick(a, 'editSetup');
      await a.locator('[data-setup]').waitFor({ timeout: 5_000 });
      await a.locator('[data-setup] [data-setup-nav="1"]').click();
      await field.waitFor({ timeout: 5_000 });
    };
    const openIsland = async () => {
      await a.locator('[data-setup] [data-setup-nav]').last().click();
      await a.locator('[data-setup] [data-setup-action="open"]').click();
      await a.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
    };
    await toPaste();
    await field.fill('a | b | c | d');
    await waitFor('a field-count error in the preview', 5_000, async () => (await a.locator('[data-setup] [data-setup-error="too-many-fields"]').count()) === 1);
    if (!(await setupNext.isDisabled())) fail('Next stays enabled while the paste has errors');
    await field.fill(paste);
    const preview = (await waitFor('three actions counted', 5_000, async () => {
      const n = await a.locator('[data-setup] [data-setup-count]').getAttribute('data-setup-count');
      return n === '3' ? (await a.locator('[data-setup] [data-setup-count]').textContent()).trim() : null;
    })).value;
    await a.screenshot({ path: join(dir, 'a-setup-preview.png') });
    await setupNext.click();
    const set = await viewWhere(b, 'three signposts in B', (v) => v.previous.length === 3);
    await openIsland();
    const want = [
      { text: 'Write the deploy runbook', ownerHint: 'Sam', due: '2026-10-20' },
      { text: 'Pair on the flaky tests', ownerHint: 'Ana', due: '' },
      { text: 'Tidy the backlog', ownerHint: '', due: '' },
    ];
    const got = set.previous.map(({ text, ownerHint, due }) => ({ text, ownerHint, due }));
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`the room holds ${JSON.stringify(got)}`);
    const [done, carried, rescoped] = set.previous.map((p) => p.id);

    await barAdvance(a);
    await viewWhere(b, 'the review phase in B', (v) => v.phase === 'review');
    // With signposts up, a changed paste asks before it replaces them; Keep them leaves the trail as it is.
    await toPaste();
    await field.fill('Only one now');
    await setupNext.click();
    const confirmBox = a.locator('[data-setup] [data-setup-confirm="replaceSignposts"]');
    await confirmBox.waitFor({ timeout: 5_000 });
    const replace = { confirm: (await confirmBox.locator('p').textContent()).trim() };
    await a.screenshot({ path: join(dir, 'a-setup-replace.png') });
    await a.locator('[data-setup] [data-setup-action="keep"]').click();
    await settle(a, 400);
    replace.kept = (await retroView(b)).previous.length;
    await openIsland();
    if (replace.confirm !== 'Replace the 3 signposts on the trail? Their done, carry forward and re-scope marks are lost.') fail(`the replace confirm reads "${replace.confirm}"`);
    if (replace.kept !== 3) fail(`Keep them left ${replace.kept} signposts`);
    await openBoard(a, 'A');
    const reviewGoal = (await a.locator('[data-board] [data-goal]').textContent()).trim();
    if (!reviewGoal.includes('still relevant') || reviewGoal.includes('carried')) fail(`the review goal reads "${reviewGoal}"`);
    await openBoard(b, 'B');
    await waitFor('three signposts on B\'s board', 5_000, async () => (await signpostDom(b)).length === 3);
    const post = (id) => b.locator(`[data-board] [data-signpost="${id}"]`);
    await post(done).locator('[data-signpost-action="done"]').click();
    await post(carried).locator('[data-signpost-action="carried"]').click();
    await post(rescoped).locator('[data-signpost-action="rescope"]').click();
    const form = post(rescoped).locator('[data-signpost-rescope]');
    const prefill = await form.locator('[data-rescope-field="outcome"]').inputValue();
    if (prefill !== 'Tidy the backlog') fail(`the re-scope wording is pre-filled with "${prefill}"`);
    await form.locator('[data-rescope-field="outcome"]').fill(rescope.outcome);
    await form.locator('[data-rescope-field="owner"]').fill(rescope.ownerHint);
    await form.locator('[data-rescope-field="due"]').fill(rescope.due);
    await form.locator('[data-rescope-action="save"]').click();

    const views = {};
    for (const [k, p] of Object.entries(pages)) {
      views[k] = await viewWhere(p, `two drafts in ${K(k)}`, (v) =>
        v.actions.length === 2 && v.previous.every((x) => x.status.kind !== 'open'),
      );
      const drafts = views[k].actions.filter((x) => x.stage === 'draft');
      if (drafts.length !== 2) fail(`${K(k)} sees ${drafts.length} drafts`);
      const from = drafts.map((d) => d.from).sort();
      if (from.join() !== [carried, rescoped].sort().join()) fail(`${K(k)}'s drafts come from ${from}`);
      const c = drafts.find((d) => d.from === carried);
      if (c.outcome !== 'Pair on the flaky tests' || c.ownerHint !== 'Ana' || c.due !== null || c.owner !== null) fail(`${K(k)}'s carried draft is ${JSON.stringify(c)}`);
      const r = drafts.find((d) => d.from === rescoped);
      if (r.outcome !== rescope.outcome || r.ownerHint !== rescope.ownerHint || r.due !== rescope.due || r.owner !== null) fail(`${K(k)}'s rescoped draft is ${JSON.stringify(r)}`);
      const statuses = views[k].previous.map((x) => x.status.kind).join();
      if (statuses !== 'done,carried,rescoped') fail(`${K(k)}'s statuses are ${statuses}`);
    }
    const board = await signpostDom(b);
    if (board.map((x) => x.status).join() !== 'done,carried,rescoped') fail(`B's board shows ${JSON.stringify(board)}`);
    const rescopedMeta = (await post(rescoped).locator('[data-signpost-meta]').textContent()).trim();
    if (rescopedMeta !== `${rescope.ownerHint} · ${rescope.due}`) fail(`the re-scoped signpost header reads "${rescopedMeta}"`);
    await b.locator('[data-board] [data-review]').scrollIntoViewIfNeeded();
    await b.screenshot({ path: join(dir, 'b-board-review.png') });

    await closeBoard(b);
    const facing = await faceToward(b, STOPS.signs.x + 5, STOPS.signs.z);
    await hold(b, 'KeyS', 700);
    await b.screenshot({ path: join(dir, 'b-world-signposts.png') });
    const world = pixelStats(await b.screenshot());
    assertRendered('B at the signposts', world, { player: false });
    const at = await position(b);

    const playerIds = new Set(Object.values(ids));
    const leaks = [];
    const counted = { viewFrames: 0 };
    for (const k of ['a', 'b']) {
      for (const f of frames[k].received) {
        if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: author field`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        counted.viewFrames++;
        for (const card of [...v.cards, ...v.myCards]) {
          const raw = JSON.stringify(card);
          if ([...playerIds].some((id) => raw.includes(id))) leaks.push(`${k}: a card carries a player id`);
        }
        if (v.mood.mine !== null) leaks.push(`${k}: mood.mine ${v.mood.mine} without logging`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = {
      roomId: links.roomId,
      preview,
      replace,
      reviewGoal,
      rescopedMeta,
      previous: got,
      marked: { done, carried, rescoped },
      drafts: views.b.actions,
      board,
      world: { facing, at, stats: world },
      frameChecks: { ...counted, framesReceived: { a: frames.a.received.length, b: frames.b.received.length } },
    };
    const result = { feature: 'signposts', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length) fail(`page errors:\n${[...errors.a, ...errors.b].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

// Mirrors PHASE_INFO labels in src/board/phases.ts.
const PHASE_LABEL = {
  context: 'Set the context',
  review: 'Review previous actions',
  gather: 'Gather reflections',
  cluster: 'Cluster and clarify',
  vote: 'Vote and discuss',
  actions: 'Agree actions',
  done: 'Retro finished',
};

const sorted = (xs) => [...xs].sort();
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** Every way the drawn world can disagree with the view it was drawn from. Empty when they match. */
function worldMismatches(v, w) {
  const out = [];
  const drafts = v.myCards.filter((m) => m.ref.kind === 'draft').map((m) => m.ref.id);
  const faceDown = Object.values(v.pending).reduce((n, x) => n + x, 0) + drafts.length;
  if (w.faceDown !== faceDown) out.push(`face-down ${w.faceDown}, view ${faceDown}`);
  const drawn = w.drafts.map((d) => d.id);
  if (!same(drawn, drafts)) out.push(`own draft blocks ${JSON.stringify(drawn)}, view ${JSON.stringify(drafts)}`);
  const loose = v.cards.filter((c) => c.theme === null).map((c) => c.id);
  if (!same(w.looseCards, loose)) out.push(`loose cubes ${w.looseCards.length}, view ${loose.length}`);
  const themeOf = new Map(v.cards.map((c) => [c.id, c.theme]));
  const live = v.themes.filter((t) => v.cards.some((c) => c.theme === t.id));
  if (w.towerPads !== v.themes.length) out.push(`${w.towerPads} pads for ${v.themes.length} themes`);
  if (w.towers.length !== live.length) out.push(`${w.towers.length} stacks for ${live.length} themes holding cards`);
  for (const stack of w.towers) {
    const themes = new Set(stack.cards.map((id) => themeOf.get(id)));
    const [theme] = themes;
    const want = v.cards.filter((c) => c.theme === theme).length;
    if (themes.size !== 1 || !theme || stack.cards.length !== want) out.push(`stack at ${stack.x.toFixed(1)},${stack.z.toFixed(1)} holds ${stack.cards.length} cards of ${[...themes]}, theme has ${want}`);
    const stop = STOPS[['vote', 'actions'].includes(v.phase) ? 'ridge' : 'stack'];
    if (Math.hypot(stack.x - stop.x, stack.z - stop.z) > stop.r) out.push(`a stack stands outside ${['vote', 'actions'].includes(v.phase) ? 'ridge' : 'stack'}`);
  }
  const pebbles = v.votes.kind === 'closed'
    ? Object.entries(v.votes.tallies).flatMap(([t, n]) => Array(n).fill(t))
    : [...v.votes.mine];
  if (!same(w.pebbles, pebbles)) out.push(`pebbles ${JSON.stringify(sorted(w.pebbles))}, view ${JSON.stringify(sorted(pebbles))}`);
  const planted = v.actions.filter((a) => a.stage === 'planted').map((a) => a.id);
  if (!same(w.flags, planted)) out.push(`flags ${w.flags.length}, planted ${planted.length}`);
  const stop = STOPS[PHASE_STOP[v.phase]];
  if (!w.beacon || Math.hypot(w.beacon[0] - stop.x, w.beacon[1] - stop.z) > 0.01) out.push(`beacon at ${w.beacon}, current stop ${PHASE_STOP[v.phase]}`);
  if (Boolean(w.brazier) !== Boolean(v.topic)) out.push(`brazier ${w.brazier ? 'lit' : 'absent'} with topic ${JSON.stringify(v.topic)}`);
  return out;
}

async function worldMatches(page, who, what) {
  const deadline = Date.now() + 10_000;
  let last = [];
  while (Date.now() < deadline) {
    const { v, w } = await page.evaluate(() => ({ v: window.__retro.view(), w: window.__world() }));
    last = v ? worldMismatches(v, w) : ['no view yet'];
    if (last.length === 0) return { phase: v.phase, ...w };
    await new Promise((r) => setTimeout(r, 100));
  }
  fail(`${who}'s world does not match its view ${what}: ${last.join('; ')}`);
}

// Under pointer lock only deltas matter, but Playwright moves the mouse to absolute points,
// so each page's last point is kept to turn by an exact amount.
const mouseAt = new WeakMap();

async function turnBy(page, yaw, pitch) {
  const from = mouseAt.get(page) ?? { x: 640, y: 200 };
  const to = { x: from.x - yaw / LOOK_RATE, y: from.y - pitch / LOOK_RATE };
  await page.mouse.move(to.x, to.y, { steps: 12 });
  mouseAt.set(page, to);
  await settle(page, 200);
}

// Chrome refuses a relock for about a second after the pointer was released, so a refused click is retried.
async function relock(page) {
  // Upper middle of the canvas, clear of the command bar along the bottom at any viewport width.
  const vp = page.viewportSize() ?? VIEWPORT;
  const at = { x: Math.round(vp.width / 2), y: Math.round((vp.height * 200) / 720) };
  for (let i = 0; i < 4 && !(await locked(page)); i++) {
    await page.locator('canvas').click({ position: at });
    mouseAt.set(page, at);
    await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS', null, { timeout: 1500 }).catch(() => {});
  }
  if (!(await locked(page))) fail(`the canvas did not take pointer lock (input ${JSON.stringify(await input(page))})`);
  await settle(page, 200);
}

async function firstPerson(page) {
  if ((await page.evaluate(() => window.__camera.mode())) === 'orbit') await page.keyboard.press('KeyV');
}

/** Turns the first-person view to face a point: yaw toward it, and pitch too when asked. */
async function face(page, target, { pitch = false } = {}) {
  const [x, y, z] = await position(page);
  const look = await page.evaluate(() => window.__camera.look());
  const want = Math.atan2(-(target.x - x), -(target.z - z));
  const wantPitch = pitch ? Math.atan2(target.y - (y + 1.5), Math.hypot(target.x - x, target.z - z)) : look.pitch;
  await turnBy(page, Math.atan2(Math.sin(want - look.yaw), Math.cos(want - look.yaw)), wantPitch - look.pitch);
}

/** Faces a point in first person, then switches to the orbit view so the shot frames what stands there. */
async function shootToward(page, target, path) {
  await relock(page);
  await firstPerson(page);
  await face(page, target);
  await page.keyboard.press('KeyV');
  await settle(page, 600);
  const stats = pixelStats(await page.screenshot({ path }));
  const drawn = await page.evaluate(() => window.__renderInfo?.() ?? null);
  await page.keyboard.press('KeyV');
  return { ...stats, calls: drawn?.calls ?? null, triangles: drawn?.triangles ?? null };
}

/** Walks to between 1.4 and 3.2 m of a block and looks straight at its centre. */
async function approach(page, block) {
  await walkBand(page, block, 1.4, 3.2, 'the block');
  await face(page, block, { pitch: true });
}

/** Walks up to the nearest revealed cube and looks at it, so the crosshair aim names it the way T35's preview does. */
async function aimAtCube(page) {
  const [x, , z] = await position(page);
  const { cubes } = await page.evaluate(() => window.__world());
  const cube = [...cubes].sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
  if (!cube) fail('no revealed cube to aim at');
  await approach(page, cube);
  const aim = (await waitFor('the aim on a card cube', 3_000, () => page.evaluate(() => (window.__aim()?.kind === 'card' ? window.__aim() : null)))).value;
  return { cube, aim };
}

const stationPrompt = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-station-prompt]');
    return el ? { station: el.getAttribute('data-station'), open: el.getAttribute('data-station-open'), text: el.textContent } : null;
  });
const boardOpenNow = (page) => page.evaluate(() => !document.querySelector('[data-board]').hidden);

async function promptAt(page, stop, open, who) {
  // After a reload under SwiftShader the first frames, and so the station tracker, can take well over 8 s.
  let seen = null;
  return (await waitFor(`${who}'s prompt at ${stop}`, 30_000, async () => {
    const p = (seen = await stationPrompt(page));
    return p && p.station === stop && p.open === String(open) ? p : null;
  }).catch(async (e) => {
    throw new Error(`${e.message}; last prompt ${JSON.stringify(seen)}, at ${JSON.stringify(await position(page).catch(() => null))}, input ${JSON.stringify(await page.evaluate(() => window.__input?.()).catch(() => null))}`);
  })).value;
}

/**
 * Spawns the visitor at a stop with ?at=, the dev-build placement the verify skill documents. The first
 * visit joins; later ones rejoin from the stored player token without the join screen, as the same Cyd.
 */
async function visit(page, links, stop) {
  const at = new URL(links.playerLink);
  at.search = `?at=${stop}`;
  const joined = (await storedTokens(page).catch(() => [])).length > 0;
  // Same URL, hash included, is a fragment navigation that would not reload the page.
  if (page.url() === at.toString()) await page.reload();
  else await page.goto(at.toString());
  if (joined) await page.waitForSelector('canvas', { timeout: 15_000 });
  else await joinIsland(page, 'Cyd', 'mint');
  await viewWhere(page, `C's view at ${stop}`, () => true);
}

async function worldState(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const cards = [];
  const checks = {};
  const shots = {};
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else if (k === 'b') await pages[k].goto(links.playerLink);
      if (k === 'c') await visit(pages[k], links, 'signs');
      else await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    await waitBar(a, 'A', true);
    // Under pointer lock the canvas takes every click, so the stand-in for Escape releases it before a bar click.
    const unlocked = async (move) => {
      await a.evaluate(() => document.exitPointerLock());
      await settle(a, 100);
      await move();
    };

    checks.closed = {};
    for (const stop of ['signs', 'meadow', 'stack', 'ridge', 'summit']) {
      if (stop !== 'signs') await visit(c, links, stop);
      const p = await promptAt(c, stop, false, 'C');
      const phase = Object.keys(PHASE_STOP).find((ph) => PHASE_STOP[ph] === stop);
      if (p.text !== `Opens in ${PHASE_LABEL[phase]}`) fail(`C at ${stop} reads "${p.text}"`);
      await relock(c);
      await c.keyboard.press('KeyE');
      await settle(c, 300);
      if (await boardOpenNow(c)) fail(`E at the closed ${stop} station opened the board`);
      await c.screenshot({ path: join(dir, `c-closed-${stop}.png`) });
      checks.closed[stop] = p.text;
    }
    await visit(c, links, 'fire');
    const fireOpen = await promptAt(c, 'fire', true, 'C');
    if (fireOpen.text !== `Press E: ${PHASE_LABEL.context}`) fail(`C at the open fire reads "${fireOpen.text}"`);
    await relock(c);
    await c.screenshot({ path: join(dir, 'c-open-fire.png') });
    await c.keyboard.press('KeyE');
    await waitFor('E at the fire opening the board', 5_000, () => boardOpenNow(c));
    const fireBoard = (await c.locator('[data-board] .board-panel > header h2').textContent()).trim();
    if (fireBoard !== PHASE_LABEL.context) fail(`E at the fire opened the board on "${fireBoard}"`);
    checks.fire = { prompt: fireOpen.text, board: fireBoard, input: await input(c) };
    await closeBoard(c);

    const advance = async (phase) => {
      await unlocked(() => barAdvance(a));
      for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${phase} in ${K(k)}`, (v) => v.phase === phase);
    };
    const matchAll = async (what) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) out[k] = await worldMatches(p, K(k), what);
      return out;
    };
    const gatherAll = async (phase) => {
      const before = Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([k, p]) => [k, (await p.evaluate(() => window.__world())).teleports])));
      await unlocked(() => barClick(a, 'gather'));
      const fade = (await waitFor('the arrival fade in B', 3_000, async () => {
        const o = Number(await b.locator('[data-fade]').evaluate((el) => el.style.opacity));
        return o > 0.2 ? o : null;
      })).value;
      for (const [k, p] of Object.entries(pages)) {
        await waitFor(`${K(k)} teleported to ${PHASE_STOP[phase]}`, 5_000, async () => (await p.evaluate(() => window.__world())).teleports > before[k]);
      }
      await waitFor('the fade clearing in B', 3_000, async () => Number(await b.locator('[data-fade]').evaluate((el) => el.style.opacity)) === 0);
      await settle(a, 300);
      const { horns, yanks } = await a.evaluate(() => window.__world());
      return { fade, horns, yanks };
    };

    await advance('review');
    await visit(c, links, 'fire');
    const fireClosed = await promptAt(c, 'fire', false, 'C');
    if (fireClosed.text !== `Opens in ${PHASE_LABEL.context}`) fail(`C at the fire in review reads "${fireClosed.text}"`);
    await c.screenshot({ path: join(dir, 'c-closed-fire.png') });
    checks.closed.fire = fireClosed.text;

    await advance('gather');
    checks.beaconFar = await matchAll('when gather opens');
    shots.beaconFar = await shootToward(c, STOPS.meadow, join(dir, 'c-beacon-from-fire.png'));
    const add = async (k, column, phrase) => {
      const text = `w${k}${cards.length}${tag} ${phrase}`;
      await accepted(pages[k], { type: 'card/add', column, text }, K(k));
      cards.push({ k, column, text, marker: text.split(' ')[0], revealed: false });
    };
    await add('a', 'well', 'pairing on the hard bits');
    await add('a', 'improve', 'reviews waited for days');
    await add('b', 'well', 'releases felt calm');
    await add('b', 'ask', 'who owns the budget');
    await add('b', 'ask', 'when is the next demo');
    await add('c', 'improve', 'flaky builds');
    // Other players' drafts reach a view only on the next stepped count refresh (T36).
    const faceDownIn = (v) => GATHER_COLUMNS.reduce((t, col) => t + v.pending[col], 0) + v.myCards.filter((m) => m.ref.kind === 'draft').length;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `six cards face down in ${K(k)}'s view`, (v) => faceDownIn(v) === 6, PENDING_STEP_WAIT_MS);
    checks.faceDown = await matchAll('with six face-down cards');
    for (const k of ['a', 'b', 'c']) if (checks.faceDown[k].faceDown !== 6) fail(`${K(k)} draws ${checks.faceDown[k].faceDown} face-down blocks for six cards`);
    checks.gatherTeleport = await gatherAll('gather');
    if (checks.gatherTeleport.horns < 1) fail('no horn played in A on the gather it clicked');
    if (checks.gatherTeleport.yanks < 1) fail('no chain yank played in A on the gather it clicked');
    // The improve monolith, at local (0, -7.5) in the meadow frame of src/world/stations/layout.ts.
    const improve = { x: STOPS.meadow.x - 7.5 * Math.sin(-0.87), z: STOPS.meadow.z - 7.5 * Math.cos(-0.87) };
    shots.faceDown = await shootToward(a, improve, join(dir, 'a-gather-face-down.png'));

    await unlocked(() => barReveal(a));
    for (const x of cards) x.revealed = true;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `the reveal in ${K(k)}`, (v) => v.cards.length === cards.length);
    checks.revealed = await matchAll('after the reveal');
    for (const k of ['a', 'b', 'c']) if (checks.revealed[k].faceDown !== 0 || checks.revealed[k].looseCards.length !== 6) fail(`${K(k)} draws ${JSON.stringify(checks.revealed[k])} after revealing six cards`);
    shots.revealed = await shootToward(a, improve, join(dir, 'a-gather-revealed.png'));
    const aimed = await aimAtCube(a);
    if (!(await retroView(a)).cards.some((x) => x.id === aimed.aim.id)) fail(`the aim names ${aimed.aim.id}, not a revealed card`);
    await a.screenshot({ path: join(dir, 'a-aim-card.png') });

    await advance('cluster');
    const revealed = (await retroView(a)).cards.map((x) => x.id);
    await accepted(a, { type: 'theme/create', name: 'Flow', cards: [revealed[0], revealed[1]] }, 'A');
    await accepted(b, { type: 'theme/create', name: 'Clarity', cards: [revealed[2], revealed[3]] }, 'B');
    const themes = (await viewWhere(a, 'two themes in A', (v) => v.themes.length === 2)).themes.map((t) => t.id);
    await accepted(a, { type: 'card/assign', card: revealed[4], theme: themes[0] }, 'A');
    await viewWhere(a, 'three cards in Flow', (v) => v.cards.filter((x) => x.theme === themes[0]).length === 3);
    checks.towers = await matchAll('with two themes');
    const heights = checks.towers.a.towers.map((t) => t.cards.length).sort();
    if (heights.join() !== '2,3') fail(`A's towers are ${heights} cubes tall, expected 2 and 3`);
    checks.clusterTeleport = await gatherAll('cluster');
    shots.towers = await shootToward(a, STOPS.stack, join(dir, 'a-cluster-towers.png'));

    await advance('vote');
    checks.ridge = await matchAll('once voting opens, with the towers at the ridge');
    await gatherAll('vote');
    await accepted(a, { type: 'vote/cast', theme: themes[0] }, 'A');
    await accepted(a, { type: 'vote/cast', theme: themes[0] }, 'A');
    for (const t of [themes[0], themes[1], themes[1]]) await accepted(b, { type: 'vote/cast', theme: t }, 'B');
    await viewWhere(b, "B's three pebbles", (v) => v.votes.mine.length === 3);
    checks.votesOpen = await matchAll('while voting is open');
    const own = { a: sorted(checks.votesOpen.a.pebbles), b: sorted(checks.votesOpen.b.pebbles), c: checks.votesOpen.c.pebbles };
    if (own.a.join() !== [themes[0], themes[0]].join() || own.b.join() !== sorted([themes[0], themes[1], themes[1]]).join() || own.c.length !== 0) fail(`pebbles before close: ${JSON.stringify(own)}`);
    shots.votesOpenA = await shootToward(a, STOPS.ridge, join(dir, 'a-vote-open.png'));
    shots.votesOpenB = await shootToward(b, STOPS.ridge, join(dir, 'b-vote-open.png'));
    await relock(a);
    await firstPerson(a);
    await a.keyboard.press('KeyV');
    await settle(a, 300);
    await accepted(a, { type: 'voting/close' }, 'A');
    await waitFor('the pebbles dropping in A', 3_000, async () => (await a.evaluate(() => window.__world().pebbles.length)) === 5);
    await a.screenshot({ path: join(dir, 'a-vote-dropping.png') });
    checks.votesClosed = await matchAll('after voting closes');
    for (const k of ['a', 'b', 'c']) if (checks.votesClosed[k].pebbles.length !== 5) fail(`${K(k)} shows ${checks.votesClosed[k].pebbles.length} pebbles after close, expected all five`);
    await a.keyboard.press('KeyV');
    shots.votesClosed = await shootToward(a, STOPS.ridge, join(dir, 'a-vote-closed.png'));

    await accepted(a, { type: 'topic/start', theme: themes[0] }, 'A');
    checks.topic = await matchAll('with a topic under discussion');
    const fraction = checks.topic.a.brazier.fraction;
    if (!(fraction > 0.95 && fraction <= 1)) fail(`a fresh topic's brazier burns at ${fraction}`);
    shots.brazier = await shootToward(a, STOPS.ridge, join(dir, 'a-topic-brazier.png'));

    await advance('actions');
    const draft = async (p, who, outcome) => {
      await accepted(p, { type: 'action/draft', outcome }, who);
      return (await viewWhere(p, `${who}'s draft`, (v) => v.actions.some((x) => x.outcome === outcome))).actions.find((x) => x.outcome === outcome).id;
    };
    const plant = async (p, who, outcome, owner) => {
      const id = await draft(p, who, outcome);
      await accepted(p, { type: 'action/edit', id, patch: { owner, due: '2026-11-01' } }, who);
      await accepted(p, { type: 'action/plant', id }, who);
    };
    await plant(a, 'A', 'Pair on every risky change', ids.a);
    await plant(b, 'B', 'Write the demo calendar down', ids.b);
    await draft(a, 'A', 'Maybe a budget page');
    checks.flags = await matchAll('with two planted actions and a draft');
    for (const k of ['a', 'b', 'c']) if (checks.flags[k].flags.length !== 2) fail(`${K(k)} shows ${checks.flags[k].flags.length} flags`);
    checks.actionsTeleport = await gatherAll('actions');
    shots.flags = await shootToward(a, STOPS.summit, join(dir, 'a-actions-flags.png'));

    const summit = await promptAt(a, 'summit', true, 'A');
    if (summit.text !== `Press E: ${PHASE_LABEL.actions}`) fail(`A at the summit reads "${summit.text}"`);
    await relock(a);
    await a.keyboard.press('KeyE');
    await waitFor('E at the summit opening the board', 5_000, () => boardOpenNow(a));
    const summitBoard = (await a.locator('[data-board] .board-panel > header h2').textContent()).trim();
    if (summitBoard !== PHASE_LABEL.actions) fail(`E at the summit opened the board on "${summitBoard}"`);
    await a.screenshot({ path: join(dir, 'a-summit-board.png') });
    checks.summit = { prompt: summit.text, board: summitBoard };
    // Each shot drew a real frame and is not mostly black. Sky and ground pixel tests depend on framing here: the
    // shot keeps the pitch the last step left (looking down at a monolith shows no sky), a sand stepping stone sits
    // within the sky gradient's tolerance, and ground fogged toward the horizon reads as sky. The screenshots are the
    // visual evidence; the state each one shows is checked through the dev hooks above.
    for (const [label, stats] of Object.entries(shots)) {
      if (stats.darkShare > 0.2 || !(stats.calls > 50) || !(stats.triangles > 1000)) fail(`${label} does not look rendered: ${JSON.stringify(stats)}`);
    }

    const playerIds = new Set(Object.values(ids));
    for (const k of ['a', 'b', 'c']) for (const v of viewsIn(frames[k].received)) for (const p of v.players) playerIds.add(p.id);
    const leaks = [];
    const counted = { viewFrames: 0, cardEntries: 0, markerHits: 0 };
    for (const k of ['a', 'b', 'c']) {
      for (const f of frames[k].received) {
        if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: author field`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        for (const x of cards) {
          if (x.k === k || !f.raw.includes(x.marker)) continue;
          counted.markerHits++;
          if (!v || !v.cards.some((card) => card.text.includes(x.marker))) leaks.push(`${k}: ${x.marker} before its reveal`);
        }
        if (!v) continue;
        counted.viewFrames++;
        for (const card of [...v.cards, ...v.myCards]) {
          counted.cardEntries++;
          const raw = JSON.stringify(card);
          if ([...playerIds].some((id) => raw.includes(id))) leaks.push(`${k}: a card carries a player id`);
        }
        if (v.mood.mine !== null) leaks.push(`${k}: mood.mine ${v.mood.mine} with no mood logged`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = { roomId: links.roomId, closedPrompts: checks.closed, fire: checks.fire, summit: checks.summit, aimAfterReveal: aimed, fraction, frameChecks: counted };
    const result = { feature: 'world-state', url: links.playerLink, ...summary, checks, pixels: shots, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, cards, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

// Runs in the page before any script. Logs every state the preview takes and every text it holds.
function watchPreview() {
  const log = { states: [{ t: performance.now(), state: 'hidden' }], texts: [] };
  window.__previewLog = log;
  const record = () => {
    const el = document.querySelector('[data-preview]');
    const state = el ? `${el.getAttribute('data-preview-kind')}:${el.getAttribute('data-preview')}` : 'hidden';
    if (log.states[log.states.length - 1].state !== state) log.states.push({ t: performance.now(), state });
    if (el && !log.texts.includes(el.textContent)) log.texts.push(el.textContent);
  };
  new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}

const previewNow = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-preview]');
    if (!el) return null;
    const facts = Object.fromEntries([...el.querySelectorAll('[data-preview-fact]')].map((f) => [f.getAttribute('data-preview-fact'), f.querySelector('dd').textContent]));
    return {
      id: el.getAttribute('data-preview'),
      kind: el.getAttribute('data-preview-kind'),
      stage: el.getAttribute('data-preview-stage'),
      status: el.getAttribute('data-preview-status'),
      label: el.querySelector('header')?.textContent,
      text: el.querySelector('[data-preview-text]')?.textContent,
      rescope: el.querySelector('[data-preview-rescope-text]')?.textContent ?? null,
      facts,
      all: el.textContent,
    };
  });

async function previewWhere(page, what, test) {
  return (await waitFor(what, 5_000, async () => {
    const p = await previewNow(page);
    return test(p) ? p ?? 'hidden' : null;
  })).value;
}

async function cardPreview(url, dir) {
  const browser = await launchBrowser();
  const errors = { a: [], b: [] };
  const pages = {};
  const tag = randomBytes(3).toString('hex');
  const texts = {
    aRevealed: `pa${tag} pairing kept the hard bits calm`,
    bRevealed: `pb${tag} the release checklist saved us twice`,
    aDraft: `pd${tag} reviews waited for days, so small fixes sat behind big ones and the whole board slowed down by the end of the week`,
    bSecret: `secret${tag} nobody else may read this yet`,
  };
  const steps = {};
  const shots = {};
  let links;
  try {
    for (const k of ['a', 'b']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      if (k === 'a') await pages[k].addInitScript(watchPreview);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...(k === 'a' ? ['Ana', 'coral'] : ['Ben', 'sky']));
      await viewWhere(pages[k], `first view in ${k.toUpperCase()}`, () => true);
    }
    const { a, b } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    await waitBar(a, 'A', true);
    const unlocked = async (move) => {
      await a.evaluate(() => document.exitPointerLock());
      await settle(a, 100);
      await move();
    };
    for (const phase of ['review', 'gather']) {
      await unlocked(() => barAdvance(a));
      for (const p of [a, b]) await waitNoting(`${phase} in both`, 10_000, async () => (await retroView(p))?.phase === phase);
    }

    await accepted(a, { type: 'card/add', column: 'well', text: texts.aRevealed }, 'A');
    await accepted(b, { type: 'card/add', column: 'improve', text: texts.bRevealed }, 'B');
    await unlocked(() => barReveal(a, { force: true }));
    await viewWhere(a, 'two revealed cards in A', (v) => v.cards.length === 2);
    await accepted(a, { type: 'card/add', column: 'ask', text: texts.aDraft }, 'A');
    await accepted(b, { type: 'card/add', column: 'ask', text: texts.bSecret }, 'B');
    // Pending counts step every 30 s (T36), so B's card can take one refresh to count in A's view.
    const v = await viewWhere(a, "A's draft and B's pending card in A's view", (x) => x.myCards.some((m) => m.ref.kind === 'draft') && x.pending.ask === 1, PENDING_STEP_WAIT_MS);
    const draftId = v.myCards.find((m) => m.ref.kind === 'draft').ref.id;
    const revealedId = v.cards.find((c) => c.text === texts.bRevealed).id;
    await worldMatches(a, 'A', "with A's draft and B's pending card");

    await unlocked(() => barClick(a, 'gather'));
    await waitFor('A at the meadow', 8_000, async () => {
      const [x, , z] = await position(a);
      return Math.hypot(x - STOPS.meadow.x, z - STOPS.meadow.z) < STOPS.meadow.r;
    });
    await settle(a, 800);

    const draft = (await a.evaluate(() => window.__world().drafts))[0];
    await approach(a, draft);
    const own = await previewWhere(a, "the preview on A's own pending card", (p) => p?.kind === 'own');
    if (own.id !== draftId || own.text !== texts.aDraft || !own.all.includes('Only you can see this')) fail(`aimed at its own draft, A's preview reads ${JSON.stringify(own)}`);
    steps.own = { aim: await a.evaluate(() => window.__aim()), preview: own };
    shots.own = pixelStats(await a.screenshot({ path: join(dir, 'a-own-draft.png') }));

    const cube = (await a.evaluate(() => window.__world().cubes)).find((c) => c.id === revealedId);
    await approach(a, cube);
    const revealed = await previewWhere(a, "the preview on B's revealed card", (p) => p?.kind === 'revealed');
    if (revealed.id !== revealedId || revealed.text !== texts.bRevealed || revealed.all.includes('Only you')) fail(`aimed at a revealed card, A's preview reads ${JSON.stringify(revealed)}`);
    steps.revealed = { aim: await a.evaluate(() => window.__aim()), preview: revealed };
    shots.revealed = pixelStats(await a.screenshot({ path: join(dir, 'a-revealed.png') }));
    // B wrote that card: the preview over it must not tell B's screen apart from A's (T81).
    await approach(b, cube);
    await previewWhere(b, "the preview on B's revealed card in B", (p) => p?.kind === 'revealed' && p.id === revealedId);
    steps.sameDom = await sameCardDom({ a, b }, '[data-preview]', 1, "in the writer's and another player's hover preview");

    await turnBy(a, 0, -1.1);
    await waitFor('the aim off every card, at the ground', 3_000, () => a.evaluate(() => window.__aim() === null));
    await previewWhere(a, 'the preview hidden over empty ground', (p) => p === null);
    steps.ground = { aim: null, look: await a.evaluate(() => window.__camera.look()) };
    shots.ground = pixelStats(await a.screenshot({ path: join(dir, 'a-ground.png') }));

    await face(a, cube, { pitch: true });
    await previewWhere(a, 'the preview back on the revealed card', (p) => p?.id === revealedId);
    const [px, , pz] = await position(a);
    const edge = Math.atan(0.575 / Math.hypot(cube.x - px, cube.z - pz));
    const sweep = await a.evaluate(() => {
      const aims = [];
      let on = true;
      const sample = () => {
        const id = window.__aim()?.id ?? null;
        if (aims[aims.length - 1]?.id !== id) aims.push({ t: performance.now(), id });
        if (on) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      window.__stopSweep = () => {
        on = false;
        return aims;
      };
      return window.__previewLog.states.length;
    });
    // Each move is sent on a 20 ms clock without waiting for the last to land, as a hand would;
    // the renderer folds the ones that arrive within a frame into that frame's look.
    const lookBefore = await a.evaluate(() => window.__camera.look());
    const sweepStart = Date.now();
    const turns = 50;
    const from = mouseAt.get(a) ?? { x: 640, y: 200 };
    const moves = [];
    for (let i = 1; i <= turns; i++) {
      moves.push(a.mouse.move(from.x + (1.6 * edge * i) / turns / LOOK_RATE, from.y));
      const ahead = sweepStart + (i * 1000) / turns - Date.now();
      if (ahead > 0) await new Promise((r) => setTimeout(r, ahead));
    }
    await Promise.all(moves);
    const sweptIn = Date.now() - sweepStart;
    mouseAt.set(a, { x: from.x + (1.6 * edge) / LOOK_RATE, y: from.y });
    await settle(a, 300);
    const aimChanges = await a.evaluate(() => window.__stopSweep());
    const previewStates = await a.evaluate((from) => window.__previewLog.states.slice(from), sweep);
    const turned = Math.abs((await a.evaluate(() => window.__camera.look())).yaw - lookBefore.yaw);
    steps.sweep = { edgeAngle: edge, asked: 1.6 * edge, turned, ms: sweptIn, aimChanges, previewStates };
    if (turned < 1.5 * edge) fail(`the sweep turned the view ${turned} rad, short of the cube edge at ${edge} rad`);
    if (sweptIn > 1_500) fail(`the sweep took ${sweptIn} ms, not about one second`);
    if (previewStates.length > 2) fail(`sweeping across the cube edge changed the preview ${previewStates.length} times: ${JSON.stringify(previewStates)}`);

    await face(a, cube, { pitch: true });
    await previewWhere(a, 'the preview shown before opening the board', (p) => p?.id === revealedId);
    await a.keyboard.press('Tab');
    await waitFor("A's board open", 5_000, () => boardOpenNow(a));
    await previewWhere(a, 'the preview gone with the board open', (p) => p === null);
    steps.board = { input: await input(a) };
    await a.screenshot({ path: join(dir, 'a-board.png') });
    await closeBoard(a);

    await relock(a);
    await face(a, cube, { pitch: true });
    await previewWhere(a, 'the preview shown before typing', (p) => p?.id === revealedId);
    await a.evaluate(() => {
      const field = document.createElement('input');
      field.setAttribute('data-fixture', 'text-field');
      Object.assign(field.style, { position: 'fixed', top: '16px', left: '16px', zIndex: '10' });
      document.body.append(field);
    });
    await a.locator('[data-fixture="text-field"]').focus();
    await previewWhere(a, 'the preview gone while typing', (p) => p === null);
    steps.typing = { input: await input(a) };
    await a.screenshot({ path: join(dir, 'a-typing.png') });

    const log = await a.evaluate(() => window.__previewLog);
    const leaked = log.texts.filter((t) => t.includes(`secret${tag}`));
    if (leaked.length) fail(`A's preview showed B's unrevealed card: ${JSON.stringify(leaked)}`);
    if (await a.evaluate((m) => document.body.innerHTML.includes(m), `secret${tag}`)) fail("A's page holds B's unrevealed card text");
    if (!log.texts.some((t) => t.includes(texts.aDraft)) || !log.texts.some((t) => t.includes(texts.bRevealed))) fail(`the preview log missed a shown card: ${JSON.stringify(log.texts)}`);
    for (const [label, stats] of Object.entries(shots)) {
      if (stats.darkShare > 0.2 || near(stats.bottom, SKY, 12)) fail(`${label} does not look rendered: ${JSON.stringify(stats)}`);
    }

    const summary = { roomId: links.roomId, draftId, revealedId, sweepPreviewChanges: previewStates.length, sweepAimChanges: aimChanges.length, previewTexts: log.texts.length, secretShown: false };
    const result = { feature: 'card-preview', url: links.playerLink, texts, ...summary, steps, previewLog: log, pixels: shots, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length) fail(`page errors:\n${[...errors.a, ...errors.b].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

const dirOf = new WeakMap();

/** Walks to within `within` metres of a point. */
const walkNear = (page, point, within) => walkBand(page, point, 0, within, 'the point');

/** Walks up to one flag or signpost and waits for the panel to name it. */
async function previewAt(page, kind, id) {
  const spot = (await waitFor(`a drawn ${kind} named ${id}`, 10_000, async () => {
    const all = await page.evaluate(() => window.__world?.().aimables ?? []);
    const mine = all.filter((x) => x.kind === kind && x.id === id);
    return mine.length ? mine : null;
  })).value;
  // A flag draws as a cloth and a pole: aim at the cloth, the bigger of the two.
  const target = spot.reduce((p, q) => (q.y > p.y ? q : p));
  // A frame of walking at a few frames a second can still carry the walker out of the band; try again from there.
  for (let tries = 1; ; tries++) {
    const missed = await approach(page, target).then(() => null, (e) => e);
    if (!missed) break;
    if (tries === 4) throw missed;
  }
  const shown = await previewWhere(page, `the preview on ${kind} ${id}`, (p) => p?.id === id).catch(async (e) => {
    await page.screenshot({ path: join(dirOf.get(page), `missed-${kind}-${id}.png`) });
    throw new Error(`${e.message}; aim ${JSON.stringify(await page.evaluate(() => window.__aim()))}, target ${JSON.stringify(target)}, at ${JSON.stringify(await position(page))}`);
  });
  return { target, aim: await page.evaluate(() => window.__aim()), preview: shown };
}

async function previewGone(page, what) {
  // How far down clears a flag's pole depends on how close the walker stopped, so tilt in steps until nothing is aimed.
  await turnBy(page, 0, -1.1);
  for (let i = 0; i < 3 && (await page.evaluate(() => window.__aim() !== null)); i++) await turnBy(page, 0, -0.2);
  await waitFor(`the aim off every ${what}`, 3_000, () => page.evaluate(() => window.__aim() === null)).catch(async (e) => {
    throw new Error(`${e.message}; aim ${JSON.stringify(await page.evaluate(() => window.__aim()))}, at ${JSON.stringify(await position(page))}`);
  });
  await previewWhere(page, `the preview hidden once the aim leaves the ${what}`, (p) => p === null);
}

async function hoverPreview(url, dir) {
  const browser = await launchBrowser();
  const errors = { a: [] };
  const tag = randomBytes(3).toString('hex');
  const steps = {};
  const shots = {};
  let links;
  try {
    const actx = await newContext(browser, url);
    links = await createRoom(actx, url);
    const a = await actx.newPage();
    dirOf.set(a, dir);
    watchErrors(a, errors.a);
    await a.addInitScript(watchPreview);
    await openFacilitatorLink(a, links);
    await joinIsland(a, 'Ana', 'coral');
    const anaId = (await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator)).you.id;
    await waitBar(a, 'A', true);
    const unlocked = async (move) => {
      await a.evaluate(() => document.exitPointerLock());
      await settle(a, 100);
      await move();
    };
    const gatherAt = async (stop) => {
      await unlocked(() => barClick(a, 'gather'));
      await waitFor(`A at the ${stop}`, 8_000, async () => {
        const [x, , z] = await position(a);
        return Math.hypot(x - STOPS[stop].x, z - STOPS[stop].z) < STOPS[stop].r;
      });
      await settle(a, 800);
    };

    const items = [
      { text: `open${tag} write the onboarding guide`, ownerHint: 'Ben', due: '2026-10-01' },
      { text: `done${tag} retire the old dashboard`, ownerHint: '', due: '' },
      { text: `carried${tag} tidy the runbook`, ownerHint: 'Cyd', due: 'soon' },
      { text: `rescoped${tag} rewrite the build`, ownerHint: 'Ana', due: '2026-09-30' },
    ];
    await accepted(a, { type: 'previous/set', items }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    const prev = (await viewWhere(a, 'four signposts in review', (v) => v.phase === 'review' && v.previous.length === 4)).previous;
    const [open, done, carried, rescoped] = prev.map((p) => p.id);
    const rescope = { kind: 'rescoped', outcome: `new${tag} cache the slow build step`, ownerHint: 'Cyd', due: '2026-11-03' };
    await accepted(a, { type: 'previous/mark', id: done, status: { kind: 'done' } }, 'A');
    await accepted(a, { type: 'previous/mark', id: carried, status: { kind: 'carried' } }, 'A');
    await accepted(a, { type: 'previous/mark', id: rescoped, status: rescope }, 'A');
    await viewWhere(a, 'three signposts marked', (v) => v.previous.filter((p) => p.status.kind !== 'open').length === 3);
    await gatherAt('signs');
    const sign = async (key, id, check, shot) => {
      const got = await previewAt(a, 'signpost', id);
      const p = got.preview;
      if (p.kind !== 'signpost' || p.status !== check.status || p.text !== check.text) fail(`signpost ${key} previews ${JSON.stringify(p)}`);
      if (p.facts.owner !== check.owner || p.facts.due !== check.due) fail(`signpost ${key} shows owner ${p.facts.owner} and due ${p.facts.due}, not ${check.owner} and ${check.due}`);
      if (!p.label.includes(check.label)) fail(`signpost ${key} is labelled "${p.label}", not "${check.label}"`);
      if (check.rescope && (p.rescope !== check.rescope.outcome || p.facts['rescope-owner'] !== check.rescope.ownerHint || p.facts['rescope-due'] !== check.rescope.due)) fail(`re-scoped signpost shows ${JSON.stringify(p)}`);
      if (!check.rescope && p.rescope !== null) fail(`signpost ${key} shows a re-scope it does not have`);
      steps[`signpost-${key}`] = got;
      if (shot) shots[key] = pixelStats(await a.screenshot({ path: join(dir, shot) }));
    };
    await sign('open', open, { status: 'open', label: 'Not marked yet', text: items[0].text, owner: 'Ben', due: '2026-10-01' }, 'a-signpost-open.png');
    await sign('carried', carried, { status: 'carried', label: 'Still relevant', text: items[2].text, owner: 'Cyd', due: 'soon' });
    await sign('rescoped', rescoped, { status: 'rescoped', label: 'Re-scoped', text: items[3].text, owner: 'Ana', due: '2026-09-30', rescope }, 'a-signpost-rescoped.png');
    await sign('done', done, { status: 'done', label: 'Done', text: items[1].text, owner: 'Not set', due: 'Not set' });
    await previewGone(a, 'signpost');
    steps.signGround = { look: await a.evaluate(() => window.__camera.look()) };

    for (const phase of ['gather', 'cluster', 'vote', 'actions']) {
      await accepted(a, { type: 'phase/advance' }, 'A');
      await viewWhere(a, `${phase} in A`, (v) => v.phase === phase);
    }
    const drafts = (await viewWhere(a, 'two drafts from the signposts', (v) => v.actions.length === 2)).actions;
    const fromRescope = drafts.find((d) => d.from === rescoped).id;
    await accepted(a, { type: 'action/edit', id: fromRescope, patch: { owner: anaId, due: '2026-11-03', link: 'https://example.com/build' } }, 'A');
    await accepted(a, { type: 'action/plant', id: fromRescope, progress: 'in progress' }, 'A');
    await accepted(a, { type: 'action/draft', outcome: `demo${tag} book a demo slot` }, 'A');
    const demo = (await viewWhere(a, 'the demo draft', (v) => v.actions.some((x) => x.outcome.startsWith(`demo${tag}`)))).actions.find((x) => x.outcome.startsWith(`demo${tag}`)).id;
    await accepted(a, { type: 'action/edit', id: demo, patch: { owner: anaId, due: '2026-10-27' } }, 'A');
    await accepted(a, { type: 'action/plant', id: demo }, 'A');
    await viewWhere(a, 'two planted flags', (v) => v.actions.filter((x) => x.stage === 'planted').length === 2);
    await gatherAt('summit');
    const flag = async (key, id, check, shot) => {
      // Flags ring the summit 3 m out; from its centre the line to one flag crosses no other.
      await walkNear(a, STOPS.summit, 0.8);
      const got = await previewAt(a, 'flag', id);
      const p = got.preview;
      if (p.kind !== 'flag' || p.stage !== 'planted' || p.text !== check.text || !p.label.includes('Planted flag')) fail(`flag ${key} previews ${JSON.stringify(p)}`);
      for (const [fact, value] of Object.entries(check.facts)) {
        if (p.facts[fact] !== value) fail(`flag ${key} shows ${fact} ${JSON.stringify(p.facts[fact])}, not ${JSON.stringify(value)}`);
      }
      for (const fact of Object.keys(p.facts)) if (!(fact in check.facts)) fail(`flag ${key} shows a ${fact} it does not have`);
      steps[`flag-${key}`] = got;
      if (shot) shots[key] = pixelStats(await a.screenshot({ path: join(dir, shot) }));
    };
    await flag('linked', fromRescope, { text: rescope.outcome, facts: { owner: 'Ana', due: '2026-11-03', link: 'https://example.com/build', progress: 'in progress' } }, 'a-flag-linked.png');
    await flag('plain', demo, { text: `demo${tag} book a demo slot`, facts: { owner: 'Ana', due: '2026-10-27', progress: 'not started' } }, 'a-flag-plain.png');
    await previewGone(a, 'flag');
    shots.ground = pixelStats(await a.screenshot({ path: join(dir, 'a-ground.png') }));

    const log = await a.evaluate(() => window.__previewLog);
    const kinds = log.states.map((x) => x.state.split(':')[0]);
    if (kinds[kinds.length - 1] !== 'hidden') fail(`the preview log does not end hidden: ${JSON.stringify(log.states)}`);
    for (const k of ['signpost', 'flag']) if (!kinds.includes(k)) fail(`the preview log never showed a ${k}`);
    for (const [label, stats] of Object.entries(shots)) {
      if (stats.darkShare > 0.2 || near(stats.bottom, SKY, 12)) fail(`${label} does not look rendered: ${JSON.stringify(stats)}`);
    }

    const summary = { roomId: links.roomId, signposts: [open, done, carried, rescoped], flags: [fromRescope, demo], previewStates: log.states.length };
    const result = { feature: 'hover-preview', url: links.playerLink, items, rescope, ...summary, steps, previewLog: log, pixels: shots, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length) fail(`page errors:\n${errors.a.join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

const flagDom = (page) =>
  page.$$eval('[data-board] [data-flag]', (els) =>
    els.map((el) => ({ id: el.getAttribute('data-flag'), stage: el.getAttribute('data-flag-stage'), text: el.innerText })),
  );

async function flags(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const K = (k) => k.toUpperCase();
  const header = 'Retro actions, 13 Oct';
  const link = 'https://example.com/flaky';
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') {
        links = await createRoom(ctx, url);
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
      }
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    await viewWhere(a, 'three present players', (v) => v.players.filter((p) => p.present).length === 3);

    await setupPrevious(a, 'Pair on the flaky tests | Cyd\nWrite the runbook | Sam');
    await openBoard(a, 'A');
    const [prev, prevSam] = (await viewWhere(a, 'two signposts', (v) => v.previous.length === 2)).previous.map((x) => x.id);
    await barAdvance(a);
    await viewWhere(b, 'the review phase in B', (v) => v.phase === 'review');
    await openBoard(b, 'B');
    await b.locator(`[data-board] [data-signpost="${prev}"] [data-signpost-action="carried"]`).click();
    await b.locator(`[data-board] [data-signpost="${prevSam}"] [data-signpost-action="carried"]`).click();
    const drafted = (await viewWhere(b, 'two carried drafts', (v) => v.actions.length === 2)).actions;
    const carried = drafted.find((x) => x.from === prev);
    const samDraft = drafted.find((x) => x.from === prevSam);
    if (!carried || carried.stage !== 'draft') fail(`the carried action is ${JSON.stringify(carried)}`);
    if (!samDraft || samDraft.ownerHint !== 'Sam') fail(`the second carried action is ${JSON.stringify(samDraft)}`);

    for (const phase of ['gather', 'cluster', 'vote', 'actions']) {
      await barAdvance(a);
      await viewWhere(b, `${phase} in B`, (v) => v.phase === phase);
    }
    await waitFor('Finish in A\'s command bar', 10_000, async () => (await barOf(a, 'finish').count()) === 1);

    const row = (id) => b.locator(`[data-board] [data-flag="${id}"]`);
    await waitFor('the carried draft on B\'s board', 5_000, async () => (await row(carried.id).count()) === 1);
    const missingBefore = (await row(carried.id).locator('[data-flag-missing]').innerText()).trim();
    if (!/owner/i.test(missingBefore) || !/date/i.test(missingBefore)) fail(`the carried draft says it is missing "${missingBefore}"`);

    await row(carried.id).locator('[data-flag-field="owner"]').selectOption({ label: 'Cyd' });
    await row(carried.id).locator('[data-flag-action="plant"]').click();
    const rejected = await waitFor('a rejection on the incomplete flag', 5_000, async () => {
      const el = row(carried.id).locator('[data-flag-rejected]');
      return (await el.count()) ? (await el.innerText()).trim() : null;
    });
    if (!/date/i.test(rejected.value)) fail(`the rejection reads "${rejected.value}"`);
    const stillDraft = (await retroView(a)).actions.find((x) => x.id === carried.id);
    if (stillDraft.stage !== 'draft' || stillDraft.owner !== ids.c) fail(`after the rejected plant the action is ${JSON.stringify(stillDraft)}`);
    await b.locator('[data-board] [data-actions]').scrollIntoViewIfNeeded();
    await b.screenshot({ path: join(dir, 'b-board-rejected.png') });

    await row(carried.id).locator('[data-flag-field="due"]').fill('2026-10-20');
    await row(carried.id).locator('[data-flag-field="link"]').fill(link);
    await row(carried.id).locator('[data-flag-field="progress"]').selectOption('in progress');
    await row(carried.id).locator('[data-flag-action="plant"]').click();
    await viewWhere(a, 'the first flag planted', (v) => v.actions.some((x) => x.id === carried.id && x.stage === 'planted'));

    // T50: Sam suggested by last retro is not in the room; the select still offers him, and a past date only warns.
    const samOwner = row(samDraft.id).locator('[data-flag-field="owner"]');
    const samOptions = await samOwner.locator('option').allTextContents();
    if (!samOptions.includes('Sam (suggested)')) fail(`the carried flag's owner choices are ${JSON.stringify(samOptions)}`);
    await samOwner.selectOption({ label: 'Sam (suggested)' });
    await row(samDraft.id).locator('[data-flag-field="due"]').fill('2026-10-10');
    const pastWarning = await waitFor('the past-date warning', 5_000, async () => {
      const el = row(samDraft.id).locator('[data-flag-past]');
      return (await el.count()) ? (await el.innerText()).trim() : null;
    });
    await row(samDraft.id).screenshot({ path: join(dir, 'b-flag-suggested-past.png') });
    await row(samDraft.id).locator('[data-flag-action="plant"]').click();
    const samPlanted = (await viewWhere(a, 'the suggested-owner flag planted', (v) => v.actions.some((x) => x.id === samDraft.id && x.stage === 'planted'))).actions.find((x) => x.id === samDraft.id);
    if (samPlanted.owner !== 'suggested' || samPlanted.due !== '2026-10-10') fail(`the suggested-owner flag planted as ${JSON.stringify(samPlanted)}`);

    await b.locator('[data-board] [data-draft-new]').fill('Book a demo slot');
    await b.locator('[data-board] [data-draft-add]').click();
    const fresh = (await viewWhere(b, 'a third draft', (v) => v.actions.length === 3)).actions[2];
    const freshOptions = await row(fresh.id).locator('[data-flag-field="owner"] option').allTextContents();
    if (freshOptions.some((o) => o.includes('suggested'))) fail(`a new flag offers a suggested owner: ${JSON.stringify(freshOptions)}`);
    await waitFor('the new draft on B\'s board', 5_000, async () => (await row(fresh.id).count()) === 1);
    await row(fresh.id).locator('[data-flag-field="owner"]').selectOption({ label: 'Ana' });
    await row(fresh.id).locator('[data-flag-field="due"]').fill('2026-10-27');
    await row(fresh.id).locator('[data-flag-action="plant"]').click();
    const planted = await viewWhere(a, 'both flags planted', (v) => v.actions.every((x) => x.stage === 'planted'));
    await b.locator('[data-board] [data-actions]').scrollIntoViewIfNeeded();
    await b.screenshot({ path: join(dir, 'b-board-planted.png') });

    // The bar offers Spin as its soft primary until someone is chosen; it does not offer a re-spin,
    // so the further five spins that check the compass rule go straight to the room.
    const spins = [];
    for (let i = 0; i < 6; i++) {
      if (i === 0) await barClick(a, '[data-command="primary"][data-primary-type="next/spin"]');
      else await accepted(a, { type: 'next/spin' }, 'A');
      await settle(a, 400);
      const v = await retroView(a);
      if (v.nextFacilitator === null) fail(`spin ${i + 1} left no next facilitator`);
      spins.push(v.nextFacilitator);
    }
    if (spins.some((id) => id === ids.a)) fail('the compass picked the current facilitator');
    if (spins.some((id) => id !== ids.b && id !== ids.c)) fail(`the compass picked ${spins}`);
    const next = spins.at(-1);
    for (const k of ['b', 'c']) await viewWhere(pages[k], `${K(k)} sees the same next facilitator`, (v) => v.nextFacilitator === next);
    const nameOf = Object.fromEntries(Object.entries(ids).map(([k, id]) => [id, names[k][0]]));

    const spinGone = await waitFor('Spin leaving the bar once chosen', 5_000, async () => (await barOf(a, '[data-primary-type="next/spin"]').count()) === 0);
    // The export header is the Finish confirm's field; Not yet keeps it, and Copy export uses it.
    await barClick(a, 'finish');
    const headerField = barOf(a, '[data-confirm="finish"] [data-confirm-field="header"]');
    if ((await headerField.inputValue()) !== '') fail('the notes header does not start empty');
    await headerField.fill(header);
    await barConfirm(a, 'finish', { yes: false });
    const expected = [
      header,
      `Pair on the flaky tests | Cyd | 2026-10-20 | ${link} | in progress`,
      'Write the runbook | Sam | 2026-10-10 | - | not started',
      'Book a demo slot | Ana | 2026-10-27 | - | not started',
      `Next facilitator: ${nameOf[next]}`,
    ].join('\n');
    await barClick(a, 'copy-export');
    const copied = await waitFor('the clipboard holds the export', 5_000, async () => {
      const t = await a.evaluate(() => navigator.clipboard.readText());
      return t === expected ? t : null;
    });
    const copyLabel = (await barOf(a, 'copy-export').innerText()).trim();
    if (copyLabel !== 'Copied' || !spinGone) fail(`after Copy export the button reads "${copyLabel}"`);
    await a.screenshot({ path: join(dir, 'a-bar-wrapup.png') });

    const playerIds = new Set(Object.values(ids));
    const leaks = [];
    let viewFrames = 0;
    for (const k of Object.keys(frames)) {
      for (const f of frames[k].received) {
        if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: author field`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        viewFrames++;
        for (const card of [...v.cards, ...v.myCards]) {
          const raw = JSON.stringify(card);
          if ([...playerIds].some((id) => raw.includes(id))) leaks.push(`${k}: a card carries a player id`);
        }
        if (v.mood.mine !== null) leaks.push(`${k}: mood.mine ${v.mood.mine} without logging`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = {
      roomId: links.roomId,
      missingBefore,
      rejected: rejected.value,
      suggested: { options: samOptions, pastWarning: pastWarning.value, planted: samPlanted, freshOptions },
      actions: planted.actions,
      spins: spins.map((id) => nameOf[id]),
      expected,
      copied: copied.value,
      copyLabel,
      flagsOnBoard: await flagDom(b),
      frameChecks: { viewFrames, framesReceived: Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.received.length])) },
    };
    const result = { feature: 'flags', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (Object.values(errors).some((e) => e.length)) fail(`page errors:\n${Object.values(errors).flat().join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

/** The cluster panel as rendered: each theme box with its name and card ids, then the loose cards, ids sorted. */
async function clusterDom(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-board] [data-cluster]');
    if (!root) return null;
    const ids = (el) => [...el.querySelectorAll('[data-card]')].map((c) => c.getAttribute('data-card')).sort();
    return {
      themes: [...root.querySelectorAll('[data-theme]')].map((t) => ({
        id: t.getAttribute('data-theme'),
        name: t.querySelector('[data-theme-name]').value,
        count: Number(t.querySelector('[data-theme-count]').getAttribute('data-theme-count')),
        cards: ids(t),
      })),
      loose: ids(root.querySelector('[data-loose]')),
      text: root.innerText,
    };
  });
}

const groupingKey = (g) => JSON.stringify({ themes: g.themes.map((t) => ({ name: t.name, cards: [...t.cards].sort() })), loose: [...g.loose].sort() });

function viewGrouping(v) {
  return {
    themes: v.themes.map((t) => ({ name: t.name, cards: v.cards.filter((c) => c.theme === t.id).map((c) => c.id) })),
    loose: v.cards.filter((c) => c.theme === null).map((c) => c.id),
  };
}

const CLUSTER_VIEWPORT = { width: 1280, height: 1600 };

async function cluster(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const marker = (k, n) => `z${k}${n}${tag}`;
  const cards = [];
  const steps = [];
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    for (const [p, mood] of [[b, 1], [c, 3]]) await accepted(p, { type: 'mood/log', mood }, 'mood');

    for (const [k, p] of Object.entries(pages)) await openBoard(p, K(k));
    await barAdvance(a);
    await viewWhere(a, 'review in A', (v) => v.phase === 'review');
    await barAdvance(a);
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `gather in ${K(k)}`, (v) => v.phase === 'gather');
      await p.locator('[data-gather]').waitFor({ timeout: 5_000 });
    }

    const compose = async (k, n, column, phrase) => {
      const p = pages[k];
      const text = `${marker(k, n)} ${phrase}`;
      await p.locator(`[data-composer="${column}"]`).click();
      await p.keyboard.type(text);
      await p.keyboard.press('Enter');
      await viewWhere(p, `${K(k)}'s "${text}" accepted`, (v) => v.myCards.some((m) => m.text === text));
      cards.push({ k, n, column, text, marker: marker(k, n) });
    };
    await compose('a', 1, 'well', 'pairing on the hard bits');
    await compose('b', 1, 'improve', 'builds are slow');
    await compose('c', 1, 'improve', 'tests take an age');
    await compose('a', 2, 'improve', 'reviews waited for days');
    await compose('b', 2, 'ask', 'who owns the pipeline');
    await compose('c', 2, 'well', 'good docs');
    await compose('b', 3, 'well', 'calm releases');
    await compose('c', 3, 'ask', 'when is the next demo');
    if (await a.locator('[data-board] [data-cluster]').count()) fail('the cluster panel shows during gather');

    await barReveal(a);
    const revealed = (await viewWhere(a, 'the batch revealed in A', (v) => v.cards.length === cards.length)).cards;
    for (const x of cards) x.id = revealed.find((r) => r.text === x.text)?.id;
    await barAdvance(a);
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `cluster in ${K(k)}`, (v) => v.phase === 'cluster');
      await p.locator('[data-board] [data-cluster]').waitFor({ timeout: 5_000 });
    }
    // A mouse drag cannot scroll the board, so every card and theme must fit on screen at once.
    for (const p of Object.values(pages)) await p.setViewportSize(CLUSTER_VIEWPORT);
    const first = await clusterDom(a);
    if (first.themes.length !== 0 || first.loose.length !== cards.length) fail(`cluster opened with ${JSON.stringify(first)}`);
    const shown = cards.filter((x) => !first.text.includes(x.text));
    if (shown.length) fail(`the cluster panel lacks ${shown.map((x) => x.marker)}`);
    const named = ['Ana', 'Ben', 'Cyd'].filter((n) => new RegExp(`\\b${n}\\b`).test(first.text));
    if (named.length) fail(`the cluster panel names ${named.join(', ')}`);

    const id = (k, n) => cards.find((x) => x.k === k && x.n === n).id;
    const card = (cid) => `[data-board] [data-card="${cid}"]`;
    /** Waits until every page renders `want` and every view holds it, then returns A's rendering. */
    const expect = async (label, want) => {
      const key = groupingKey(want);
      let dom;
      for (const [k, p] of Object.entries(pages)) {
        dom = (await waitFor(`${K(k)} renders and holds ${label}`, 8_000, async () => {
          const d = await clusterDom(p);
          const v = await retroView(p);
          const counted = d?.themes.every((t) => t.count === t.cards.length);
          return d && counted && groupingKey(d) === key && groupingKey(viewGrouping(v)) === key ? d : null;
        })).value;
        if (k === 'a') steps.push({ label, grouping: want, dom });
      }
      return (await clusterDom(a)).themes;
    };
    // Grab near the card's top corner: its centre can sit on the Move to menu, which takes the press.
    const drag = async (p, from, to) => {
      await p.locator(from).dragTo(p.locator(to), { sourcePosition: { x: 12, y: 8 } });
    };
    const all = cards.map((x) => x.id);
    const others = (...keep) => all.filter((x) => !keep.includes(x));

    await drag(b, card(id('b', 1)), card(id('c', 1)));
    let themes = await expect('B dragged a card onto a card', { themes: [{ name: 'Theme 1', cards: [id('b', 1), id('c', 1)] }], loose: others(id('b', 1), id('c', 1)) });
    const t1 = themes[0].id;
    await drag(c, card(id('a', 1)), card(id('c', 2)));
    themes = await expect('C dragged a card onto another', {
      themes: [{ name: 'Theme 1', cards: [id('b', 1), id('c', 1)] }, { name: 'Theme 2', cards: [id('a', 1), id('c', 2)] }],
      loose: others(id('b', 1), id('c', 1), id('a', 1), id('c', 2)),
    });
    const t2 = themes[1].id;
    await drag(a, card(id('a', 2)), `[data-board] [data-theme="${t1}"] [data-theme-count]`);
    await expect('A dragged a card onto theme 1', {
      themes: [{ name: 'Theme 1', cards: [id('b', 1), id('c', 1), id('a', 2)] }, { name: 'Theme 2', cards: [id('a', 1), id('c', 2)] }],
      loose: others(id('b', 1), id('c', 1), id('a', 2), id('a', 1), id('c', 2)),
    });

    const rename = b.locator(`[data-board] [data-theme="${t1}"] [data-theme-name]`);
    await rename.click();
    const renameInput = await input(b);
    if (renameInput.mode !== 'typing' || renameInput.from !== 'board') fail(`a focused theme name left the input in ${JSON.stringify(renameInput)}`);
    await rename.fill('Throwaway');
    await b.keyboard.press('Escape');
    await settle(b, 300);
    const afterEscape = { value: await rename.inputValue(), input: await input(b) };
    if (afterEscape.value !== 'Theme 1' || afterEscape.input.mode !== 'board') fail(`Escape in the theme name left ${JSON.stringify(afterEscape)}`);
    await rename.click();
    await rename.fill('Slow feedback');
    await b.keyboard.press('Enter');
    await expect('B renamed theme 1', {
      themes: [{ name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2)] }, { name: 'Theme 2', cards: [id('a', 1), id('c', 2)] }],
      loose: others(id('b', 1), id('c', 1), id('a', 2), id('a', 1), id('c', 2)),
    });

    await c.locator(`[data-board] [data-theme="${t2}"] [data-theme-merge]`).selectOption({ label: 'Slow feedback' });
    await expect('C merged theme 2 into theme 1', {
      themes: [{ name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2), id('a', 1), id('c', 2)] }],
      loose: [id('b', 2), id('b', 3), id('c', 3)],
    });

    await drag(a, card(id('a', 1)), '[data-board] [data-loose] h3');
    await expect('A dragged a card out to the loose area', {
      themes: [{ name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2), id('c', 2)] }],
      loose: [id('a', 1), id('b', 2), id('b', 3), id('c', 3)],
    });

    const menu = b.locator(`${card(id('b', 2))} [data-card-move]`);
    await menu.focus();
    await menu.selectOption({ label: 'Slow feedback' });
    await expect('B moved a card with the Move to menu', {
      themes: [{ name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2), id('c', 2), id('b', 2)] }],
      loose: [id('a', 1), id('b', 3), id('c', 3)],
    });
    const refocused = await waitFor('focus back on the moved card menu', 3_000, () =>
      b.evaluate((cid) => document.activeElement?.matches(`[data-card="${cid}"] [data-card-move]`) || null, id('b', 2)),
    );

    await drag(c, card(id('c', 3)), card(id('a', 1)));
    themes = await expect('C started a second theme', {
      themes: [{ name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2), id('c', 2), id('b', 2)] }, { name: 'Theme 2', cards: [id('a', 1), id('c', 3)] }],
      loose: [id('b', 3)],
    });
    const t3 = themes[1].id;
    for (const [k, p] of Object.entries(pages)) await boardShotCluster(p, join(dir, `${k}-grouped.png`), `${K(k)} grouped`);

    // T50: the last loose card has nobody to pair with; New theme gives it a theme of its own.
    const soloMenu = a.locator(`${card(id('b', 3))} [data-card-move]`);
    const soloOptions = await soloMenu.locator('option').allTextContents();
    if (!soloOptions.includes('New theme')) fail(`the lone card's Move to menu offers ${JSON.stringify(soloOptions)}`);
    await soloMenu.selectOption({ label: 'New theme' });
    await expect('A gave the last loose card a theme of its own', {
      themes: [
        { name: 'Slow feedback', cards: [id('b', 1), id('c', 1), id('a', 2), id('c', 2), id('b', 2)] },
        { name: 'Theme 2', cards: [id('a', 1), id('c', 3)] },
        { name: 'Theme 3', cards: [id('b', 3)] },
      ],
      loose: [],
    });
    const soloAfter = await a.locator(`${card(id('b', 3))} [data-card-move] option`).allTextContents();
    if (soloAfter.includes('New theme')) fail('a card alone in its theme is still offered New theme');

    const raced = id('b', 3);
    const raceStart = Date.now();
    await Promise.all([
      b.locator(`${card(raced)} [data-card-move]`).selectOption({ label: 'Slow feedback' }),
      c.locator(`${card(raced)} [data-card-move]`).selectOption({ label: 'Theme 2' }),
    ]);
    const landed = (k) => {
      const seq = [];
      for (const v of viewsIn(frames[k].received.filter((f) => f.at >= raceStart))) {
        const t = v.cards.find((x) => x.id === raced)?.theme ?? null;
        if (seq.at(-1) !== t) seq.push(t);
      }
      return seq;
    };
    await waitFor('both race moves applied', 8_000, () => landed('b').length === 2 && landed('c').length === 2);
    await settle(a, 500);
    const race = { b: landed('b'), c: landed('c'), a: landed('a') };
    const winner = race.b.at(-1);
    if (JSON.stringify(race.b) !== JSON.stringify(race.c) || JSON.stringify(race.a) !== JSON.stringify(race.b)) fail(`the clients saw the race land in different orders: ${JSON.stringify(race)}`);
    if (![t1, t3].includes(winner) || race.b[0] === winner) fail(`the race ended on ${winner} after ${JSON.stringify(race.b)}`);
    const base = [id('b', 1), id('c', 1), id('a', 2), id('c', 2), id('b', 2)];
    await expect('the race settled on the later move', {
      themes: [
        { name: 'Slow feedback', cards: winner === t1 ? [...base, raced] : base },
        { name: 'Theme 2', cards: winner === t3 ? [id('a', 1), id('c', 3), raced] : [id('a', 1), id('c', 3)] },
      ],
      loose: [],
    });

    const asked = id('b', 1);
    const askedText = cards.find((x) => x.id === asked).text;
    const pingStart = Date.now();
    await c.locator(`${card(asked)} [data-card-clarify]`).click();
    await waitFor('the Asked state on C', 3_000, async () => (await c.locator(`${card(asked)} [data-card-clarify]`).textContent()).trim() === 'Asked');
    const nudge = b.locator('[data-board] [data-nudge]');
    await nudge.waitFor({ timeout: 5_000 });
    const nudgeText = (await nudge.innerText()).trim();
    // Authors are not revealed here, so neither the notice nor the frame may say which card.
    if (!nudgeText.startsWith('Someone asked you to say more about one of your cards.') || nudgeText.includes(askedText)) fail(`B's nudge reads "${nudgeText}"`);
    if (/\b(Ana|Ben|Cyd)\b/.test(nudgeText)) fail(`B's nudge names someone: "${nudgeText}"`);
    await b.screenshot({ path: join(dir, 'b-nudge-board.png') });
    await settle(a, 1_500);
    const after = (k) => frames[k].received.filter((f) => f.at >= pingStart && f.msg?.type !== 'snapshot');
    const nudges = { a: [], b: [], c: [] };
    for (const k of ['a', 'b', 'c']) for (const f of frames[k].received) if (f.msg?.type === 'nudge') nudges[k].push(f.msg);
    if ((await nudge.getAttribute('data-nudge')) !== '') fail(`B's nudge element names a card: ${await nudge.getAttribute('data-nudge')}`);
    if (nudges.b.length !== 1 || JSON.stringify(nudges.b[0]) !== JSON.stringify({ type: 'nudge', cardId: null })) fail(`B received nudges ${JSON.stringify(nudges.b)}`);
    if (nudges.a.length || nudges.c.length) fail(`a nudge reached A or C: ${JSON.stringify(nudges)}`);
    const pingFrames = { a: after('a').map((f) => f.msg.type), b: after('b').map((f) => f.msg.type), c: after('c').map((f) => f.msg.type) };
    if (pingFrames.a.length !== 0 || pingFrames.c.join() !== 'ack' || pingFrames.b.join() !== 'nudge') fail(`the ping sent ${JSON.stringify(pingFrames)}`);
    for (const k of ['a', 'c']) {
      for (const f of frames[k].received.filter((x) => x.at >= pingStart)) {
        if (f.raw.includes(asked) && f.raw.includes(ids.b)) fail(`${K(k)} received a frame naming B with the asked card`);
      }
      if (await pages[k].locator('[data-nudge]').count()) fail(`${K(k)} shows a nudge`);
    }
    await closeBoard(b);
    const outside = b.locator('[data-hud] [data-nudge]');
    await outside.waitFor({ timeout: 5_000 });
    if (await b.locator('[data-board] [data-nudge]').count()) fail('the nudge is still inside the closed board');
    await b.screenshot({ path: join(dir, 'b-nudge-island.png') });
    await outside.locator('[data-nudge-dismiss]').click();
    await waitFor('the nudge dismissed', 3_000, async () => (await b.locator('[data-nudge]').count()) === 0);

    const playerIds = new Set(Object.values(ids));
    for (const k of ['a', 'b', 'c']) for (const v of viewsIn(frames[k].received)) for (const p of v.players) playerIds.add(p.id);
    const leaks = [];
    const counted = { viewFrames: 0, cardEntries: 0, markerHits: 0 };
    for (const k of ['a', 'b', 'c']) {
      const ownMood = k === 'b' ? 1 : k === 'c' ? 3 : null;
      for (const f of frames[k].received) {
        if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: author field`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        for (const x of cards) {
          if (x.k === k || !f.raw.includes(x.marker)) continue;
          counted.markerHits++;
          if (!v || !v.cards.some((cv) => cv.text.includes(x.marker))) leaks.push(`${k}: ${x.marker} before its reveal`);
        }
        if (!v) continue;
        counted.viewFrames++;
        for (const entry of [...v.cards, ...v.myCards, ...v.themes]) {
          counted.cardEntries++;
          const raw = JSON.stringify(entry);
          if ([...playerIds].some((pid) => raw.includes(pid))) leaks.push(`${k}: a card or theme carries a player id`);
        }
        if (v.mood.mine !== null && v.mood.mine !== ownMood) leaks.push(`${k}: mood.mine ${v.mood.mine}`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = {
      roomId: links.roomId,
      steps: steps.map((s) => s.label),
      final: steps.at(-1).dom.themes.map((t) => ({ name: t.name, cards: t.cards.length })),
      renameEscape: afterEscape,
      keyboardRefocus: Boolean(refocused.value),
      race: { card: raced, seen: race, winner: winner === t1 ? 'Slow feedback' : 'Theme 2' },
      clarify: { card: asked, nudgeText, pingFrames },
      frameChecks: { ...counted, framesReceived: { a: frames.a.received.length, b: frames.b.received.length, c: frames.c.received.length } },
    };
    const result = { feature: 'cluster', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, cards, steps, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

// The cluster board covers the island, so its proof is the column colours on the cards.
async function boardShotCluster(page, path, label) {
  await page.locator('[data-board] [data-cluster]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const png = PNG.sync.read(await page.screenshot({ path }));
  const counts = { well: 0, improve: 0, ask: 0 };
  for (let i = 0; i < png.data.length; i += 8) {
    const rgb = [png.data[i], png.data[i + 1], png.data[i + 2]];
    for (const col of GATHER_COLUMNS) if (near(rgb, COLUMN_RGB[col], 6)) counts[col]++;
  }
  const total = counts.well + counts.improve + counts.ask;
  if (total < 300) fail(`${label}: the card column colours show in only ${total} samples`);
  return counts;
}

async function voteDom(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-board] [data-vote]');
    if (!root) return null;
    const mine = {};
    for (const el of root.querySelectorAll('[data-vote-theme]')) mine[el.getAttribute('data-vote-theme')] = Number(el.querySelector('[data-vote-mine]').getAttribute('data-vote-mine'));
    const left = root.querySelector('[data-vote-left]')?.getAttribute('data-vote-left');
    const ranking = [...root.querySelectorAll('[data-rank-theme]')].map((el) => ({ theme: el.getAttribute('data-rank-theme'), tally: Number(el.querySelector('[data-rank-tally]').getAttribute('data-rank-tally')), standing: el.getAttribute('data-standing') }));
    const rule = root.querySelector('[data-tie-rule]');
    return { state: root.getAttribute('data-vote'), mine, left: left === undefined ? null : Number(left), ranking, ruleShown: Boolean(rule && rule.getClientRects().length && rule.textContent.trim()) };
  });
}

// The banner's clock for players; the facilitator's one clock is the command bar's (T64).
const topicDom = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-board] [data-topic]');
    if (!el) return null;
    const banner = el.querySelector('[data-topic-remaining]');
    const bar = document.querySelector('[data-command-bar] [data-timer][data-timer-of="topic"]');
    const remaining = (banner ?? bar)?.textContent.replace('Time left', '').trim() ?? null;
    return { theme: el.querySelector('[data-topic-theme]').textContent.trim(), remaining, clock: banner ? 'banner' : bar ? 'bar' : null, over: el.getAttribute('data-topic-over') };
  });

async function aimAtTower(page) {
  await relock(page);
  await firstPerson(page);
  const [x, , z] = await position(page);
  const { towers, cubes } = await page.evaluate(() => window.__world());
  const tower = [...towers].sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
  if (!tower) fail('no tower to aim at');
  const base = Math.min(...cubes.filter((c) => tower.cards.includes(c.id)).map((c) => c.y)) - TOWER_BLOCK / 2;
  await face(page, tower);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    (t) => {
      const [px, , pz] = window.__player.position();
      return Math.hypot(t.x - px, t.z - pz) < 3.2;
    },
    tower,
    { polling: 'raf', timeout: 8000 },
  ).finally(() => page.keyboard.up('KeyW'));
  await settle(page, 300);
  const [px, , pz] = await position(page);
  const d = Math.hypot(px - tower.x, pz - tower.z);
  const edge = { x: tower.x + ((px - tower.x) / d) * 1.2, y: base, z: tower.z + ((pz - tower.z) / d) * 1.2 };
  await face(page, edge, { pitch: true });
  const aim = (await waitFor('the aim on a tower pad', 3_000, () => page.evaluate(() => (window.__aim()?.kind === 'tower' ? window.__aim() : null)))).value;
  return { tower: { x: tower.x, z: tower.z }, aim };
}

const TOWER_BLOCK = 1.15;

async function voting(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const texts = { a: [], b: [], c: [] };
  const history = { a: [[]], b: [[]], c: [[]] };
  const checks = {};
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else if (k === 'b') {
        const at = new URL(links.playerLink);
        at.search = '?at=ridge';
        await pages[k].goto(at.toString());
      } else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);

    const advance = async (phase) => {
      await accepted(a, { type: 'phase/advance' }, 'A');
      for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${phase} in ${K(k)}`, (v) => v.phase === phase);
    };
    await advance('review');
    await advance('gather');
    for (const k of ['a', 'b', 'c']) {
      for (const phrase of ['slow builds', 'calm releases', 'unclear owners']) {
        const text = `v${k}${texts[k].length}${tag} ${phrase}`;
        await accepted(pages[k], { type: 'card/add', column: 'well', text }, K(k));
        texts[k].push(text);
      }
    }
    await accepted(a, { type: 'cards/reveal', force: false }, 'A');
    const revealed = (await viewWhere(a, 'nine cards revealed in A', (v) => v.cards.length === 9)).cards.map((x) => x.id);
    await advance('cluster');
    const themeNames = ['Flow', 'Clarity', 'Tooling', 'Focus'];
    for (const [i, name] of themeNames.entries()) {
      await accepted(a, { type: 'theme/create', name, cards: [revealed[2 * i], revealed[2 * i + 1]] }, 'A');
    }
    const themes = (await viewWhere(a, 'four themes in A', (v) => v.themes.length === 4)).themes.map((t) => t.id);
    const nameOf = Object.fromEntries(themes.map((t, i) => [t, themeNames[i]]));
    await advance('vote');

    const mineNow = async (k) => sorted((await retroView(pages[k])).votes.mine);
    const settled = async (k, want, what) => {
      await viewWhere(pages[k], `${K(k)} ${what}`, (v) => JSON.stringify(sorted(v.votes.mine)) === JSON.stringify(sorted(want)));
      history[k].push(sorted(want));
    };

    const world = await aimAtTower(b);
    const aimed = world.aim.id;
    const prompt = (await b.locator('[data-vote-prompt]').textContent()).trim();
    if (prompt !== `E: drop a pebble on ${nameOf[aimed]} (3 left). Q: take one back`) fail(`B's tower prompt reads "${prompt}"`);
    await b.screenshot({ path: join(dir, 'b-aim-tower.png') });
    await b.keyboard.press('KeyE');
    await settled('b', [aimed], 'cast by E at a tower');
    if (await boardOpenNow(b)) fail('E at a tower opened the board as well as casting');
    await b.keyboard.press('KeyQ');
    await settled('b', [], 'took back by Q at a tower');
    await b.keyboard.press('KeyE');
    await settled('b', [aimed], 'cast again by E at a tower');
    checks.world = { aim: world.aim, prompt, mine: await mineNow('b') };
    await waitFor("B's world pebble", 5_000, async () => (await b.evaluate(() => window.__world().pebbles)).join() === aimed);

    for (const [k, p] of Object.entries(pages)) {
      await openBoard(p, K(k));
      await p.locator('[data-board] [data-vote="open"]').waitFor({ timeout: 5_000 });
    }
    const click = async (k, theme, action) => {
      await pages[k].locator(`[data-board] [data-vote-theme="${theme}"] [data-vote-${action}]`).click();
    };
    await click('b', aimed, 'take');
    await settled('b', [], 'took back the world pebble on the board');

    const [t1, t2, t3, t4] = themes;
    const plan = {
      a: { cast: [t1, t1, t3], take: t3, recast: t2 },
      b: { cast: [t2, t4, t4], take: t4, recast: t3 },
      c: { cast: [t3, t1, t1], take: t1, recast: t4 },
    };
    const finalMine = {};
    for (const [k, { cast, take, recast }] of Object.entries(plan)) {
      const mine = [];
      for (const t of cast) {
        await click(k, t, 'cast');
        mine.push(t);
        await settled(k, mine, `cast ${mine.length} on the board`);
      }
      const dom = await voteDom(pages[k]);
      if (dom.left !== 0) fail(`${K(k)}'s board shows ${dom.left} pebbles left with three down`);
      if (!(await pages[k].locator(`[data-board] [data-vote-theme="${t1}"] [data-vote-cast]`).isDisabled())) fail(`${K(k)} can still cast with no pebbles left`);
      if (k === 'a') {
        // T50: disabled must also look disabled, for Drop with none left and Take with none on the theme.
        const look = (sel) => a.locator(`[data-board] [data-vote-theme="${t4}"] ${sel}`).evaluate((el) => ({ disabled: el.disabled, opacity: Number(getComputedStyle(el).opacity) }));
        checks.disabledLook = { cast: await look('[data-vote-cast]'), take: await look('[data-vote-take]') };
        for (const [what, l] of Object.entries(checks.disabledLook)) if (!l.disabled || l.opacity > 0.6) fail(`A's ${what} button on an empty theme reads ${JSON.stringify(l)}`);
        checks.ungrouped = await a.locator('[data-board] [data-vote-ungrouped]').getAttribute('data-vote-ungrouped');
        if (checks.ungrouped !== '1') fail(`the vote panel counts ${checks.ungrouped} ungrouped cards, expected 1`);
      }
      await click(k, take, 'take');
      mine.splice(mine.indexOf(take), 1);
      await settled(k, mine, 'took one back on the board');
      await click(k, recast, 'cast');
      mine.push(recast);
      await settled(k, mine, 'cast again on the board');
      finalMine[k] = sorted(mine);
    }

    checks.boardMine = {};
    for (const [k, p] of Object.entries(pages)) {
      const dom = (await waitFor(`${K(k)}'s vote panel to settle`, 5_000, async () => {
        const d = await voteDom(p);
        const want = Object.fromEntries(themes.map((t) => [t, finalMine[k].filter((x) => x === t).length]));
        return d && d.left === 0 && JSON.stringify(d.mine) === JSON.stringify(want) ? d : null;
      })).value;
      checks.boardMine[k] = dom.mine;
      await p.locator('[data-board] [data-vote]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await p.screenshot({ path: join(dir, `${k}-vote-open.png`) });
    }
    await barDrawer(a);
    const spent = (await waitFor('the spent check at three', 5_000, async () => {
      const el = barOf(a, '[data-run-check="spent"]');
      return (await el.getAttribute('data-ok')) === 'true' ? (await el.locator('span').nth(1).textContent()).trim() : null;
    })).value;
    if (spent !== '3 of 3 have spent all 3 pebbles') fail(`the spent check reads "${spent}"`);
    checks.spent = spent;
    // Everyone has voted, so the confirm must name the open vote and not a count of nobody.
    await barPress(a, 'next');
    checks.openVoteAdvance = await barConfirm(a, 'advanceNotReady', { yes: false });
    if (checks.openVoteAdvance !== 'Voting is still open. Move on anyway?') fail(`Next with every pebble spent asked "${checks.openVoteAdvance}"`);
    await barDrawer(a);

    const closeMark = Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.received.length]));
    checks.beforeClose = {};
    for (const k of ['a', 'b', 'c']) {
      const before = frames[k].received.slice(0, closeMark[k]);
      const bad = [];
      let views = 0;
      for (const f of before) {
        for (const key of ['tallies', 'order', 'agenda']) if (f.raw.includes(`"${key}"`)) bad.push(`"${key}" in a ${f.msg?.type} frame`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        views++;
        const keys = Object.keys(v.votes).sort().join();
        if (keys !== 'kind,mine,spent') bad.push(`votes carries ${keys}`);
        if (!history[k].some((h) => JSON.stringify(h) === JSON.stringify(sorted(v.votes.mine)))) bad.push(`votes.mine ${JSON.stringify(v.votes.mine)} was never ${K(k)}'s`);
      }
      if (bad.length) fail(`${K(k)} before close: ${[...new Set(bad)].join(', ')}`);
      checks.beforeClose[k] = { frames: before.length, views };
    }

    await barClick(a, '[data-command="primary"][data-primary-type="voting/close"]');
    const tally = Object.fromEntries(themes.map((t) => [t, Object.values(finalMine).flat().filter((x) => x === t).length]));
    const order = [...themes].sort((p, q) => tally[q] - tally[p] || themes.indexOf(p) - themes.indexOf(q));
    checks.afterClose = {};
    for (const [k, p] of Object.entries(pages)) {
      const dom = (await waitFor(`${K(k)}'s ranking`, 5_000, async () => {
        const d = await voteDom(p);
        return d?.state === 'closed' && d.ranking.length === themes.length ? d : null;
      })).value;
      const got = dom.ranking.map((r) => [r.theme, r.tally]);
      const want = order.map((t) => [t, tally[t]]);
      if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${K(k)} ranks ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
      if (!dom.ruleShown) fail(`${K(k)} shows no tie rule next to the ranking`);
      const v = await retroView(p);
      if (JSON.stringify(v.votes.tallies) !== JSON.stringify(Object.fromEntries(themes.map((t) => [t, tally[t]])))) fail(`${K(k)}'s view tallies ${JSON.stringify(v.votes.tallies)}`);
      checks.afterClose[k] = { ranking: dom.ranking, agenda: v.votes.agenda };
      await p.locator('[data-board] [data-vote]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await p.screenshot({ path: join(dir, `${k}-vote-closed.png`) });
    }
    checks.closedBar = { closePrimary: await barOf(a, '[data-primary-type="voting/close"]').count(), closedCheck: await barOf(a, '[data-run-check="closed"]').getAttribute('data-ok') };
    if (checks.closedBar.closePrimary !== 0 || checks.closedBar.closedCheck !== 'true') fail(`after the close the bar shows ${JSON.stringify(checks.closedBar)}`);

    const first = order[0];
    const clock = (s) => {
      const m = /^(\d+):(\d\d)$/.exec(s);
      return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
    };
    const topicEverywhere = async (what, lo, hi, theme = first) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        out[k] = (await waitFor(`${K(k)}'s topic ${what}`, 5_000, async () => {
          const t = await topicDom(p);
          const s = t && clock(t.remaining);
          // One clock each: the bar's for the facilitator, the banner's for players.
          return t && t.theme === nameOf[theme] && t.over === 'false' && t.clock === (k === 'a' ? 'bar' : 'banner') && s >= lo && s <= hi ? t : null;
        })).value;
      }
      return out;
    };
    // The primary starts the agenda in order, so the top theme comes first.
    const startPrimary = barOf(a, '[data-command="primary"][data-primary-type="topic/start"]');
    checks.startLabel = (await startPrimary.textContent()).trim();
    if (checks.startLabel !== `Start topic: ${nameOf[first]}`) fail(`the primary reads "${checks.startLabel}"`);
    await startPrimary.click();
    checks.topicStarted = await topicEverywhere('near six minutes', 350, 360);
    const started = (await retroView(a)).topic;
    if (started.durationMs !== 6 * 60_000) fail(`a topic starts with ${started.durationMs} ms`);
    const inTheme = (await retroView(a)).cards.filter((x) => x.theme === first).map((x) => x.text).sort();
    for (const [k, p] of Object.entries(pages)) {
      const listed = (await p.locator(`[data-board] [data-topic-cards="${first}"] [data-topic-card]`).allInnerTexts()).map((t) => t.split('\n').at(-1).trim()).sort();
      if (JSON.stringify(listed) !== JSON.stringify(inTheme)) fail(`${K(k)} lists ${JSON.stringify(listed)} under Discussing now, expected ${JSON.stringify(inTheme)}`);
    }
    checks.topicCards = inTheme;
    for (const [k, p] of Object.entries(pages)) await p.screenshot({ path: join(dir, `${k}-topic.png`) });
    // The bar's +1 extends the running topic by one minute.
    await barClick(a, 'extend');
    checks.topicExtended = await topicEverywhere('near seven minutes', 410, 420);
    const extended = (await retroView(a)).topic;
    if (extended.durationMs !== 7 * 60_000 || extended.endsAt - started.endsAt !== 60_000) fail(`extend gave ${JSON.stringify(extended)} from ${JSON.stringify(started)}`);
    await barClick(a, '[data-command="primary"][data-primary-type="topic/end"]');
    for (const [k, p] of Object.entries(pages)) {
      await waitFor(`${K(k)}'s topic cleared`, 5_000, async () => (await topicDom(p)) === null);
      await viewWhere(p, `${K(k)} with ${nameOf[first]} discussed`, (v) => v.topic === null && v.discussed.includes(first));
    }
    // T50: a topic running when the phase moves on ends with it, banner and clock included.
    // The bar starts the next agenda theme; Next with topics left asks first.
    await barClick(a, '[data-command="primary"][data-primary-type="topic/start"]');
    const second = (await viewWhere(a, 'the second topic', (v) => v.topic !== null)).topic.theme;
    if (second === first) fail('the primary restarted a discussed topic');
    await topicEverywhere('second', 350, 360, second);
    await barAdvance(a);
    for (const [k, p] of Object.entries(pages)) {
      const v = await viewWhere(p, `${K(k)} in actions with no topic`, (x) => x.phase === 'actions' && x.topic === null);
      await waitFor(`${K(k)}'s banner gone in actions`, 5_000, async () => (await p.locator('[data-board] [data-topic]').count()) === 0);
      if (v.discussed.filter((t) => t === first).length !== 1 || v.discussed.filter((t) => t === second).length !== 1) fail(`${K(k)}'s discussed list is ${JSON.stringify(v.discussed)}`);
    }
    await a.screenshot({ path: join(dir, 'a-actions-no-topic.png') });
    checks.topicEndsWithPhase = true;

    const secrets = new Set([links.token, createHash('sha256').update(links.token).digest('hex')]);
    for (const p of Object.values(pages)) for (const t of await storedTokens(p)) secrets.add(t);
    const playerIds = new Set(Object.values(ids));
    checks.frames = {};
    const leaks = [];
    for (const k of ['a', 'b', 'c']) {
      const found = frameLeaks(k, frames[k].received, {
        secrets: [...secrets],
        playerIds: [...playerIds],
        othersTexts: Object.entries(texts).filter(([j]) => j !== k).flatMap(([, t]) => t),
        ownMoods: [],
      });
      leaks.push(...found.leaks);
      for (const v of viewsIn(frames[k].received)) {
        const raw = JSON.stringify([v.votes, v.themes, v.topic, v.discussed]);
        if ([...playerIds].some((id) => raw.includes(id))) leaks.push(`${k}: votes, themes or topic carry a player id`);
      }
      checks.frames[k] = { received: frames[k].received.length, cards: found.cards, textHits: found.textHits };
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = { roomId: links.roomId, world: checks.world, spent, order: order.map((t) => nameOf[t]), tallies: order.map((t) => tally[t]), beforeClose: checks.beforeClose, frameChecks: checks.frames };
    const result = { feature: 'voting', url: links.playerLink, ...summary, checks, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, history: history[k], sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

const TRIO = [
  { key: 'a', name: 'Ana', colour: 'coral' },
  { key: 'b', name: 'Ben', colour: 'sky' },
  { key: 'c', name: 'Cal', colour: 'mint' },
];

// Three players in one room, spread out ahead of Ana so her orbit camera frames all three.
async function joinTrio(browser, url) {
  const errors = { a: [], b: [], c: [] };
  const pages = {};
  let roomUrl = url.replace(/#.*$/, '');
  for (const p of TRIO) {
    const ctx = await newContext(browser, url);
    if (p.key === 'a') await ctx.addInitScript(countFrameWork);
    const page = await ctx.newPage();
    watchErrors(page, errors[p.key]);
    await page.goto(roomUrl);
    if (p.key === 'a') {
      await page.getByText('Share this link with your team').waitFor({ timeout: 15_000 });
      roomUrl = page.url();
    }
    await joinIsland(page, p.name, p.colour);
    pages[p.key] = page;
  }
  for (const page of Object.values(pages)) await waitFor('two remotes', 15_000, () => page.evaluate(() => window.__room?.remotes().length === 2));
  await focus(pages.b);
  await hold(pages.b, 'KeyW', 350);
  await hold(pages.b, 'KeyA', 250);
  await focus(pages.c);
  await hold(pages.c, 'KeyW', 350);
  await hold(pages.c, 'KeyD', 250);
  await focus(pages.a);
  if ((await pages.a.evaluate(() => window.__camera.mode())) !== 'orbit') await pages.a.keyboard.press('KeyV');
  await settle(pages.a, 1000);
  return { pages, errors, roomUrl };
}

// Counts WebGL draw calls and the time spent inside requestAnimationFrame callbacks, the
// two costs of a frame that do not move with how loaded the machine is.
function countFrameWork() {
  const work = (window.__frameWork = { draws: 0, rafMs: 0 });
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const original = proto[name];
      if (!original) continue;
      proto[name] = function (...args) {
        work.draws++;
        return original.apply(this, args);
      };
    }
  }
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      const start = performance.now();
      try {
        cb(t);
      } finally {
        work.rafMs += performance.now() - start;
      }
    });
}

async function frameTimes(page, ms) {
  return page.evaluate(
    (ms) =>
      new Promise((res) => {
        const gaps = [];
        const work = window.__frameWork;
        const before = { draws: work.draws, rafMs: work.rafMs };
        let last = performance.now();
        const end = last + ms;
        const tick = (now) => {
          gaps.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(tick);
          else {
            const s = [...gaps].sort((x, y) => x - y);
            const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
            res({ drawsPerFrame: (work.draws - before.draws) / gaps.length, rafMsPerFrame: (work.rafMs - before.rafMs) / gaps.length, frames: gaps.length, meanMs: gaps.reduce((x, y) => x + y, 0) / gaps.length, p50Ms: q(0.5), p95Ms: q(0.95), maxMs: s[s.length - 1] });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

async function threePlayerFrameTime(url, dir) {
  const browser = await launchBrowser();
  try {
    const { pages, errors } = await joinTrio(browser, url);
    await settle(pages.a, 2000);
    const runs = [];
    for (let i = 0; i < 5; i++) runs.push(await frameTimes(pages.a, 5000));
    await pages.a.screenshot({ path: join(dir, 'a-orbit.png') });
    const median = (k) => [...runs.map((r) => r[k])].sort((x, y) => x - y)[2];
    const summary = { drawsPerFrame: median('drawsPerFrame'), rafMsPerFrame: median('rafMsPerFrame'), meanMs: median('meanMs'), p95Ms: median('p95Ms'), loadAverage: loadavg()[0] };
    const result = finish(dir, { feature: 'three-player-frame-time', url, runs, summary, errors: [...errors.a, ...errors.b, ...errors.c] });
    result.summary = summary;
    return result;
  } finally {
    await browser.close();
  }
}

async function characters(page) {
  return page.evaluate(() => window.__characters());
}

async function houseHead(url, dir) {
  const browser = await launchBrowser();
  try {
    const devErrors = [];
    const dev = await browser.newPage({ viewport: VIEWPORT });
    watchErrors(dev, devErrors);
    await dev.goto(`${url.replace(/#.*$/, '')}#/dev/character`);
    await waitFor('the character lineup', 30_000, () => dev.evaluate(() => window.__character?.ready === true));
    await settle(dev, 1500);
    await dev.screenshot({ path: join(dir, 'dev-lineup.png') });
    await dev.close();

    const { pages, errors } = await joinTrio(browser, url);
    const { a, b, c } = pages;
    await a.mouse.wheel(0, -1000);
    await settle(a, 1000);
    const seen = await waitFor('three characters in A', 10_000, async () => {
      const list = await characters(a);
      return list.length === 3 ? list : null;
    });
    if (new Set(seen.value.map((ch) => ch.colour)).size !== 3) fail(`A draws ${JSON.stringify(seen.value)}, not three colours`);

    for (const p of [b, c, a]) await focus(p);
    for (const p of [a, b, c]) await p.keyboard.down('KeyW');
    const walking = await waitFor('all three walking in A', 3_000, async () => {
      const list = await characters(a);
      return list.every((ch) => ch.locomotion === 'walk') ? list : null;
    });
    await a.screenshot({ path: join(dir, 'a-all-walking.png') });
    for (const p of [a, b, c]) await p.keyboard.up('KeyW');
    await settle(a, 1500);

    // Held Space hops again on every landing, so a slow page still samples Ben in the air.
    await b.keyboard.down('Space');
    const jump = await waitFor("Ben's jump in A", 10_000, async () => {
      const ben = (await characters(a)).find((ch) => ch.name === 'Ben');
      return ben?.locomotion === 'jump' ? ben : null;
    });
    await a.screenshot({ path: join(dir, 'a-ben-jumping.png') });
    await b.keyboard.up('Space');
    await settle(a, 1500);

    const act = await waitFor('a player mid-act in A', 30_000, async () => {
      const list = await characters(a);
      return list.find((ch) => ch.locomotion === 'idle' && ch.act && ch.actProgress > 0.3 && ch.actProgress < 0.7) ?? null;
    });
    await a.screenshot({ path: join(dir, 'a-mid-act.png') });
    const actsOverTime = [];
    for (let i = 0; i < 8; i++) {
      actsOverTime.push((await characters(a)).map((ch) => `${ch.name}:${ch.act ?? '-'}`));
      await a.waitForTimeout(1000);
    }
    const tags = {};
    for (const n of ['Ana', 'Ben', 'Cal']) tags[n] = await a.getByText(n, { exact: true }).first().isVisible();

    const result = finish(dir, {
      feature: 'house-head',
      url,
      seen: seen.value,
      walking: walking.value,
      jump: jump.value,
      act: act.value,
      actsOverTime,
      tags,
      errors: [...devErrors, ...errors.a, ...errors.b, ...errors.c],
    });
    if (!tags.Ben || !tags.Cal) fail(`remote name tags not visible: ${JSON.stringify(tags)}`);
    result.summary = { act: act.value, jump: jump.value.name };
    return result;
  } finally {
    await browser.close();
  }
}

const PAPER = [0xff, 0xfd, 0xf6];

/** Share of the frame that is the printout's paper colour. */
function paperShare(buffer) {
  const png = PNG.sync.read(buffer);
  let paper = 0;
  let samples = 0;
  for (let y = 0; y < png.height; y += 4) {
    for (let x = 0; x < png.width; x += 4) {
      const i = (png.width * y + x) * 4;
      samples++;
      if (near([png.data[i], png.data[i + 1], png.data[i + 2]], PAPER, 40)) paper++;
    }
  }
  return paper / samples;
}

const printout = (page) => page.evaluate(() => window.__world().notes);

// Mirrors CLOUD_SPOT in src/world/printout.ts: where the cloud hangs, beside the summit.
const UP_TRAIL = (() => {
  const dx = STOPS.summit.x - STOPS.ridge.x;
  const dz = STOPS.summit.z - STOPS.ridge.z;
  const len = Math.hypot(dx, dz);
  return { x: dx / len, z: dz / len };
})();
const CLOUD_AT = [STOPS.summit.x + UP_TRAIL.x * 2 + UP_TRAIL.z * 6.5, 0, STOPS.summit.z + UP_TRAIL.z * 2 - UP_TRAIL.x * 6.5];

/**
 * The summit's highest point, found in the page by sampling `window.__ground.heightAt` (the
 * summit is levelled, so the middle of every sample within a centimetre of the top).
 */
const peakIn = (page) =>
  page.evaluate((c) => {
    const pts = [];
    let top = -Infinity;
    for (let dx = -20; dx <= 20; dx += 0.25) {
      for (let dz = -20; dz <= 20; dz += 0.25) {
        if (dx * dx + dz * dz > 400) continue;
        const h = window.__ground.heightAt(c.x + dx, c.z + dz);
        pts.push([c.x + dx, c.z + dz, h]);
        top = Math.max(top, h);
      }
    }
    const high = pts.filter((p) => p[2] >= top - 0.01);
    const x = high.reduce((a, p) => a + p[0], 0) / high.length;
    const z = high.reduce((a, p) => a + p[1], 0) / high.length;
    return { x, y: window.__ground.heightAt(x, z), z };
  }, STOPS.summit);

/** The notes Markdown as the words a reader sees, whitespace dropped: no heading marks, bullets as dots, a table row's pipes as cell breaks. */
function markdownWords(md) {
  return md
    .split('\n')
    .filter((line) => !/^\|( *:?-{3,}:? *\|)+ *$/.test(line))
    .map((line) => {
      const text = line.replace(/^#{1,3} /, '').replace(/^- /, '\u2022').replace(/\*\*/g, '');
      // Pipes break cells only on table rows; anywhere else a pipe is text.
      return line.startsWith('|') ? text.replaceAll('\\|', '\u0000').replaceAll('|', ' ').replaceAll('\u0000', '|') : text;
    })
    .join('')
    .replace(/\s+/g, '');
}

/** Degrees between two horizontal directions. */
const degreesApart = (a, b) => (Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) * 180) / Math.PI;

/**
 * Walks to within 2 m of `spot` (anywhere on the peak's level top will do) and looks at `centre`. Under SwiftShader a loaded machine renders
 * a few frames a second, so a held key can carry the player past a small target between frames;
 * each leg holds W until the player is close or has gone as far as the spot was, then faces it again.
 */
async function standAt(page, spot, centre) {
  await relock(page);
  await firstPerson(page);
  for (let leg = 0; leg < 6; leg++) {
    const [px, , pz] = await position(page);
    const left = Math.hypot(spot.x - px, spot.z - pz);
    if (left < 2) break;
    await face(page, spot);
    await page.keyboard.down('KeyW');
    await page
      .waitForFunction(
        ({ s, from, left }) => {
          const [x, , z] = window.__player.position();
          return Math.hypot(s.x - x, s.z - z) < 2 || Math.hypot(x - from.x, z - from.z) >= left;
        },
        { s: spot, from: { x: px, z: pz }, left },
        { polling: 'raf', timeout: 10_000 },
      )
      .catch(() => {})
      .finally(() => page.keyboard.up('KeyW'));
    await settle(page, 300);
  }
  const [px, , pz] = await position(page);
  if (Math.hypot(spot.x - px, spot.z - pz) >= 2) fail(`could not walk to ${JSON.stringify(spot)}, stopped at ${px.toFixed(2)}, ${pz.toFixed(2)} (input ${JSON.stringify(await input(page))})`);
  await face(page, { x: centre[0], y: centre[1], z: centre[2] }, { pitch: true });
}

/** Walks up to the summit printout and looks at it until the crosshair aim names it. */
async function aimAtNotes(page) {
  await relock(page);
  await firstPerson(page);
  const { centre } = await printout(page);
  const target = { x: centre[0], y: centre[1], z: centre[2] };
  await face(page, target);
  await page.keyboard.down('KeyW');
  await page
    .waitForFunction((c) => {
      const [px, , pz] = window.__player.position();
      return Math.hypot(c.x - px, c.z - pz) < 2.6;
    }, target, { polling: 'raf', timeout: 10_000 })
    .finally(() => page.keyboard.up('KeyW'));
  await settle(page, 300);
  const [, py] = await position(page);
  await face(page, { ...target, y: py + 1.5 }, { pitch: true });
  return (await waitFor('the aim on the printout', 3_000, () => page.evaluate(() => (window.__aim()?.kind === 'notes' ? window.__aim() : null)))).value;
}

async function finishRetro(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const K = (k) => k.toUpperCase();
  const header = 'Notes for the team page';
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    await viewWhere(a, 'three present players', (v) => v.players.filter((p) => p.present).length === 3);

    await accepted(a, { type: 'room/purpose', text: 'Ship smaller | faster' }, 'A');
    for (const [k, mood] of [['a', 1], ['b', 3], ['c', 3]]) await accepted(pages[k], { type: 'mood/log', mood }, K(k));
    await accepted(a, { type: 'previous/set', items: [{ text: 'Write the runbook', ownerHint: 'Sam', due: '2026-10-01' }] }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    const prev = (await viewWhere(b, 'review in B', (v) => v.phase === 'review')).previous[0].id;
    await accepted(b, { type: 'previous/mark', id: prev, status: { kind: 'done' } }, 'B');
    await accepted(a, { type: 'phase/advance' }, 'A');
    await viewWhere(c, 'gather in C', (v) => v.phase === 'gather');
    const secrets = { b: ['Deploys took an hour', 'improve'], c: ['Pairing **really** helped', 'well'], a: ['Who owns the alerts?', 'ask'] };
    for (const [k, [text, column]] of Object.entries(secrets)) await accepted(pages[k], { type: 'card/add', column, text }, K(k));
    await accepted(b, { type: 'card/add', column: 'improve', text: 'Release notes were late' }, 'B');
    await accepted(a, { type: 'phase/advance' }, 'A');
    await accepted(a, { type: 'cards/reveal', force: false }, 'A');
    const revealed = await viewWhere(a, 'four revealed cards', (v) => v.cards.length === 4);
    const cardId = (text) => revealed.cards.find((x) => x.text === text).id;
    await accepted(b, { type: 'theme/create', name: 'Release flow', cards: [cardId('Deploys took an hour'), cardId('Release notes were late')] }, 'B');
    const theme = (await viewWhere(a, 'one theme', (v) => v.themes.length === 1)).themes[0].id;
    await accepted(a, { type: 'phase/advance' }, 'A');
    for (const k of ['a', 'b', 'c']) await accepted(pages[k], { type: 'vote/cast', theme }, K(k));
    await accepted(a, { type: 'voting/close' }, 'A');
    await accepted(a, { type: 'topic/start', theme }, 'A');
    await accepted(a, { type: 'topic/end' }, 'A');
    await accepted(a, { type: 'phase/advance' }, 'A');
    await viewWhere(b, 'actions in B', (v) => v.phase === 'actions');

    await accepted(b, { type: 'action/draft', outcome: 'Cut deploys to ten minutes' }, 'B');
    const action = (await viewWhere(b, 'a draft action', (v) => v.actions.length === 1)).actions[0].id;
    await accepted(b, { type: 'action/edit', id: action, patch: { owner: ids.c, due: '2026-10-28', link: 'https://example.com/a|b' } }, 'B');
    await accepted(a, { type: 'next/set', player: ids.b }, 'A');

    await openBoard(a, 'A');
    const finishButton = barOf(a, 'finish');
    await waitFor('the Finish retro button', 5_000, async () => (await finishButton.count()) === 1);
    const blockedWhileDraft = await finishButton.isDisabled();
    // The bar counts what blocks (room totals only); the board's flag rows name the draft.
    const blockerText = (await a.locator(`${BAR} .command-irr:has([data-command="finish"]) .why`).textContent()).trim();
    if (!blockedWhileDraft) fail('Finish retro is enabled while a flag is still a draft');
    if (blockerText !== 'Drafts not ready to plant: 1.') fail(`under Finish the bar reads "${blockerText}"`);
    await a.screenshot({ path: join(dir, 'a-bar-blocked.png') });
    await accepted(b, { type: 'action/plant', id: action }, 'B');
    await waitFor('Finish retro enabled once every flag is planted', 5_000, async () => !(await finishButton.isDisabled()));
    await closeBoard(a);

    await barClick(a, 'gather');
    for (const k of ['a', 'b', 'c']) {
      await waitFor(`${K(k)} at the summit`, 8_000, async () => {
        const [x, , z] = await position(pages[k]);
        return Math.hypot(x - STOPS.summit.x, z - STOPS.summit.z) <= STOPS.summit.r;
      });
    }
    await settle(a, 600);
    for (const k of ['a', 'b', 'c']) {
      await relock(pages[k]);
      await firstPerson(pages[k]);
    }

    // Everyone stands on the peak, side by side across the sheet's line of sight, facing where the cloud will hang.
    const peak = await peakIn(a);
    const toCloud = { x: CLOUD_AT[0] - peak.x, z: CLOUD_AT[2] - peak.z };
    const toCloudLen = Math.hypot(toCloud.x, toCloud.z);
    const side = { x: -toCloud.z / toCloudLen, z: toCloud.x / toCloudLen };
    for (const [k, s] of [['a', 0], ['b', 1.2], ['c', -1.2]]) {
      await standAt(pages[k], { x: peak.x + side.x * s, z: peak.z + side.z * s }, [CLOUD_AT[0], peak.y + 6, CLOUD_AT[2]]);
    }
    await openBoard(a, 'A');
    await finishButton.click();
    await barOf(a, '[data-confirm="finish"] [data-confirm-field="header"]').fill(header);
    const mark = Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.received.length]));
    const finishedAt = Date.now();
    await barOf(a, '[data-confirm="finish"] [data-confirm-yes]').click();
    // B is watched first: the feed runs on the clock, so every step taken before the first look eats into it.
    const started = (await waitFor("B's sheet appearing", 5_000, () => printout(b))).value;
    if (started.fed > 0.5) fail(`B's sheet was already ${started.fed} fed when it appeared, so it did not feed out`);
    await b.screenshot({ path: join(dir, 'b-feeding.png') });
    for (const k of ['a', 'b', 'c']) await viewWhere(pages[k], `done in ${K(k)}`, (v) => v.phase === 'done' && v.finish !== null);
    // T50: a finished retro takes no timer events, so nothing shows a clock or Start button; the bar's strip holds the notes and Close room.
    const afterFinish = {
      timers: await a.locator('[data-timer]').count(),
      strip: await a.$$eval('[data-command-bar] [role="toolbar"] [data-command]', (els) => els.map((e) => e.getAttribute('data-command'))),
      topic: (await retroView(a)).topic,
    };
    if (afterFinish.timers !== 0) fail(`A still shows ${afterFinish.timers} timer after finishing`);
    if (!afterFinish.strip.includes('downloadNotes') || !afterFinish.strip.includes('closeRoom') || afterFinish.strip.includes('next')) fail(`after finishing the strip holds ${afterFinish.strip}`);
    if (afterFinish.topic !== null) fail(`a topic survived the finish: ${JSON.stringify(afterFinish.topic)}`);
    await closeBoard(a);
    const midFeed = { value: await printout(b) };

    const hung = {};
    for (const k of ['a', 'b', 'c']) {
      hung[k] = (await waitFor(`${K(k)}'s sheet fully fed`, 12_000, async () => {
        const n = await printout(pages[k]);
        return n && n.fed === 1 ? n : null;
      })).value;
    }
    const feedMs = Date.now() - finishedAt;
    // The printout's own draws, with A standing still and the sheet in view.
    const { calls: printoutCalls, frames: printoutFrames } = await drawsOf(a, ['printout'], 'the printout');
    // Six puffs and a sheet, each with an ink hull, cost 14 calls under T38; one instanced cloud and the sheet cost 4.
    if (printoutCalls > 4) fail(`the printout makes ${printoutCalls} draw calls a frame, expected at most 4`);

    const facing = {};
    for (const k of ['a', 'b', 'c']) {
      const n = hung[k];
      const toPeak = { x: peak.x - n.centre[0], z: peak.z - n.centre[2] };
      const fromPeak = Math.hypot(toPeak.x, toPeak.z);
      const off = degreesApart({ x: n.facing[0], z: n.facing[2] }, toPeak);
      facing[k] = { facing: n.facing, peak, fromPeak, degreesOff: off, pages: n.pages };
      if (off > 2) fail(`${K(k)}'s sheet faces ${off.toFixed(2)} degrees away from the peak`);
      if (Math.abs(n.facing[1]) > 0.01) fail(`${K(k)}'s sheet tilts: facing ${JSON.stringify(n.facing)}`);
      if (fromPeak < 4) fail(`${K(k)}'s sheet hangs ${fromPeak.toFixed(2)} m from the peak, on top of it`);
      if (Math.hypot(peak.x - n.peak.x, peak.z - n.peak.z) > 0.5) fail(`${K(k)}'s sheet turned to ${JSON.stringify(n.peak)}, the height field peaks at ${JSON.stringify(peak)}`);
      const drawn = n.drawn.join('').replace(/\s+/g, '');
      if (drawn !== markdownWords(n.text)) fail(`${K(k)}'s sheet draws ${JSON.stringify(drawn.slice(0, 200))}, expected ${JSON.stringify(markdownWords(n.text).slice(0, 200))}`);
    }
    if (new Set(Object.values(hung).map((n) => JSON.stringify(n.drawn))).size !== 1) fail('the sheet draws different text in different views');
    const shots = {};
    for (const k of ['a', 'b', 'c']) {
      await relock(pages[k]);
      await face(pages[k], { x: hung[k].centre[0], y: hung[k].centre[1], z: hung[k].centre[2] }, { pitch: true });
      await settle(pages[k], 300);
      const buffer = await pages[k].screenshot({ path: join(dir, `${k}-printout.png`) });
      shots[k] = { paperShare: paperShare(buffer), ...pixelStats(buffer), render: await pages[k].evaluate(() => window.__renderInfo?.() ?? null) };
      if (shots[k].paperShare < 0.05) fail(`${K(k)}'s printout screenshot is only ${(shots[k].paperShare * 100).toFixed(1)}% paper`);
    }
    const texts = new Set(Object.values(hung).map((n) => n.text));
    if (texts.size !== 1) fail('the printout reads differently in different views');
    const printed = hung.a.text;
    for (const want of [header, '| Cut deploys to ten minutes | Cyd | 2026-10-28 | https://example.com/a\\|b | not started |', '### Release flow (3 votes)', 'Who owns the alerts?', '1. Release flow', 'Write the runbook (Sam, 2026-10-01): done', '## Next facilitator\n\nBen']) {
      if (!printed.includes(want)) fail(`the printout lacks ${JSON.stringify(want)}`);
    }

    const downloadButtons = {};
    const reportButtons = {};
    const reports = {};
    for (const k of ['a', 'b', 'c']) {
      await openBoard(pages[k], K(k));
      downloadButtons[k] = await pages[k].locator('[data-command="downloadNotes"]').count();
      const boardNotes = await pages[k].locator('[data-board] [data-notes]').textContent();
      if (boardNotes !== printed) fail(`${K(k)}'s board notes differ from the printout`);
      reports[k] = await pages[k].locator('[data-board] [data-report]').evaluate((el) => ({ html: el.outerHTML, text: el.innerText, spill: el.scrollWidth - el.clientWidth }));
      for (const want of ['Ship smaller | faster', 'Write the runbook', 'Release flow', '3 votes', 'Deploys took an hour', 'Who owns the alerts?', 'Cut deploys to ten minutes', 'Cyd', '2026-10-28', header]) {
        if (!reports[k].text.includes(want)) fail(`${K(k)}'s report lacks ${JSON.stringify(want)}`);
      }
      if (reports[k].spill > 0) fail(`${K(k)}'s report is ${reports[k].spill}px wider than its panel`);
      if (k === 'a') await barDrawer(a);
      reportButtons[k] = await pages[k].locator('[data-command="download-report"]').count();
    }
    if (new Set(Object.values(reports).map((r) => r.html)).size !== 1) fail('the report reads differently in different views');
    if (Object.values(ids).some((id) => reports.a.html.includes(id))) fail('the report carries a player id');
    if (reportButtons.a !== 1 || reportButtons.b !== 0 || reportButtons.c !== 0) fail(`Download report buttons: ${JSON.stringify(reportButtons)}`);
    if (downloadButtons.a !== 1 || downloadButtons.b !== 0 || downloadButtons.c !== 0) fail(`Download notes buttons: ${JSON.stringify(downloadButtons)}`);
    if ((await barCount(b)) + (await barCount(c)) !== 0) fail('a player sees the command bar');
    await a.screenshot({ path: join(dir, 'a-board-done.png') });
    await b.screenshot({ path: join(dir, 'b-board-done.png') });

    await a.evaluate(() => {
      const make = URL.createObjectURL.bind(URL);
      window.__blobTypes = [];
      URL.createObjectURL = (blob) => {
        window.__blobTypes.push(blob.type);
        return make(blob);
      };
    });
    const [download] = await Promise.all([a.waitForEvent('download'), barOf(a, 'downloadNotes').click()]);
    const blobTypes = await a.evaluate(() => window.__blobTypes);
    if (blobTypes.length !== 1 || blobTypes[0] !== 'text/markdown') fail(`the download's blob types are ${JSON.stringify(blobTypes)}, expected text/markdown`);
    const fileName = download.suggestedFilename();
    const filePath = join(dir, fileName);
    await download.saveAs(filePath);
    const fileText = readFileSync(filePath, 'utf8');
    const date = printed.match(/^Date: (\d{4}-\d{2}-\d{2})$/m)?.[1];
    if (fileName !== `retro-notes-${date}.md` || !fileName.endsWith('.md')) fail(`the download is named ${fileName}`);
    if (fileText !== printed) fail('the downloaded notes differ from the printout');

    // The report file has to open after the room and the site are gone: a context with no network, on a desktop and a phone.
    const [reportDownload] = await Promise.all([a.waitForEvent('download'), barOf(a, 'download-report').click()]);
    const reportName = reportDownload.suggestedFilename();
    if (reportName !== `retro-report-${date}.html`) fail(`the report is named ${reportName}`);
    const reportPath = join(dir, reportName);
    await reportDownload.saveAs(reportPath);
    const offline = await browser.newContext({ offline: true });
    const reportPage = await offline.newPage();
    const requests = [];
    reportPage.on('request', (r) => requests.push(r.url()));
    for (const [name, width] of [['wide', 1200], ['phone', 390]]) {
      await reportPage.setViewportSize({ width, height: 900 });
      await reportPage.goto(`file://${reportPath}`);
      await reportPage.evaluate(() => document.fonts.ready);
      const shown = await reportPage.evaluate(() => ({
        html: document.querySelector('[data-report]')?.outerHTML,
        spill: document.documentElement.scrollWidth - innerWidth,
        font: [...document.fonts].some((f) => f.family.includes('Fredoka') && f.status === 'loaded'),
      }));
      if (shown.html !== reports.a.html) fail(`the ${name} report file differs from the board's report`);
      if (shown.spill > 0) fail(`the ${name} report file is ${shown.spill}px wider than the window`);
      if (!shown.font) fail(`the ${name} report file did not load its own font`);
      await reportPage.screenshot({ path: join(dir, `report-${name}.png`), fullPage: true });
    }
    await offline.close();
    const fetched = requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:'));
    if (fetched.length) fail(`the report file asked the network for ${fetched.join(', ')}`);
    for (const k of ['a', 'b', 'c']) await closeBoard(pages[k]);

    const late = await retroDispatch(b, { type: 'card/add', column: 'well', text: 'one more thing' });
    if (late?.code !== 'wrong-phase') fail(`a card/add in done answered ${JSON.stringify(late)}`);
    const end = Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.received.length]));
    await reloadAndJoin(b);
    const lateFed = (await waitFor("B's printout after a reload", 40_000, () => b.evaluate(() => {
      // The sheet is in the scene one render before its first frame writes its text and how far it has fed.
      const notes = window.__world?.().notes;
      return notes?.text ? notes : null;
    }))).value.fed;
    if (lateFed !== 1) fail(`after a reload B's printout is ${lateFed} fed, expected it already hanging`);

    const aim = await aimAtNotes(c);
    await c.screenshot({ path: join(dir, 'c-sheet-close.png') });
    await c.keyboard.press('KeyE');
    await waitFor("C's board open on the notes", 5_000, async () => (await boardOpenNow(c)) && (await c.locator('[data-board] [data-report]').isVisible()));
    await c.screenshot({ path: join(dir, 'c-notes-overlay.png') });
    await c.keyboard.press('Escape');
    await waitFor("C's notes closed with Escape", 5_000, async () => !(await boardOpenNow(c)));


    const playerIds = Object.values(ids);
    const leaks = [];
    const around = {};
    for (const k of Object.keys(frames)) {
      const after = frames[k].received.slice(mark[k], end[k]);
      around[k] = after.reduce((n, f) => ({ ...n, [f.msg?.type ?? 'unparsed']: (n[f.msg?.type ?? 'unparsed'] ?? 0) + 1 }), {});
      for (const f of after) {
        if (!['view', 'ack', 'snapshot', 'reject'].includes(f.msg?.type)) leaks.push(`${k}: a ${f.msg?.type ?? 'unparsed'} frame after finish`);
        if (f.raw.includes(printed.slice(0, 40))) leaks.push(`${k}: the notes text arrived over the wire`);
      }
      for (const f of frames[k].received) {
        if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: author field`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (!v) continue;
        for (const card of [...v.cards, ...v.myCards]) if (playerIds.some((id) => JSON.stringify(card).includes(id))) leaks.push(`${k}: a card carries a player id`);
        if (v.finish && Object.keys(v.finish).sort().join() !== 'at,header') leaks.push(`${k}: finish carries ${Object.keys(v.finish)}`);
        if (v.finish && playerIds.some((id) => JSON.stringify(v.finish).includes(id))) leaks.push(`${k}: finish carries a player id`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    const summary = {
      roomId: links.roomId,
      blockedWhileDraft,
      blockerText,
      afterFinish,
      feedMs,
      fedWhenSeen: started.fed,
      fedAtFeedingShot: midFeed.value.fed,
      downloadButtons,
      fileName,
      fileMatchesPrintout: true,
      reportName,
      fedAfterReload: lateFed,
      blobTypes,
      printoutCalls,
      printoutFrames,
      facing,
      aim,
      lateWrite: late,
      framesAfterFinish: around,
      shots,
    };
    const result = { feature: 'finish', url: links.playerLink, ...summary, printed, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (Object.values(errors).some((e) => e.length)) fail(`page errors:\n${Object.values(errors).flat().join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

/** Requests that leave the dev stack's own hosts; the app must make none (T37: no CDN font). */
function recordRequests(page) {
  const list = [];
  page.on('request', (r) => list.push({ url: r.url(), type: r.resourceType() }));
  return list;
}
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const offOrigin = (requests) => requests.filter((r) => /^https?:/.test(r.url) && !LOCAL_HOSTS.has(new URL(r.url).hostname));

/**
 * Paper-coloured pixels in the middle of a shot, below the HUD and above the command bar: the
 * projected card, since nothing else the camera faces up there is that colour.
 */
function paperSamples(buffer) {
  const png = PNG.sync.read(buffer);
  let n = 0;
  for (let y = Math.floor(png.height * 0.18); y < Math.floor((png.height * 2) / 3); y += 2) {
    for (let x = Math.floor(png.width * 0.2); x < Math.floor(png.width * 0.72); x += 2) {
      const i = (y * png.width + x) * 4;
      if (near([png.data[i], png.data[i + 1], png.data[i + 2]], PAPER, 8)) n++;
    }
  }
  return n;
}

/** Walks straight into a station's radius, in first person under pointer lock. */
async function walkInto(page, station) {
  await face(page, { x: station.x, z: station.z });
  await page.keyboard.down('KeyW');
  await page
    .waitForFunction((s) => {
      const [x, , z] = window.__player.position();
      return Math.hypot(s.x - x, s.z - z) < s.radius * 0.6;
    }, station, { polling: 'raf', timeout: 10_000 })
    .catch(async () => fail(`never reached ${station.id}: at ${JSON.stringify(await position(page))}, input ${JSON.stringify(await input(page))}`))
    .finally(() => page.keyboard.up('KeyW'));
}

/** Animation frames a page draws in half a second, to tell a starved renderer from a wrong one. */
const frameRateNow = (page) =>
  page.evaluate(
    () =>
      new Promise((r) => {
        const t0 = performance.now();
        let n = 0;
        const tick = () => {
          n++;
          if (performance.now() - t0 < 500) requestAnimationFrame(tick);
          else r({ visibility: document.visibilityState, framesIn500ms: n });
        };
        requestAnimationFrame(tick);
        setTimeout(() => r({ visibility: document.visibilityState, framesIn500ms: n, stalled: true }), 1500);
      }),
  );

/**
 * E at the crystal opens the picker. Clicks wait for the pointer lock to go, because a
 * click under lock is delivered to the canvas, not the button under it.
 */
async function openCrystal(page) {
  await page.keyboard.press('KeyE');
  await page.locator('[data-board] [data-crystal-panel]').waitFor({ timeout: 5_000 });
  await page.waitForFunction(() => document.pointerLockElement === null, null, { timeout: 5_000 });
}

const worldNow = (page) => page.evaluate(() => window.__world());

/** Turns to look up at the projection from wherever the player stands, then shoots it. */
async function shootProjection(page, path, label, { visible }) {
  await relock(page);
  await firstPerson(page);
  const { projection } = await worldNow(page);
  const [cx, cy, cz] = projection.centre;
  await face(page, { x: cx, y: cy, z: cz }, { pitch: true });
  await settle(page, 500);
  const shot = await page.screenshot({ path });
  const stats = pixelStats(shot);
  if (stats.darkShare > 0.2 || stats.topSkyShare === 0) fail(`${label}: the canvas looks blank (${JSON.stringify(stats)})`);
  const paper = paperSamples(shot);
  // A name tag is paper too, so a cleared sky may keep a few hundred samples; the card is thousands.
  if (visible && paper < 1000) fail(`${label}: only ${paper} paper-coloured samples, the projection is not in the shot`);
  if (!visible && paper > 300) fail(`${label}: ${paper} paper-coloured samples after the crystal was cleared`);
  return { paper, topSkyShare: stats.topSkyShare };
}

// Mirrors src/world/camera/firstPerson.ts and the bound in src/world/stations/crystal.test.ts.
const EYE_HEIGHT = 1.5;
const MAX_PROJECTION_PITCH = 26;

/**
 * From where A stands in the station: the pitch from the first-person eye up to the card's
 * centre, then in the orbit view whether the card's centre falls inside the frame.
 */
async function projectionAtEye(page, dir) {
  await firstPerson(page);
  await settle(page, 600);
  const first = await page.evaluate(() => ({ feet: window.__player.position(), centre: window.__world().projection.centre }));
  const [fx, fy, fz] = first.feet;
  const [cx, cy, cz] = first.centre;
  const pitch = (Math.atan2(cy - (fy + EYE_HEIGHT), Math.hypot(cx - fx, cz - fz)) * 180) / Math.PI;
  await face(page, { x: cx, z: cz });
  await settle(page, 400);
  await page.screenshot({ path: join(dir, 'a-eye-level-first.png') });
  await page.keyboard.press('KeyV');
  await settle(page, 1200);
  const orbit = await page.evaluate(() => ({ cam: window.__camera.position(), target: window.__camera.target(), fov: window.__camera.fov(), centre: window.__world().projection.centre }));
  await page.screenshot({ path: join(dir, 'a-eye-level-orbit.png') });
  await page.keyboard.press('KeyV');
  await settle(page, 400);
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const unit = (v) => v.map((c) => c / Math.hypot(...v));
  const fwd = unit(sub(orbit.target, orbit.cam));
  const to = unit(sub(orbit.centre, orbit.cam));
  // Vertical offset of the card from the view's centre line, in degrees.
  const elev = (v) => (Math.asin(v[1]) * 180) / Math.PI;
  const orbitOffset = elev(to) - elev(fwd);
  const result = { pitch, orbitOffset, halfFov: orbit.fov / 2, feet: first.feet, centre: first.centre, orbit };
  if (pitch > MAX_PROJECTION_PITCH) fail(`from the station A looks ${pitch.toFixed(1)} degrees up to the card`);
  if (Math.abs(orbitOffset) > orbit.fov / 2 - 2) fail(`in the orbit view the card's centre is ${orbitOffset.toFixed(1)} degrees off the view line, outside the frame`);
  return result;
}

/** Where the world draws a card's cube, and how many cubes carry its id. */
function cubeOf(world, id) {
  const all = world.cubes.filter((c) => c.id === id);
  return { count: all.length, at: all[0] ?? null, tower: world.towers.find((t) => t.cards.includes(id)) ?? null };
}

async function crystal(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'] };
  const errors = { a: [], b: [] };
  const frames = {};
  const requests = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const texts = { a: [], b: [] };
  const checks = {};
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['b', 'a']) {
      const ctx = await newContext(browser, url);
      if (k === 'b') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      requests[k] = recordRequests(pages[k]);
      if (k === 'b') await openFacilitatorLink(pages[k], links);
      else {
        const at = new URL(links.playerLink);
        at.search = '?at=ridge';
        await pages[k].goto(at.toString());
      }
      await joinIsland(pages[k], ...names[k]);
      // B watches from the ridge, the crystal's neighbour stop, now the card hangs at head height.
      if (k === 'b') await rejoinAt(pages[k], 'ridge');
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b } = pages;
    // A joins straight into ?at=ridge; its first view can land before the world mounts its hook.
    for (const p of [a, b]) await p.waitForFunction(() => typeof window.__world === 'function', null, { timeout: 180_000 });
    await viewWhere(b, 'B facilitating through the link', (v) => v.you.isFacilitator);
    const advance = async (phase) => {
      await accepted(b, { type: 'phase/advance' }, 'B');
      for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${phase} in ${K(k)}`, (v) => v.phase === phase);
    };
    await advance('review');
    await advance('gather');

    const phrases = {
      a: [`Déjà vu on the release checklist ${tag}`, `calm reviews ${tag}`, `slow builds ${tag}`],
      b: [`Shipped the beta 🎉 on time ${tag}`, `clear owners ${tag}`, `noisy alerts ${tag}`],
    };
    for (const k of ['a', 'b']) {
      for (const text of phrases[k]) {
        await accepted(pages[k], { type: 'card/add', column: k === 'a' ? 'well' : 'improve', text }, K(k));
        texts[k].push(text);
      }
    }
    const draftId = (await retroView(a)).myCards[0].ref.id;
    const refusedDraft = await retroDispatch(a, { type: 'crystal/place', card: draftId });
    const refusedUnknown = await retroDispatch(a, { type: 'crystal/place', card: draftId.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')) });
    if (refusedDraft?.code !== 'no-such-card' || JSON.stringify(refusedDraft) !== JSON.stringify(refusedUnknown)) {
      fail(`placing a draft gave ${JSON.stringify(refusedDraft)}, a made-up id ${JSON.stringify(refusedUnknown)}`);
    }
    checks.refused = refusedDraft;

    await accepted(b, { type: 'cards/reveal', force: false }, 'B');
    const cards = (await viewWhere(a, 'six cards revealed in A', (v) => v.cards.length === 6)).cards;
    const byText = (t) => cards.find((c) => c.text === t);
    const X = byText(phrases.a[0]);
    const Y = byText(phrases.b[0]);
    await advance('cluster');
    await accepted(b, { type: 'theme/create', name: 'Release flow', cards: [X.id, byText(phrases.a[1]).id] }, 'B');
    await accepted(b, { type: 'theme/create', name: 'Signal', cards: [Y.id, byText(phrases.b[1]).id] }, 'B');
    const themes = (await viewWhere(a, 'two themes in A', (v) => v.themes.length === 2)).themes;
    const themeOf = (card) => themes.find((t) => t.name === (card === X ? 'Release flow' : 'Signal'));
    const shownX = phrases.a[0];
    const shownY = `Shipped the beta on time ${tag}`;
    for (const [k, p] of Object.entries(pages)) {
      await waitFor(`${K(k)}'s towers for X and Y`, 8_000, async () => {
        const w = await worldNow(p);
        return cubeOf(w, X.id).tower && cubeOf(w, Y.id).tower ? w : null;
      });
    }
    const homeOf = {};
    for (const [k, p] of Object.entries(pages)) {
      const w = await worldNow(p);
      homeOf[k] = { x: cubeOf(w, X.id).at, y: cubeOf(w, Y.id).at };
    }

    const station = (await a.evaluate(() => window.__stations())).find((s) => s.id === 'crystal');
    if (!station || station.phase !== null) fail(`the crystal station is ${JSON.stringify(station)}`);
    await relock(a);
    await firstPerson(a);
    await walkInto(a, station);
    const prompt = await promptAt(a, 'crystal', true, 'A');
    if (prompt.text.trim() !== 'Press E: the crystal') fail(`A's crystal prompt reads "${prompt.text}"`);
    checks.prompt = prompt;
    await openCrystal(a);
    const title = await a.locator('[data-board] .board-panel h2').textContent();
    if (title.trim() !== 'The crystal') fail(`A's board opened as "${title}"`);
    const groups = await a.$$eval('[data-board] [data-crystal-group]', (els) => els.map((el) => [el.querySelector('h3').textContent, el.querySelectorAll('[data-picker-card]').length]));
    const wantGroups = [['Release flow', 2], ['Signal', 2], ['No theme', 2]];
    if (JSON.stringify(groups) !== JSON.stringify(wantGroups)) fail(`A's picker groups ${JSON.stringify(groups)}`);
    if (!(await a.locator('[data-board] [data-crystal-clear]').isDisabled())) fail('Clear is enabled with nothing projected');
    checks.picker = groups;
    await a.screenshot({ path: join(dir, 'a-picker.png') });
    await a.locator(`[data-board] [data-picker-card="${X.id}"] [data-card-project]`).click();

    const projected = async (what, card, shown, theme) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        await viewWhere(p, `${K(k)} with ${what} projected`, (v) => v.crystal === (card?.id ?? null));
        let last = null;
        out[k] = (await waitFor(`${K(k)}'s world showing ${what}`, 8_000, async () => {
          const w = await worldNow(p);
          last = { crystal: w.crystal, projection: w.projection, cubes: card ? w.cubes.filter((c) => c.id === card.id) : [] };
          const proj = w.projection;
          if (card === null) return proj && !proj.visible && w.crystal.card === null ? w : null;
          const cube = cubeOf(w, card.id);
          const atSocket = cube.count === 1 && cube.at && Math.hypot(cube.at.x - w.crystal.socket[0], cube.at.y - w.crystal.socket[1], cube.at.z - w.crystal.socket[2]) < 0.01;
          return proj?.visible && proj.text === shown && proj.theme === theme && w.crystal.card === card.id && atSocket && !cube.tower ? w : null;
        }).catch(async (e) => fail(`${e.message}; last drawn ${JSON.stringify(last)}; page ${JSON.stringify(await frameRateNow(p))}`))).value;
      }
      return out;
    };
    const backHome = async (what, card, key) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        out[k] = (await waitFor(`${K(k)}'s ${what} cube back in its tower`, 8_000, async () => {
          const cube = cubeOf(await worldNow(p), card.id);
          const home = homeOf[k][key];
          return cube.count === 1 && cube.tower && Math.hypot(cube.at.x - home.x, cube.at.y - home.y, cube.at.z - home.z) < 0.01 ? cube : null;
        })).value;
      }
      return out;
    };

    const worldX = await projected('X', X, shownX, themeOf(X).name);
    checks.projectX = Object.fromEntries(Object.entries(worldX).map(([k, w]) => [k, { crystal: w.crystal, projection: w.projection }]));
    await a.locator(`[data-board] [data-picker-card="${X.id}"] [data-crystal-on]`).waitFor({ timeout: 5_000 });
    await closeBoard(a);
    // A stays at the station: the card hangs behind the crystal near eye height, in both cameras.
    await relock(a);
    checks.eyeLevel = await projectionAtEye(a, dir);
    checks.shotsX = {
      a: await shootProjection(a, join(dir, 'a-projected-x.png'), 'A with X projected', { visible: true }),
      b: await shootProjection(b, join(dir, 'b-projected-x.png'), 'B at the ridge with X projected', { visible: true }),
    };

    await openBoard(b, 'B');
    await b.waitForFunction(() => document.pointerLockElement === null, null, { timeout: 5_000 });
    await b.locator(`[data-board] [data-card="${Y.id}"] [data-card-project]`).click();
    // SwiftShader can draw as few as four frames a second here, so the flight is caught by its flyer, not its position.
    const midFlight = await waitFor("X's cube flying home in B", 2_000, async () => {
      const w = await worldNow(b);
      const { count, at } = cubeOf(w, X.id);
      return count === 1 && w.crystal.flying.includes(X.id) ? { at, flying: w.crystal.flying } : null;
    }).catch(async (e) => fail(`${e.message}; B ${JSON.stringify(await frameRateNow(b))}`));
    checks.midFlight = midFlight.value;
    const worldY = await projected('Y', Y, shownY, themeOf(Y).name);
    checks.projectY = Object.fromEntries(Object.entries(worldY).map(([k, w]) => [k, { crystal: w.crystal, projection: w.projection }]));
    checks.xHome = await backHome('X', X, 'x');
    await b.locator(`[data-board] [data-card="${Y.id}"] [data-crystal-on]`).waitFor({ timeout: 5_000 });
    await closeBoard(b);
    checks.shotsY = {
      a: await shootProjection(a, join(dir, 'a-projected-y.png'), 'A with Y projected', { visible: true }),
      b: await shootProjection(b, join(dir, 'b-projected-y.png'), 'B with Y projected', { visible: true }),
    };

    await relock(a);
    await walkInto(a, station);
    await promptAt(a, 'crystal', true, 'A');
    await openCrystal(a);
    await a.locator('[data-board] [data-crystal-clear]').click();
    const cleared = await projected('nothing', null);
    checks.cleared = Object.fromEntries(Object.entries(cleared).map(([k, w]) => [k, { crystal: w.crystal, projection: w.projection }]));
    checks.yHome = await backHome('Y', Y, 'y');
    if (!(await a.locator('[data-board] [data-crystal-clear]').isDisabled())) fail('Clear is still enabled after clearing');
    await closeBoard(a);
    checks.shotsCleared = {
      a: await shootProjection(a, join(dir, 'a-cleared.png'), 'A after clearing', { visible: false }),
      b: await shootProjection(b, join(dir, 'b-cleared.png'), 'B after clearing', { visible: false }),
    };

    const secrets = new Set([links.token, createHash('sha256').update(links.token).digest('hex')]);
    for (const p of Object.values(pages)) for (const t of await storedTokens(p)) secrets.add(t);
    const playerIds = Object.values(ids);
    const leaks = [];
    checks.frames = {};
    for (const k of ['a', 'b']) {
      const found = frameLeaks(k, frames[k].received, {
        secrets: [...secrets],
        playerIds,
        othersTexts: Object.entries(texts).filter(([j]) => j !== k).flatMap(([, t]) => t),
        ownMoods: [],
      });
      leaks.push(...found.leaks);
      for (const v of viewsIn(frames[k].received)) {
        if (v.crystal !== null && !v.cards.some((c) => c.id === v.crystal)) leaks.push(`${k}: crystal names a card the view does not carry`);
      }
      checks.frames[k] = { received: frames[k].received.length, cards: found.cards, textHits: found.textHits };
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);

    checks.requests = {};
    for (const [k, list] of Object.entries(requests)) {
      const off = offOrigin(list);
      if (off.length) fail(`${K(k)} requested off the dev origin: ${off.map((r) => r.url).join(', ')}`);
      const fonts = list.filter((r) => r.type === 'font' || /\.(woff2?|ttf|otf)(\?|$)/.test(r.url)).map((r) => r.url);
      if (!fonts.some((u) => u.includes('fredoka-latin-600-normal.woff'))) fail(`${K(k)} never loaded the projection font from the app: ${fonts.join(', ')}`);
      checks.requests[k] = { total: list.length, fonts };
    }

    const summary = {
      roomId: links.roomId,
      x: { id: X.id, shown: shownX },
      y: { id: Y.id, shown: shownY },
      prompt: checks.prompt.text,
      shots: { x: checks.shotsX, y: checks.shotsY, cleared: checks.shotsCleared },
      frameChecks: checks.frames,
      fonts: Object.fromEntries(Object.entries(checks.requests).map(([k, r]) => [k, r.fonts])),
    };
    const result = { feature: 'crystal', url: links.playerLink, ...summary, checks, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length) fail(`page errors:\n${[...errors.a, ...errors.b].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
      writeFileSync(join(dir, `requests-${k}.json`), JSON.stringify({ requests: requests[k], errors: errors[k] }, null, 2) + '\n');
    }
    await browser.close();
  }
}

const STUDY_STOPS = ['fire', 'signs', 'meadow', 'stack', 'ridge', 'summit'];

/** Reloads `page` (keeping its player) with a dev `?study=` framing and returns the frame's draw calls and triangles. */
async function studyShot(page, roomUrl, params, path) {
  const u = new URL(roomUrl);
  u.search = `?${new URLSearchParams(params)}`;
  await page.goto(u.toString(), { timeout: 180_000 });
  await page.waitForSelector('canvas', { timeout: 180_000 });
  await waitFor('a drawn frame', 120_000, () => page.evaluate(() => (window.__renderInfo?.().calls ?? 0) > 0));
  await settle(page, 3000);
  const info = await page.evaluate(() => window.__renderInfo());
  const shot = await page.screenshot({ path, timeout: 180_000 });
  return { ...info, topSky: pixelStats(shot).topSkyShare };
}

async function island(url, dir) {
  const browser = await launchBrowser();
  const names = { b: ['Ben', 'sky'], a: ['Ana', 'coral'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const pages = {};
  const shots = {};
  const notes = {};
  let links;
  try {
    for (const k of ['b', 'a', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'b') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      if (k === 'b') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k], { timeout: 180_000 });
      await viewWhere(pages[k], `first view in ${k}`, () => true);
    }
    const { a, b, c } = pages;
    const advance = async (phase) => {
      await accepted(b, { type: 'phase/advance' }, 'B');
      await viewWhere(b, `${phase} in B`, (v) => v.phase === phase);
    };
    const shoot = async (name, params) => {
      shots[name] = await studyShot(c, links.playerLink, params, join(dir, `${name}.png`));
      console.log(`${name} ${JSON.stringify(shots[name])}`);
    };

    for (const [k, mood] of [['a', 3], ['b', 4], ['c', 2]]) await accepted(pages[k], { type: 'mood/log', mood }, k);
    const previous = ['Trim the deploy checklist', 'Rotate the on-call pairing', 'Write the runbook intro', 'Cap stand-up at ten minutes'];
    await accepted(b, { type: 'previous/set', items: previous.map((text) => ({ text, ownerHint: '', due: '' })) }, 'B');
    await advance('review');
    const done = (await retroView(b)).previous[3];
    await accepted(b, { type: 'previous/mark', id: done.id, status: { kind: 'done' } }, 'B');
    await advance('gather');
    const cards = { a: ['well', 'well', 'improve'], b: ['improve', 'ask', 'well'], c: ['ask', 'improve'] };
    for (const [k, columns] of Object.entries(cards)) {
      for (const [i, column] of columns.entries()) await accepted(pages[k], { type: 'card/add', column, text: `${k} card ${i}` }, k);
    }
    for (const stop of ['fire', 'signs', 'meadow']) {
      await shoot(`${stop}-approach`, { study: `${stop}-approach` });
      await shoot(stop, { study: stop });
    }

    await accepted(b, { type: 'cards/reveal', force: false }, 'B');
    const revealed = (await viewWhere(b, 'eight cards revealed', (v) => v.cards.length === 8)).cards;
    await advance('cluster');
    for (const [name, at] of [['Flow', 0], ['Signal', 3]]) {
      await accepted(b, { type: 'theme/create', name, cards: [revealed[at].id, revealed[at + 1].id] }, 'B');
      const theme = (await retroView(b)).themes.find((t) => t.name === name);
      await accepted(b, { type: 'card/assign', card: revealed[at + 2].id, theme: theme.id }, 'B');
    }
    await accepted(b, { type: 'crystal/place', card: revealed[6].id }, 'B');
    await shoot('meadow-revealed', { study: 'meadow' });

    // Two players stand at the stack for the busiest view; the viewer joins them in its own camera.
    for (const k of ['a', 'b']) {
      const at = new URL(links.playerLink);
      at.search = '?at=stack';
      await pages[k].goto(at.toString(), { timeout: 180_000 });
      await pages[k].waitForSelector('canvas', { timeout: 180_000 });
    }
    await shoot('stack-approach', { study: 'stack-approach' });
    await shoot('stack', { study: 'stack' });
    await shoot('stack-play', { at: 'stack' });

    await advance('vote');
    const themes = (await retroView(b)).themes;
    for (const k of ['a', 'b', 'c']) await accepted(pages[k], { type: 'vote/cast', theme: themes[0].id }, k);
    await accepted(b, { type: 'voting/close' }, 'B');
    notes.topic = await retroDispatch(b, { type: 'topic/start', theme: themes[0].id });
    await shoot('ridge-approach', { study: 'ridge-approach' });
    await shoot('ridge', { study: 'ridge' });

    await advance('actions');
    for (const outcome of ['Halve the build time', 'Pair on the alerts']) {
      await accepted(b, { type: 'action/draft', outcome }, 'B');
      const draft = (await retroView(b)).actions.find((x) => x.outcome === outcome);
      const you = (await retroView(b)).you.id;
      await accepted(b, { type: 'action/edit', id: draft.id, patch: { owner: you, due: '2026-10-28' } }, 'B');
      await accepted(b, { type: 'action/plant', id: draft.id }, 'B');
    }
    await shoot('summit-approach', { study: 'summit-approach' });
    await shoot('summit', { study: 'summit' });
    await shoot('trail', { study: 'trail' });
    await shoot('island', { study: 'island' });
    await shoot('horizon', { study: 'horizon' });
    for (const minute of [0, 30, 60]) await shoot(`trail-minute-${minute}`, { study: 'trail', minute: String(minute) });

    // House-heads are T31's and their cost is T22's to budget; the island's own budget is
    // checked with the viewer alone, every station populated.
    const crowded = { ...shots };
    await a.context().close();
    await b.context().close();
    await waitFor('the other two players gone', 180_000, () => c.evaluate(() => window.__room.remotes().length === 0));
    for (const view of ['summit', 'trail']) await shoot(`${view}-solo`, { study: view });
    const solo = Object.entries(shots).filter(([name]) => name.endsWith('-solo'));
    const busiest = solo.reduce((best, s) => (s[1].calls > best[1].calls ? s : best));
    const most = Object.entries(crowded).reduce((best, s) => (s[1].calls > best[1].calls ? s : best));
    const result = finish(dir, { feature: 'island', url, shots, busiest: { view: busiest[0], ...busiest[1] }, crowded: { view: most[0], ...most[1] }, notes, errors: [...errors.a, ...errors.b, ...errors.c] });
    for (const [name, s] of solo) if (s.calls >= 150) fail(`${name} draws ${s.calls} calls, over the 150 budget`);
    result.summary = { busiest: result.busiest, crowded: result.crowded };
    return result;
  } finally {
    await browser.close();
  }
}

const toysNow = (page) => page.evaluate(() => window.__toys());
const carryOf = (toys, id) => toys.carried.find((c) => c.toy.id === id) ?? null;
const drawnOf = (toys, id) => toys.drawn.find((d) => d.toy.id === id) ?? null;
const dist3 = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

const predictThrows = (page, looks) =>
  page.evaluate(
    (looks) => {
      const T = window.__toys().rules;
      const [x, y, z] = window.__player.position();
      const g = window.__ground;
      const floor = (px, pz) => Math.max(g.heightAt(px, pz), 0);
      return looks.map(({ yaw, pitch }) => {
        const cp = Math.cos(pitch);
        const f = { x: -Math.sin(yaw) * cp, y: Math.sin(pitch) + T.lift, z: -Math.cos(yaw) * cp };
        const s = T.speed / Math.hypot(f.x, f.y, f.z);
        const from = { x: x - Math.sin(yaw) * T.hand.forward, y: y + T.hand.up, z: z - Math.cos(yaw) * T.hand.forward };
        for (let ms = 10; ms <= T.capMs; ms += 10) {
          const t = ms / 1000;
          const p = { x: from.x + f.x * s * t, y: from.y + f.y * s * t + 0.5 * T.gravity * t * t, z: from.z + f.z * s * t };
          if (p.y <= floor(p.x, p.z)) return { yaw, pitch, at: { x: p.x, y: floor(p.x, p.z), z: p.z }, wet: g.isWater(p.x, p.z) };
        }
        return { yaw, pitch, at: null, wet: true };
      });
    },
    looks,
  );

async function lookAt(page, yaw, pitch) {
  const look = await page.evaluate(() => window.__camera.look());
  await turnBy(page, Math.atan2(Math.sin(yaw - look.yaw), Math.cos(yaw - look.yaw)), pitch - look.pitch);
}

async function aimAtTowerCube(page) {
  const [x, , z] = await position(page);
  const w = await worldNow(page);
  const inTowers = new Set(w.towers.flatMap((t) => t.cards));
  const cube = w.cubes.filter((c) => inTowers.has(c.id)).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
  if (!cube) fail('no tower cube to aim at');
  const d = Math.hypot(cube.x - x, cube.z - z);
  if (d >= 1.4 && d <= REACH - 0.3) {
    await relock(page);
    await firstPerson(page);
    await face(page, cube, { pitch: true });
  } else await approach(page, cube);
  const aim = (await waitFor(`the aim on cube ${cube.id}`, 3_000, () => page.evaluate((id) => (window.__aim()?.kind === 'card' && window.__aim().id === id ? window.__aim() : null), cube.id))).value;
  return { cube, aim };
}

function toyFrameLeaks(label, frames, texts) {
  const leaks = [];
  let revealed = new Set();
  let toys = 0;
  for (const f of frames) {
    if (f.msg?.type === 'view') revealed = new Set(f.msg.view.cards.map((c) => c.id));
    if (f.msg?.type !== 'toys') continue;
    toys++;
    if (/"author"\s*:/.test(f.raw)) leaks.push(`${label}: toys frame with an author key`);
    for (const t of texts) if (f.raw.includes(t)) leaks.push(`${label}: toys frame with card text "${t.slice(0, 12)}..."`);
    for (const c of f.msg.carried) if (c.toy.kind === 'card' && !revealed.has(c.toy.id)) leaks.push(`${label}: toys frame names ${c.toy.id}, not revealed in its view`);
  }
  return { leaks: [...new Set(leaks)], toys };
}

function toyRates(frames) {
  const toys = ofType(frames, 'toys');
  const snapshots = ofType(frames, 'snapshot');
  const first = frames[0]?.at ?? 0;
  const seconds = ((frames[frames.length - 1]?.at ?? first) - first) / 1000;
  const buckets = new Map();
  for (const f of toys) buckets.set(Math.floor(f.at / 1000), (buckets.get(Math.floor(f.at / 1000)) ?? 0) + 1);
  return {
    seconds: Number(seconds.toFixed(1)),
    toys: toys.length,
    snapshots: snapshots.length,
    toysPerSecond: Number((toys.length / seconds).toFixed(3)),
    peakToysInOneSecond: Math.max(0, ...buckets.values()),
    toysPerSnapshot: Number((toys.length / Math.max(1, snapshots.length)).toFixed(4)),
  };
}

const STARVED_WAIT_MS = 30_000;

async function grab(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'] };
  const errors = { a: [], b: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const texts = { a: [], b: [] };
  const checks = {};
  const K = (k) => k.toUpperCase();
  const toyFrame = (type, extra) => JSON.stringify({ type, id: randomUUID(), ...extra });
  let links;
  try {
    for (const k of ['b', 'a']) {
      const ctx = await newContext(browser, url);
      if (k === 'b') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      const at = new URL(k === 'b' ? links.facLink : links.playerLink);
      at.search = k === 'b' ? '?at=summit' : '?at=ridge';
      await pages[k].goto(at.toString());
      await joinIsland(pages[k], ...names[k], { timeout: STARVED_WAIT_MS * 2 });
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true, STARVED_WAIT_MS)).you.id;
    }
    const { a, b } = pages;
    await viewWhere(b, 'B facilitating through the link', (v) => v.you.isFacilitator, STARVED_WAIT_MS);
    const advance = async (phase) => {
      await accepted(b, { type: 'phase/advance' }, 'B');
      for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${phase} in ${K(k)}`, (v) => v.phase === phase, STARVED_WAIT_MS);
    };
    await advance('review');
    await advance('gather');
    for (const k of ['a', 'b']) {
      for (const phrase of ['slow builds', 'calm releases']) {
        const text = `g${k}${texts[k].length}${tag} ${phrase}`;
        await accepted(pages[k], { type: 'card/add', column: k === 'a' ? 'well' : 'improve', text }, K(k));
        texts[k].push(text);
      }
    }
    const draftId = (await retroView(a)).myCards[0].ref.id;
    await accepted(b, { type: 'cards/reveal', force: false }, 'B');
    const cards = (await viewWhere(a, 'four cards revealed in A', (v) => v.cards.length === 4, STARVED_WAIT_MS)).cards.map((c) => c.id);
    await advance('cluster');
    await accepted(b, { type: 'theme/create', name: 'Flow', cards: [cards[0], cards[1]] }, 'B');
    await accepted(b, { type: 'theme/create', name: 'Signal', cards: [cards[2], cards[3]] }, 'B');
    await advance('vote');

    const homes = {};
    for (const [k, p] of Object.entries(pages)) {
      const w = (await waitFor(`${K(k)}'s four cubes in towers at the ridge`, STARVED_WAIT_MS, async () => {
        const w = await worldNow(p);
        return cards.every((id) => cubeOf(w, id).tower) ? w : null;
      })).value;
      homes[k] = Object.fromEntries(cards.map((id) => [id, cubeOf(w, id).at]));
    }
    const atHome = async (k, id, what) =>
      (await waitFor(`${K(k)}'s ${what}`, STARVED_WAIT_MS, async () => {
        const [w, t] = await Promise.all([worldNow(pages[k]), toysNow(pages[k])]);
        const cube = cubeOf(w, id);
        return !drawnOf(t, id) && cube.count === 1 && cube.tower && dist3(cube.at, homes[k][id]) < 0.01 ? cube.at : null;
      })).value;

    for (const [k, p] of Object.entries(pages)) {
      const t = await waitFor(`${K(k)}'s toy state from its join`, STARVED_WAIT_MS, async () => {
        const t = await toysNow(p);
        return t?.on === true ? t : null;
      });
      if (t.value.carried.length) fail(`${K(k)} starts with carried toys ${JSON.stringify(t.value.carried)}`);
    }
    await barTool(b, 'extras');
    if ((await barOf(b, 'grabbing').getAttribute('data-on')) !== 'true') fail("B's command bar does not show grabbing on");
    await barClose(b);

    await relock(a);
    await firstPerson(a);
    const { cube: first, aim } = await aimAtTowerCube(a);
    const C1 = first.id;
    await a.keyboard.press('KeyG');
    const holding = {};
    for (const [k, p] of Object.entries(pages)) {
      holding[k] = (await waitFor(`${K(k)} drawing ${C1} in A's hand`, STARVED_WAIT_MS, async () => {
        const s = await p.evaluate(
          ([id, you]) => {
            const H = window.__toys().rules.hand;
            const t = window.__toys();
            const carry = t.carried.find((c) => c.toy.id === id);
            const drawn = t.drawn.find((d) => d.toy.id === id);
            const body = you === window.__room.you() ? { position: window.__player.position(), ry: null } : window.__room.remotes().find((r) => r.id === you);
            if (!carry || carry.at !== 'held' || carry.holder !== you || !drawn?.point || !body) return null;
            const ry = body.ry ?? window.__camera.look().yaw + Math.PI;
            const [x, y, z] = body.position;
            const hand = { x: x + Math.sin(ry) * H.forward, y: y + H.up, z: z + Math.cos(ry) * H.forward };
            const gap = Math.hypot(drawn.point.x - hand.x, drawn.point.y - hand.y, drawn.point.z - hand.z);
            if (body.ry !== null) return { carry, drawn, body: body.position, hand, gap };
            const { yaw, pitch } = window.__camera.look();
            const [ex, ey, ez] = window.__camera.position();
            const f = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
            const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
            const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
            const d = [drawn.point.x - ex, drawn.point.y - ey, drawn.point.z - ez];
            const dot = (v) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
            const view = { forward: dot(f), right: dot(r), up: dot(u) };
            return { carry, drawn, body: body.position, hand, gap, view, mode: window.__camera.mode(), hands: window.__hands?.() ?? null };
          },
          [C1, ids.a],
        );
        if (!s) return null;
        if (!s.view) return s.gap < 0.35 ? s : null;
        const v = s.view;
        // In first person the cube sits in the arms' cradle: at the hands' anchor, between the mittens, below the crosshair.
        const hands = s.hands;
        if (s.mode !== 'first' || !hands?.anchor) return null;
        const off = Math.hypot(v.right - hands.anchor.x, v.up - hands.anchor.y, v.forward + hands.anchor.z);
        const between = hands.hands[0].x > hands.anchor.x && hands.hands[1].x < hands.anchor.x;
        return off < 0.05 && between && v.up < -0.1 && hands.hold === 'cradle' ? { ...s, off } : null;
      })).value;
      if (cubeOf(await worldNow(p), C1).count !== 0) fail(`${K(k)} still draws ${C1} in its tower while A holds it`);
    }
    checks.grab = { aim, holding };
    await a.screenshot({ path: join(dir, 'a-holding.png') });
    checks.holdingShots = { b: await shootToward(b, { x: holding.b.body[0], z: holding.b.body[2] }, join(dir, 'b-sees-a-holding.png')) };
    await b.evaluate(() => document.exitPointerLock());

    await a.evaluate(() => document.exitPointerLock());
    await a.waitForFunction(() => document.pointerLockElement === null, null, { timeout: 20_000 })
      .catch(async () => fail(`A kept pointer lock after exitPointerLock: ${JSON.stringify(await input(a))}, ${JSON.stringify(await frameRateNow(a))}`));
    await settle(a, 1200);
    await relock(a);
    await settle(a, 800);
    const still = carryOf(await toysNow(a), C1);
    if (still?.at !== 'held') fail(`the click that took pointer lock threw or dropped ${C1}: ${JSON.stringify(still)}`);
    checks.lockClickKeepsHold = still;

    const unknown = C1.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
    const rejectOf = async (page, toyId) => {
      const r = await rawReply(page, frames[page === a ? 'a' : 'b'], toyFrame('grab', { toy: { kind: 'card', id: toyId } }), STARVED_WAIT_MS);
      return r.msg.type === 'reject' ? r.msg.reason : { accepted: true };
    };
    const contested = { held: await rejectOf(b, C1), unknown: await rejectOf(b, unknown), draft: await rejectOf(b, draftId) };
    for (const [what, reason] of Object.entries(contested)) {
      if (reason.code !== 'toy-unavailable') fail(`B grabbing a ${what} card gave ${JSON.stringify(reason)}`);
    }
    if (carryOf(await toysNow(b), C1)?.holder !== ids.a) fail(`after B's grab ${C1} is no longer in A's hand`);
    checks.contested = contested;

    const towerAt = (await worldNow(a)).towers.map((t) => ({ x: t.x, z: t.z }));
    const looks = Array.from({ length: 24 }, (_, i) => ({ yaw: (i * Math.PI) / 12, pitch: 0.12 }));
    const [ax, , az] = await position(a);
    const dry = (await predictThrows(a, looks))
      .filter((p) => p.at && !p.wet && towerAt.every((t) => Math.hypot(t.x - p.at.x, t.z - p.at.z) > 4) && Math.hypot(p.at.x - ax, p.at.z - az) > 5)
      .sort((p, q) => Math.min(...towerAt.map((t) => Math.hypot(t.x - q.at.x, t.z - q.at.z))) - Math.min(...towerAt.map((t) => Math.hypot(t.x - p.at.x, t.z - p.at.z))))[0];
    if (!dry) fail('no look from the ridge predicts a dry landing clear of the towers');
    await lookAt(a, dry.yaw, dry.pitch);
    await settle(a, 300);
    await a.mouse.down();
    await a.mouse.up();
    const thrown = {};
    for (const [k, p] of Object.entries(pages)) {
      thrown[k] = (await waitFor(`${K(k)} seeing ${C1} thrown`, STARVED_WAIT_MS, async () => {
        const c = carryOf(await toysNow(p), C1);
        return c?.at === 'thrown' ? c : null;
      })).value;
    }
    const landingGap = dist3(thrown.a.landing.at, thrown.b.landing.at);
    if (landingGap > 0.5) fail(`A and B disagree on the landing by ${landingGap.toFixed(2)} m`);
    if (thrown.a.landing.wet) fail(`the dry throw landed wet at ${JSON.stringify(thrown.a.landing.at)} (predicted ${JSON.stringify(dry.at)})`);
    const lying = {};
    for (const [k, p] of Object.entries(pages)) {
      lying[k] = (await waitFor(`${K(k)} drawing ${C1} lying at its landing`, STARVED_WAIT_MS, async () => {
        const d = drawnOf(await toysNow(p), C1);
        return d?.at === 'ground' && dist3(d.point, thrown[k].landing.at) < 0.01 ? d : null;
      })).value;
    }
    await a.screenshot({ path: join(dir, 'a-thrown.png') });
    const home1 = {};
    for (const k of ['a', 'b']) home1[k] = await atHome(k, C1, `${C1} back home after its linger`);
    checks.dryThrow = { look: dry, landing: { a: thrown.a.landing, b: thrown.b.landing }, landingGap, predictedGap: dist3(dry.at, thrown.a.landing.at), lying, home: home1 };

    const { cube: second } = await aimAtTowerCube(a);
    const C2 = second.id;
    await a.keyboard.press('KeyG');
    await waitFor(`B seeing A hold ${C2}`, STARVED_WAIT_MS, async () => carryOf(await toysNow(b), C2)?.holder === ids.a);
    const station = (await a.evaluate(() => window.__stations())).find((s) => s.id === 'crystal');
    await walkInto(a, station);
    await promptAt(a, 'crystal', true, 'A');
    if (carryOf(await toysNow(a), C2)?.at !== 'held') fail(`A dropped ${C2} on the way to the crystal`);
    await a.keyboard.press('KeyG');
    const placed = {};
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `${K(k)} with ${C2} on the crystal`, (v) => v.crystal === C2, STARVED_WAIT_MS);
      placed[k] = (await waitFor(`${K(k)}'s world projecting ${C2}`, STARVED_WAIT_MS, async () => {
        const [w, t] = await Promise.all([worldNow(p), toysNow(p)]);
        const cube = cubeOf(w, C2);
        const atSocket = cube.count === 1 && Math.hypot(cube.at.x - w.crystal.socket[0], cube.at.y - w.crystal.socket[1], cube.at.z - w.crystal.socket[2]) < 0.01;
        return w.projection?.visible && w.crystal.card === C2 && atSocket && !carryOf(t, C2) ? { crystal: w.crystal, projection: w.projection } : null;
      })).value;
    }
    const placedText = (await retroView(a)).cards.find((c) => c.id === C2).text;
    if (placed.a.projection.text !== placedText) fail(`A projects "${placed.a.projection.text}", not "${placedText}"`);
    await relock(a);
    await hold(a, 'KeyA', 2500);
    const shot = await shootProjection(a, join(dir, 'a-crystal.png'), 'A after placing by G', { visible: true });
    if (await a.locator('[data-preview]').count()) fail('a card preview covers the projection shot, so its paper count proves nothing');
    checks.crystal = { card: C2, placed, shot };

    await relock(a);
    const { cube: third } = await aimAtTowerCube(a);
    const C3 = third.id;
    await a.keyboard.press('KeyG');
    await waitFor(`B seeing A hold ${C3}`, STARVED_WAIT_MS, async () => carryOf(await toysNow(b), C3)?.holder === ids.a);
    await barGrabbing(b);
    for (const [k, p] of Object.entries(pages)) {
      await waitFor(`${K(k)} with grabbing off and nothing carried`, STARVED_WAIT_MS, async () => {
        const t = await toysNow(p);
        return t.on === false && t.carried.length === 0;
      });
    }
    const home3 = {};
    for (const k of ['a', 'b']) home3[k] = await atHome(k, C3, `${C3} back home after grabbing went off`);
    await barTool(b, 'extras');
    await waitFor("B's command bar showing grabbing off", STARVED_WAIT_MS, async () => (await barOf(b, 'grabbing').getAttribute('data-on')) === 'false');
    await barClose(b);
    await relock(a);
    const aimOff = await aimAtTowerCube(a);
    const grabsSent = () => frames.a.sent.filter((f) => f.msg?.type === 'grab').length;
    const before = grabsSent();
    await a.keyboard.press('KeyG');
    await settle(a, 1500);
    if (grabsSent() !== before) fail('G sent a grab while grabbing is off');
    const offReject = await rejectOf(a, aimOff.cube.id);
    if (offReject.code !== 'toys-off') fail(`a grab while off gave ${JSON.stringify(offReject)}`);
    const notFac = await rawReply(a, frames.a, toyFrame('grabbing', { on: true }), STARVED_WAIT_MS);
    if (notFac.msg.type !== 'reject' || notFac.msg.reason.code !== 'not-facilitator') fail(`A switching grabbing on gave ${JSON.stringify(notFac.msg)}`);
    await barGrabbing(b);
    for (const [k, p] of Object.entries(pages)) await waitFor(`${K(k)} with grabbing back on`, STARVED_WAIT_MS, async () => (await toysNow(p)).on === true);
    checks.killFlag = { card: C3, home: home3, gSentNothing: true, offReject, notFacilitator: notFac.msg.reason };

    const sea = await a.evaluate(() => {
      const [x, , z] = window.__player.position();
      let best = null;
      for (let i = 0; i < 48; i++) {
        const a = (i * Math.PI * 2) / 48;
        for (let r = 1; r < 140; r++) {
          const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
          if (!window.__ground.isWater(px, pz)) continue;
          if (!best || r < best.r) best = { r, x: px, z: pz };
          break;
        }
      }
      return best;
    });
    if (sea) {
      const { cube: fourth } = await aimAtTowerCube(a);
      const C4 = fourth.id;
      await a.keyboard.press('KeyG');
      await waitFor(`B seeing A hold ${C4}`, STARVED_WAIT_MS, async () => carryOf(await toysNow(b), C4)?.holder === ids.a);
      await face(a, sea);
      await a.keyboard.down('KeyW');
      await a
        .waitForFunction((s) => {
          const [x, , z] = window.__player.position();
          return Math.hypot(s.x - x, s.z - z) < 8;
        }, sea, { polling: 'raf', timeout: 30_000 })
        .catch(async () => fail(`never reached the shore at ${sea.x.toFixed(1)},${sea.z.toFixed(1)}: at ${JSON.stringify(await position(a))}`))
        .finally(() => a.keyboard.up('KeyW'));
      await settle(a, 600);
      let wet = null;
      for (let i = 0; i < 6 && !wet; i++) {
        const [x, , z] = await position(a);
        const yaw = Math.atan2(-(sea.x - x), -(sea.z - z));
        [wet] = (await predictThrows(a, [{ yaw, pitch: 0.35 }])).filter((p) => p.wet);
        if (!wet) await hold(a, 'KeyW', 150);
      }
      if (!wet) fail(`no throw from ${JSON.stringify(await position(a))} predicts a landing in the sea`);
      await lookAt(a, wet.yaw, wet.pitch);
      await settle(a, 300);
      if (carryOf(await toysNow(a), C4)?.at !== 'held') fail(`A no longer holds ${C4} at the shore (respawned?)`);
      await a.mouse.down();
      await a.mouse.up();
      const splash = {};
      for (const [k, p] of Object.entries(pages)) {
        splash[k] = (await waitFor(`${K(k)} seeing ${C4} thrown`, STARVED_WAIT_MS, async () => {
          const c = carryOf(await toysNow(p), C4);
          return c?.at === 'thrown' ? c : null;
        })).value;
      }
      if (!splash.a.landing.wet || !splash.b.landing.wet) fail(`the sea throw is not wet: ${JSON.stringify(splash.a.landing)}`);
      const wetGap = dist3(splash.a.landing.at, splash.b.landing.at);
      if (wetGap > 0.5) fail(`A and B disagree on the sea landing by ${wetGap.toFixed(2)} m`);
      await a.screenshot({ path: join(dir, 'a-sea-throw.png') });
      const home4 = {};
      for (const k of ['a', 'b']) home4[k] = await atHome(k, C4, `${C4} back home from the sea`);
      checks.seaThrow = { card: C4, sea, look: wet, landing: { a: splash.a.landing, b: splash.b.landing }, landingGap: wetGap, home: home4 };
    } else checks.seaThrow = 'no water within 140 m of the ridge';

    const secrets = new Set([links.token, createHash('sha256').update(links.token).digest('hex')]);
    for (const p of Object.values(pages)) for (const t of await storedTokens(p)) secrets.add(t);
    const allTexts = Object.values(texts).flat();
    const leaks = [];
    checks.frames = {};
    for (const k of ['a', 'b']) {
      const found = frameLeaks(k, frames[k].received, {
        secrets: [...secrets],
        playerIds: Object.values(ids),
        othersTexts: Object.entries(texts).filter(([j]) => j !== k).flatMap(([, t]) => t),
        ownMoods: [],
      });
      const toyFound = toyFrameLeaks(k, frames[k].received, allTexts);
      leaks.push(...found.leaks, ...toyFound.leaks);
      checks.frames[k] = { received: frames[k].received.length, cards: found.cards, textHits: found.textHits, toyFrames: toyFound.toys };
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);
    const rates = { a: toyRates(frames.a.received), b: toyRates(frames.b.received) };

    const summary = {
      roomId: links.roomId,
      grabbed: C1,
      landingGap: checks.dryThrow.landingGap,
      sea: typeof checks.seaThrow === 'string' ? checks.seaThrow : { landingGap: checks.seaThrow.landingGap, wet: checks.seaThrow.landing.a.wet },
      contested: checks.contested,
      crystal: C2,
      killFlag: { offReject: checks.killFlag.offReject.code, notFacilitator: checks.killFlag.notFacilitator.code },
      rates,
    };
    const result = { feature: 'grab', url: links.playerLink, ...summary, checks, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length) fail(`page errors:\n${[...errors.a, ...errors.b].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

async function platesDom(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-gather]');
    if (!root) return null;
    return [...root.querySelectorAll('[data-card-revealed]')].map((card) => {
      const plate = card.querySelector('[data-author-plate]');
      const style = plate ? getComputedStyle(plate) : null;
      return {
        text: card.querySelector('.gather-text, [data-card-editor]')?.textContent ?? '',
        plate: plate ? { initials: plate.getAttribute('data-author-plate'), label: plate.textContent, background: style.backgroundColor, color: style.color } : null,
      };
    });
  });
}

const rgbHex = (css) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css ?? '');
  return m ? `#${m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase()}` : null;
};

/**
 * Walks to a point in front of a plate, out along the face it sits on, then looks at it,
 * so the shot shows the plate rather than a side of the cube. Returns what the aim names.
 */
async function walkToPlate(page, plate) {
  const cube = (await page.evaluate(() => window.__world().cubes)).find((c) => c.id === plate.card);
  const out = { x: plate.x - cube.x, z: plate.z - cube.z };
  const len = Math.hypot(out.x, out.z);
  const front = { x: plate.x + (out.x / len) * 1.7, z: plate.z + (out.z / len) * 1.7 };
  // At SwiftShader frame rates one frame of walking covers more than the 0.35 m circle, so a hold that waits to be
  // inside it can step over it and never arrive; walkBand stops once the player passes it and walks back.
  await walkBand(page, front, 0, 0.35, 'the front of the plate', 16);
  await settle(page, 300);
  await face(page, { x: plate.x, y: plate.y, z: plate.z }, { pitch: true });
  return (await waitFor('the aim on the plated cube', 3_000, () => page.evaluate(() => (window.__aim()?.kind === 'card' ? window.__aim() : null)))).value;
}

/** Waits until the world draws one plate per loose revealed cube, each matching that card's author in the view. */
async function cubePlates(page, who, stage) {
  let last = null;
  const found = await waitFor(`${who}'s cube plates ${stage}`, 10_000, async () => {
    const { v, w } = await page.evaluate(() => ({ v: window.__retro.view(), w: window.__world() }));
    const loose = v.cards.filter((c) => c.theme === null);
    last = { cards: loose.length, plates: w.plates.length };
    if (w.plates.length !== loose.length) return null;
    for (const c of loose) {
      const p = w.plates.find((x) => x.card === c.id);
      if (!p || p.initials !== c.author?.initials || p.colour !== c.author?.colour) return null;
    }
    return w.plates;
  }).catch((e) => fail(`${e.message} (last ${JSON.stringify(last)})`));
  return found.value;
}

async function revealAuthors(url, dir) {
  const browser = await launchBrowser();
  // B's initials come from the prefill; C overwrites the prefill, so both paths reach the server as JM.
  const joins = { a: ['Ana', 'coral', null], b: ['Jo Marsh', 'sky', null], c: ['Cyd', 'mint', 'jm'] };
  const expected = { a: { initials: 'AN', colour: '#F4A6A6' }, b: { initials: 'JM', colour: '#A9D8F5' }, c: { initials: 'JM', colour: '#A8E6C4' } };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  /** Every card written, in add order: { k, text, batch }. */
  const cards = [];
  const K = (k) => k.toUpperCase();
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      if (k === 'b') {
        await pages.b.getByLabel('Your name').fill(joins.b[0]);
        const prefilled = await pages.b.getByLabel('Your initials').inputValue();
        if (prefilled !== 'JM') fail(`the initials field prefilled "${prefilled}" from "${joins.b[0]}"`);
      }
      await joinIsland(pages[k], joins[k][0], joins[k][1], { initials: joins[k][2] });
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    for (const [p, mood] of [[b, 1], [c, 3]]) await accepted(p, { type: 'mood/log', mood }, 'mood');

    for (const [k, p] of Object.entries(pages)) await openBoard(p, K(k));
    await barAdvance(a);
    await viewWhere(a, 'review in A', (v) => v.phase === 'review');
    await barAdvance(a);
    for (const [k, p] of Object.entries(pages)) {
      await viewWhere(p, `gather in ${K(k)}`, (v) => v.phase === 'gather');
      await p.locator('[data-gather]').waitFor({ timeout: 5_000 });
    }
    // The drawer's Reveal authors waits for the first batch (spec roomTools.revealAuthors.enabledAfter).
    await barDrawer(a);
    const noteBefore = { disabled: await barOf(a, 'revealAuthors').isDisabled() };
    if (!noteBefore.disabled) fail('Reveal authors is enabled before the first batch');

    const add = async (k, column, phrase) => {
      const text = `${k}${cards.length}${tag} ${phrase}`;
      await accepted(pages[k], { type: 'card/add', column, text }, K(k));
      const card = { k, text, batch: null };
      cards.push(card);
      return card;
    };
    await add('a', 'well', 'pairing on the hard bits');
    await add('b', 'improve', 'releases felt rushed');
    await add('c', 'ask', 'who owns the budget');
    await add('b', 'well', 'good docs');

    await barReveal(a);
    for (const x of cards) x.batch = 1;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `the first batch in ${K(k)}`, (v) => v.batches === 1 && v.cards.length === 4);

    // The stepped count: right after a reveal the snapshot is fresh, so B's draft must not move A's or C's count.
    const late = await add('b', 'ask', 'flaky builds again');
    const sampled = [];
    const sampleUntil = Date.now() + 5_000;
    while (Date.now() < sampleUntil) {
      sampled.push({ at: Date.now(), a: (await retroView(a)).pending, c: (await retroView(c)).pending });
      await settle(a, 250);
    }
    const zero = JSON.stringify({ well: 0, improve: 0, ask: 0 });
    const moved = sampled.filter((s) => JSON.stringify(s.a) !== zero || JSON.stringify(s.c) !== zero);
    if (moved.length) fail(`B's draft moved another player's count within ${sampled.at(-1).at - sampled[0].at} ms: ${JSON.stringify(moved[0])}`);
    const ownLive = (await retroView(b)).myCards.some((m) => m.text === late.text && m.ref.kind === 'draft');
    if (!ownLive) fail("B's own draft is not in B's view at once");

    for (const [k, p] of Object.entries(pages)) await boardShot(p, join(dir, `${k}-before.png`), `${K(k)} before reveal-authors`);
    const ownRevealed = (p) => p.$$eval('[data-card-revealed]', (els) => els.filter((el) => el.querySelector('[data-card-action]')).map((el) => ({
      text: el.querySelector('.gather-text').textContent,
      actions: [...el.querySelectorAll('[data-card-action]')].map((b) => b.getAttribute('data-card-action')),
    })));
    for (const [k, p] of Object.entries(pages)) {
      const open = await ownRevealed(p);
      if (open.length) fail(`${K(k)} can edit ${open.length} revealed cards before the action`);
      const plates = (await platesDom(p)).filter((x) => x.plate);
      if (plates.length) fail(`${K(k)} shows ${plates.length} author plates before the action`);
      const w = await p.evaluate(() => window.__world());
      if (w.cubes.length !== 4) fail(`${K(k)} draws ${w.cubes.length} revealed cubes for the first batch of four`);
      if (w.plates.length) fail(`${K(k)} draws ${w.plates.length} cube plates before the action`);
    }
    const actionAt = Date.now();
    await barClick(a, 'revealAuthors');
    const confirmBox = barOf(a, '[data-confirm="revealAuthors"]');
    await confirmBox.waitFor({ timeout: 5_000 });
    const confirmText = (await confirmBox.locator('p').textContent()).trim();
    for (const phrase of ['Cannot be undone', 'initials and colours on every revealed card', 'including cards revealed later']) {
      if (!confirmText.includes(phrase)) fail(`the confirmation "${confirmText}" lacks "${phrase}"`);
    }
    await confirmBox.screenshot({ path: join(dir, 'a-authors-confirm.png') });
    await barConfirm(a, 'revealAuthors');
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `authors revealed in ${K(k)}`, (v) => v.authorsRevealed && v.cards.every((x) => x.author));
    // The bar keeps no "authors are shown" line: the cards' plates are the evidence, checked below.
    const noteAfter = null;

    const writer = (text) => cards.find((x) => x.text === text)?.k;
    const checkPlates = async (stage) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        const v = await retroView(p);
        const dom = (await waitFor(`${K(k)} plates ${stage}`, 5_000, async () => {
          const d = await platesDom(p);
          return d && d.length === v.cards.length && d.every((x) => x.plate) ? d : null;
        })).value;
        for (const card of v.cards) {
          const want = expected[writer(card.text)];
          if (JSON.stringify(card.author) !== JSON.stringify(want)) fail(`${stage}: ${K(k)}'s view attributes "${card.text}" to ${JSON.stringify(card.author)}, expected ${JSON.stringify(want)}`);
          const el = dom.find((x) => x.text.includes(card.text.split(' ')[0]));
          if (!el) fail(`${stage}: ${K(k)} shows no card for "${card.text}"`);
          if (el.plate.initials !== want.initials || rgbHex(el.plate.background) !== want.colour) fail(`${stage}: ${K(k)}'s plate on "${card.text}" is ${JSON.stringify(el.plate)}`);
          if (!el.plate.label.includes(`Written by ${want.initials}`)) fail(`${stage}: ${K(k)}'s plate label is "${el.plate.label}"`);
        }
        out[k] = dom.map((x) => ({ initials: x.plate.initials, background: rgbHex(x.plate.background), ink: rgbHex(x.plate.color) }));
      }
      return out;
    };
    const platesAfter = await checkPlates('after reveal-authors');
    for (const [k, p] of Object.entries(pages)) {
      const open = await ownRevealed(p);
      const want = cards.filter((x) => x.k === k && x.batch === 1).map((x) => x.text).sort();
      if (open.map((x) => x.text).sort().join('|') !== want.join('|') || open.some((x) => x.actions.join() !== 'edit,delete')) {
        fail(`after reveal-authors ${K(k)} has controls on ${JSON.stringify(open)}, expected Edit and Delete on ${JSON.stringify(want)}`);
      }
    }
    const jm = new Set(platesAfter.a.filter((x) => x.initials === 'JM').map((x) => x.background));
    if (jm.size !== 2) fail(`the two JM authors show ${jm.size} plate colours: ${[...jm]}`);
    for (const [k, p] of Object.entries(pages)) await boardShot(p, join(dir, `${k}-after.png`), `${K(k)} after reveal-authors`);
    const cubesAfter = {};
    for (const [k, p] of Object.entries(pages)) cubesAfter[k] = await cubePlates(p, K(k), 'after reveal-authors');
    const jmCubes = new Set(cubesAfter.a.filter((x) => x.initials === 'JM').map((x) => x.colour));
    if (jmCubes.size !== 2) fail(`the two JM authors' cubes show ${jmCubes.size} plate colours: ${[...jmCubes]}`);

    await viewWhere(a, "B's late draft in A's stepped count", (v) => v.pending.ask === 1, PENDING_STEP_WAIT_MS);
    const stepAt = Date.now();
    await add('c', 'improve', 'standups ran long');
    await barReveal(a, { force: true });
    for (const x of cards) x.batch ??= 2;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `the second batch in ${K(k)}`, (v) => v.batches === 2 && v.cards.length === 6);
    const platesSecond = await checkPlates('after the second batch');
    for (const [k, p] of Object.entries(pages)) await boardShot(p, join(dir, `${k}-second.png`), `${K(k)} after the second batch`);
    const cubesSecond = {};
    for (const [k, p] of Object.entries(pages)) cubesSecond[k] = await cubePlates(p, K(k), 'after the second batch');

    // A gathers everyone to the meadow, photographs the plated cubes, then walks up to the nearest one.
    for (const p of Object.values(pages)) await closeBoard(p);
    const teleportsBefore = await a.evaluate(() => window.__world().teleports);
    await a.evaluate(() => document.exitPointerLock());
    await barClick(a, 'gather');
    await waitFor('A teleported to the meadow', 5_000, async () => (await a.evaluate(() => window.__world().teleports)) > teleportsBefore);
    await settle(a, 1_200);
    const plated = (await a.evaluate(() => window.__world().plates));
    const centre = { x: plated.reduce((t, x) => t + x.x, 0) / plated.length, z: plated.reduce((t, x) => t + x.z, 0) / plated.length };
    const cubeShots = { wide: await shootToward(a, centre, join(dir, 'a-cubes-wide.png')) };
    const view = await retroView(a);
    const cardId = (text) => view.cards.find((x) => x.text === text).id;
    const target = cubesSecond.a.find((x) => x.card === cardId(cards.find((x) => x.k === 'c' && x.batch === 2).text));
    const near = await walkToPlate(a, target);
    if (near.id !== target.card) fail(`walking up to C's second-batch cube, the aim names ${near.id}`);
    await a.screenshot({ path: join(dir, 'a-cube-close.png') });
    const nearPlate = cubesSecond.a.find((x) => x.card === near.id);
    if (!nearPlate) fail(`the cube A walked up to (${near.id}) has no plate`);

    const playerIds = new Set(Object.values(ids));
    for (const k of ['a', 'b', 'c']) for (const v of viewsIn(frames[k].received)) for (const pl of v.players) playerIds.add(pl.id);
    const leaks = [];
    const counted = { viewFrames: 0, beforeAction: 0, afterAction: 0, attributedCards: 0 };
    for (const k of ['a', 'b', 'c']) {
      const ownMood = k === 'b' ? 1 : k === 'c' ? 3 : null;
      for (const f of frames[k].received) {
        for (const leak of cardLeaks(f, playerIds, { authorsMayShow: true })) leaks.push(`${k}: ${leak}`);
        if (f.at < actionAt && /"author"\s*:/.test(f.raw)) leaks.push(`${k}: author key before the action was clicked`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        for (const x of cards) {
          if (x.k === k || !f.raw.includes(x.text.split(' ')[0])) continue;
          if (!v || !v.cards.some((card) => card.text === x.text)) leaks.push(`${k}: ${x.text} before its reveal`);
        }
        if (!v) continue;
        counted.viewFrames++;
        if (v.authorsRevealed) {
          counted.afterAction++;
          counted.attributedCards += v.cards.length;
        } else counted.beforeAction++;
        if (v.mood.mine !== null && v.mood.mine !== ownMood) leaks.push(`${k}: mood.mine ${v.mood.mine}`);
        if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`${k}: open mood carries ${Object.keys(v.mood)}`);
        if (v.mood.kind === 'closed' && v.mood.histogram !== null && v.mood.histogram.reduce((x, y) => x + y, 0) < 3) leaks.push(`${k}: a histogram of fewer than three moods`);
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);
    if (!counted.beforeAction || !counted.afterAction) fail(`frames on both sides of the action are needed: ${JSON.stringify(counted)}`);

    const summary = {
      roomId: links.roomId,
      players: Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, { id, ...expected[k] }])),
      bar: { noteBefore, confirmText, noteAfter },
      stepped: { samples: sampled.length, windowMs: sampled.at(-1).at - sampled[0].at, stepSeenAfterMs: stepAt - actionAt },
      platesAfter,
      platesSecond,
      cubes: { after: cubesAfter.a, second: cubesSecond.a, shots: cubeShots, close: { card: near.id, plate: nearPlate } },
      frameChecks: { ...counted, framesReceived: { a: frames.a.received.length, b: frames.b.received.length, c: frames.c.received.length } },
    };
    const result = { feature: 'reveal-authors', url: links.playerLink, ...summary, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: joins[k][0], ids, cards, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

/** art/island/look.json palette.card: the body every cube shows when it is nobody's to colour. */
const CARD_BODY = '#FFFDF5';

/**
 * Every card cube a page draws with its body colour, by where it is: loose at the
 * monoliths, in a tower, at the crystal (socket or flying), carried or lying, and the
 * viewer's own drafts. Bodies are read from the meshes' instance or vertex colours.
 */
const paintNow = (page) =>
  page.evaluate(() => {
    const w = window.__world();
    return { cubes: w.cubes, drafts: w.drafts, carried: w.carried, faceDown: w.faceDown, faceDownBody: w.faceDownBody, plates: w.plates };
  });

/** The middle of a set of drawn cubes, for a shot that frames them. */
const centreOf = (list) => ({ x: list.reduce((t, c) => t + c.x, 0) / list.length, y: list.reduce((t, c) => t + c.y, 0) / list.length, z: list.reduce((t, c) => t + c.z, 0) / list.length });

async function authorCubes(url, dir) {
  // Three software-GL pages and a local room on a shared box: frames can starve for tens of seconds.
  const WAIT = STARVED_WAIT_MS * 2;
  const browser = await launchBrowser();
  const joins = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const colourOf = { a: '#F4A6A6', b: '#A9D8F5', c: '#A8E6C4' };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const tag = randomBytes(3).toString('hex');
  const checks = {};
  const K = (k) => k.toUpperCase();
  const toyFrame = (type, extra) => JSON.stringify({ type, id: randomUUID(), ...extra });
  let links;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') links = await createRoom(ctx, url);
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      const at = new URL(k === 'a' ? links.facLink : links.playerLink);
      at.search = '?at=meadow';
      await pages[k].goto(at.toString(), { timeout: WAIT * 1.5 });
      await joinIsland(pages[k], ...joins[k], { timeout: WAIT * 2 });
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true, WAIT)).you.id;
      // Software GL compiles the meadow's shaders for minutes on a busy box; one page at a time, before anything is timed.
      await waitFor(`${K(k)}'s first drawn frame`, 300_000, () => pages[k].evaluate(() => (window.__renderInfo?.().calls ?? 0) > 0));
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator, WAIT);
    const advance = async (phase) => {
      await accepted(a, { type: 'phase/advance' }, 'A');
      for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${phase} in ${K(k)}`, (v) => v.phase === phase, WAIT);
    };
    await advance('review');
    await advance('gather');

    /** text -> writer key, so every check knows whose colour a card may show. */
    const writer = {};
    const add = async (k, column, phrase) => {
      const text = `${k}${Object.keys(writer).length}${tag} ${phrase}`;
      await accepted(pages[k], { type: 'card/add', column, text }, K(k));
      writer[text] = k;
    };
    await add('b', 'well', 'pairing helped');
    await add('b', 'improve', 'slow builds');
    await add('c', 'improve', 'noisy alerts');
    await add('c', 'ask', 'who owns staging');
    await add('a', 'well', 'calm releases');

    // (a) drafts: every page draws its own drafts in its own colour, and other players' only as plain face-down blocks.
    const draftsShown = {};
    for (const [k, p] of Object.entries(pages)) {
      const own = Object.values(writer).filter((w) => w === k).length;
      const others = Object.keys(writer).length - own;
      const s = (await waitFor(`${K(k)}'s drafts and face-down blocks`, PENDING_STEP_WAIT_MS, async () => {
        const s = await paintNow(p);
        return s.drafts.length === own && s.faceDown === own + others ? s : null;
      })).value;
      const wrong = s.drafts.filter((d) => d.body !== colourOf[k]);
      if (wrong.length) fail(`${K(k)} draws its drafts in ${wrong.map((d) => d.body)}, expected ${colourOf[k]}`);
      if (s.faceDownBody !== CARD_BODY) fail(`${K(k)} draws other players' face-down blocks in ${s.faceDownBody}`);
      draftsShown[k] = { drafts: s.drafts.map((d) => d.body), faceDownBody: s.faceDownBody, faceDown: s.faceDown };
    }
    checks.drafts = draftsShown;
    checks.draftShot = await shootToward(b, centreOf((await paintNow(b)).drafts), join(dir, 'b-drafts.png'));

    await accepted(a, { type: 'cards/reveal', force: false }, 'A');
    const n = Object.keys(writer).length;
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `${n} cards revealed in ${K(k)}`, (v) => v.cards.length === n, WAIT);
    const cardIds = Object.fromEntries((await retroView(a)).cards.map((x) => [x.text, x.id]));
    const whose = Object.fromEntries(Object.entries(cardIds).map(([text, id]) => [id, writer[text]]));

    /**
     * Before the latch no page colours any revealed card, its writer's included (T81); after it,
     * every card is in its author's colour. `list` names where each cube is drawn.
     */
    const expectBodies = (k, list, latched, where) => {
      for (const cube of list) {
        const author = whose[cube.id];
        if (!author) fail(`${K(k)} draws an unknown card ${cube.id} ${where}`);
        const want = latched ? colourOf[author] : CARD_BODY;
        if (cube.body !== want) fail(`${K(k)} draws ${K(author)}'s card ${cube.id} ${where} in ${cube.body}, expected ${want}${latched ? ' after reveal-authors' : ' before it'}`);
      }
    };
    const bodiesWhere = async (stage, latched, test) => {
      const out = {};
      for (const [k, p] of Object.entries(pages)) {
        let last = null;
        const s = (await waitFor(`${K(k)}'s cubes ${stage}`, WAIT, async () => {
          const s = await paintNow(p);
          last = s;
          return test(s) ? s : null;
        }).catch((e) => fail(`${e.message}; last ${JSON.stringify(last)}`))).value;
        expectBodies(k, s.cubes, latched, stage);
        expectBodies(k, s.carried, latched, `${stage}, carried`);
        out[k] = { cubes: s.cubes.map((x) => ({ id: x.id, owner: whose[x.id], body: x.body })), carried: s.carried.map((x) => ({ id: x.id, body: x.body })) };
      }
      return out;
    };
    checks.looseBefore = await bodiesWhere('loose before reveal-authors', false, (s) => s.cubes.length === n && s.drafts.length === 0);
    const looseCentre = centreOf((await paintNow(a)).cubes);
    const before = {
      a: await shootToward(a, looseCentre, join(dir, 'a-loose-before.png')),
      b: await shootToward(b, looseCentre, join(dir, 'b-loose-before.png')),
    };

    // Towers, the crystal socket and a carried cube, all before the latch.
    const byWriter = (k) => Object.entries(cardIds).filter(([text]) => writer[text] === k).map(([, id]) => id);
    const [b1, b2] = byWriter('b');
    const [c1, c2] = byWriter('c');
    await advance('cluster');
    await accepted(a, { type: 'theme/create', name: 'Flow', cards: [b1, c1] }, 'A');
    checks.towerBefore = await bodiesWhere('in a tower before reveal-authors', false, (s) => s.cubes.filter((x) => x.where === 'tower').length === 2);
    await accepted(a, { type: 'crystal/place', card: c2 }, 'A');
    checks.socketBefore = await bodiesWhere('at the crystal before reveal-authors', false, (s) => s.cubes.some((x) => x.id === c2 && x.where === 'socket'));
    const grab = async (page, k, id) => {
      const r = await rawReply(page, frames[k], toyFrame('grab', { toy: { kind: 'card', id } }), WAIT);
      if (r.msg.type !== 'ack') fail(`${K(k)} grabbing ${id} gave ${JSON.stringify(r.msg)}`);
    };
    const drop = (page, k) => rawReply(page, frames[k], toyFrame('drop', {}), WAIT);
    await grab(c, 'c', b2);
    checks.carriedBefore = await bodiesWhere('carried before reveal-authors', false, (s) => s.carried.some((x) => x.id === b2));
    await drop(c, 'c');
    await bodiesWhere('after the drop', false, (s) => !s.carried.some((x) => x.id === b2) && s.cubes.some((x) => x.id === b2));

    // Cube meshes are counted across the whole scene, not the frame: a whole-frame count either side of the latch
    // also caught whoever walked into A's view meanwhile, and eyelids that draw only mid-blink.
    const cardMeshesBefore = (await a.evaluate(() => window.__world())).cardMeshes;

    // The latch. Nothing that reached any page before this moment may link a card to its author.
    const actionAt = Date.now();
    await accepted(a, { type: 'authors/reveal' }, 'A');
    for (const [k, p] of Object.entries(pages)) await viewWhere(p, `authors revealed in ${K(k)}`, (v) => v.authorsRevealed && v.cards.every((x) => x.author), WAIT);

    checks.after = await bodiesWhere('after reveal-authors', true, (s) => s.cubes.length === n && s.cubes.every((x) => x.body !== CARD_BODY));
    // Bodies recolour in place: the latch adds no cube mesh of its own, only T36's plates.
    const { cardMeshes: cardMeshesAfter, plateMeshes: addedPlates } = await a.evaluate(() => window.__world());
    if (cardMeshesAfter !== cardMeshesBefore) fail(`the latch took the scene from ${cardMeshesBefore} to ${cardMeshesAfter} cube meshes`);
    // The plates' own draws, with A standing still and looking at the loose cubes.
    // Each plate may cost a call in the scene, shadow and ink passes.
    await shootToward(a, looseCentre, join(dir, 'a-calls.png'));
    await settle(a, 800);
    const { calls: plateCalls } = await drawsOf(a, ['card-plates'], 'the plates');
    checks.drawCalls = { cardMeshesBefore, cardMeshesAfter, plateMeshes: addedPlates, plateCalls };
    if (plateCalls > 3 * addedPlates) fail(`the plates make ${plateCalls} draw calls a frame for ${addedPlates} plate meshes`);
    // A flight: the socket cube flies home and another card flies up; catch one in the air.
    await accepted(a, { type: 'crystal/place', card: b1 }, 'A');
    const flying = {};
    for (const [k, p] of Object.entries(pages)) {
      flying[k] = (await waitFor(`${K(k)} drawing a cube in flight`, 4_000, async () => {
        const s = await paintNow(p);
        const f = s.cubes.filter((x) => x.where === 'flying');
        return f.length ? f : null;
      }).catch(() => null))?.value ?? null;
      if (flying[k]) expectBodies(k, flying[k], true, 'in flight');
    }
    if (!Object.values(flying).some(Boolean)) fail('no page drew a cube in flight to the crystal');
    checks.flying = flying;
    checks.socketAfter = await bodiesWhere('at the crystal after reveal-authors', true, (s) => s.cubes.some((x) => x.id === b1 && x.where === 'socket') && !s.cubes.some((x) => x.where === 'flying'));
    await grab(a, 'a', c1);
    checks.carriedAfter = await bodiesWhere('carried after reveal-authors', true, (s) => s.carried.some((x) => x.id === c1));
    await drop(a, 'a');
    checks.lyingOrHome = await bodiesWhere('after the second drop', true, (s) => !s.carried.some((x) => x.id === c1 && x.where === 'carried'));

    await accepted(a, { type: 'crystal/clear' }, 'A');
    await bodiesWhere('with the crystal cleared', true, (s) => !s.cubes.some((x) => x.where === 'socket' || x.where === 'flying'));
    const after = {
      a: await shootToward(a, looseCentre, join(dir, 'a-loose-after.png')),
      b: await shootToward(b, looseCentre, join(dir, 'b-loose-after.png')),
    };

    const playerIds = new Set(Object.values(ids));
    const leaks = [];
    const counted = { beforeAction: 0, afterAction: 0 };
    for (const k of ['a', 'b', 'c']) {
      for (const f of frames[k].received) {
        for (const leak of cardLeaks(f, playerIds, { authorsMayShow: true })) leaks.push(`${k}: ${leak}`);
        const v = f.msg?.type === 'view' ? f.msg.view : null;
        if (f.at < actionAt) {
          if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: an author key before reveal-authors`);
          // No player's colour may ride on any card-bearing field before the latch.
          if (v) {
            for (const card of v.cards) {
              const raw = JSON.stringify(card);
              for (const [w, colour] of Object.entries(colourOf)) if (raw.includes(colour)) leaks.push(`${k}: card ${card.id} carries ${K(w)}'s colour`);
            }
          }
        }
        if (v) counted[v.authorsRevealed ? 'afterAction' : 'beforeAction']++;
      }
    }
    if (leaks.length) fail(`frame leaks: ${[...new Set(leaks)].join(', ')}`);
    if (!counted.beforeAction || !counted.afterAction) fail(`frames on both sides of the action are needed: ${JSON.stringify(counted)}`);

    const summary = { roomId: links.roomId, colours: colourOf, frameChecks: counted, drawCalls: checks.drawCalls, shots: { before, after } };
    const result = { feature: 'author-cubes', url: links.playerLink, ...summary, checks, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (errors.a.length || errors.b.length || errors.c.length) fail(`page errors:\n${[...errors.a, ...errors.b, ...errors.c].join('\n')}`);
    result.summary = summary;
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: joins[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    await browser.close();
  }
}

// T41. Mirrors src/toys/stack.ts.
const RIDE_HEIGHT = 1.25;
const SMALL_VIEWPORT = { width: 800, height: 450 };

const carryNow = (page) => page.evaluate(() => window.__carry());
const modeNow = (page) => page.evaluate(() => window.__player.mode());
const ridersOf = (c) => Object.fromEntries(c.riders);

/** Walks onto a point (players do not collide with each other). Returns the distance left. */
const stepOnto = (page, target, within = 0.35) => walkBand(page, target, 0, within, 'the spot', 16);

/**
 * Walks to within 0.9 to 3.7 m of a point. Wider than approach(): at a few frames a second a
 * frame of walking covers more than two metres, so a narrow band is overshot both ways.
 */
const nearPlayer = (page, target) => walkBand(page, target, 0.9, 3.7, 'the player', 16);

/** Stands 0.9 to 3.7 m from another player and looks at their chest until the grab aim names them. */
async function aimAtPlayer(page, id) {
  const feetOf = async () => {
    const f = (await waitFor(`player ${id} drawn`, 60_000, async () => (await carryNow(page)).drawn[id])).value;
    return { x: f[0], y: f[1], z: f[2] };
  };
  await nearPlayer(page, await feetOf());
  for (let i = 0; i < 4; i++) {
    const f = await feetOf();
    await face(page, { x: f.x, y: f.y + 0.7, z: f.z }, { pitch: true });
    const aimed = (await carryNow(page)).aimedPlayer;
    if (aimed?.id === id) return aimed;
  }
  fail(`the grab aim never named ${id}: ${JSON.stringify((await carryNow(page)).aimedPlayer)}`);
}

async function tapSpace(page, times, gapMs) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(gapMs);
  }
}

async function throwPlayers(url, dir) {
  // One browser per player: each gets its own GPU process, so three software-GL pages draw in parallel.
  const browsers = [];
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [] };
  const frames = {};
  const pages = {};
  const ctxs = {};
  const ids = {};
  const checks = {};
  const K = (k) => k.toUpperCase();
  const raw = (type, extra) => JSON.stringify({ type, id: randomUUID(), ...extra });
  const ridersEverywhere = async (what, want, keys = Object.keys(pages)) => {
    const wantJson = JSON.stringify(Object.entries(want).map(([r, m]) => [ids[r], ids[m]]).sort());
    for (const k of keys) {
      await waitFor(`${K(k)} with ${what}`, 90_000, async () => JSON.stringify((await carryNow(pages[k])).riders.sort()) === wantJson);
    }
  };
  let links;
  try {
    for (const k of ['b', 'a', 'c']) {
      // Three software-GL pages at once: a smaller canvas keeps each one drawing several frames a second.
      const browser = await launchBrowser();
      browsers.push(browser);
      ctxs[k] = await browser.newContext({ viewport: SMALL_VIEWPORT });
      if (k === 'b') links = await createRoom(ctxs[k], url);
      pages[k] = await ctxs[k].newPage();
      watchErrors(pages[k], errors[k]);
      frames[k] = recordRaw(pages[k]);
      const at = new URL(k === 'b' ? links.facLink : links.playerLink);
      at.search = '?at=fire';
      await pages[k].goto(at.toString());
      await joinIsland(pages[k], ...names[k], { timeout: 60_000 });
      ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true, 90_000)).you.id;
    }
    const { a, b, c } = pages;
    await viewWhere(b, 'B facilitating', (v) => v.you.isFacilitator, 90_000);
    for (const [k, p] of Object.entries(pages)) {
      await waitFor(`${K(k)} drawing both others`, 90_000, async () => Object.keys((await carryNow(p)).drawn).length === 2);
      await waitFor(`${K(k)} with grabbing on`, 90_000, async () => (await toysNow(p))?.on === true);
    }
    for (const k of ['b', 'c']) await relock(pages[k]);
    await settle(a, 3500);

    // Busy: a player typing in a field cannot be grabbed, and G sends a grab the server refuses.
    await b.evaluate(() => {
      const field = document.createElement('input');
      field.setAttribute('data-fixture', 'text-field');
      Object.assign(field.style, { position: 'fixed', top: '16px', left: '16px', zIndex: '10' });
      document.body.append(field);
    });
    await b.locator('[data-fixture="text-field"]').focus();
    await waitFor('B reporting busy', 45_000, () => frames.b.sent.findLast((f) => f.msg?.type === 'busy')?.msg.busy === true);
    const aimTyping = await aimAtPlayer(a, ids.b);
    const sentBefore = frames.a.sent.length;
    await a.keyboard.press('KeyG');
    const typingGrab = (await waitFor("A's grab of a typing B", 45_000, () => frames.a.sent.slice(sentBefore).find((f) => f.msg?.type === 'grabPlayer'))).value.msg;
    const typingReply = (await waitFor('the reply to it', 45_000, () => frames.a.received.find((f) => f.msg?.id === typingGrab.id && (f.msg.type === 'reject' || f.msg.type === 'ack')))).value.msg;
    if (typingReply.type !== 'reject' || typingReply.reason.code !== 'player-unavailable') fail(`grabbing a typing player gave ${JSON.stringify(typingReply)}`);
    if ((await carryNow(a)).riders.length) fail('a typing player was lifted');
    await b.locator('[data-fixture="text-field"]').evaluate((el) => el.remove());
    await b.keyboard.press('Escape');
    await waitFor('B reporting free', 45_000, () => frames.b.sent.findLast((f) => f.msg?.type === 'busy')?.msg.busy === false);
    checks.typing = { aim: aimTyping, reply: typingReply.reason };

    // Climb: C walks into B and jumps, landing on B's roof.
    const bFeet = await position(b);
    await stepOnto(c, { x: bFeet[0], z: bFeet[2] });
    await settle(c, 300);
    // Held until the controller leaves the ground: a software-GL frame can be longer than a tap.
    await c.keyboard.down('Space');
    await waitFor('C in the air', 60_000, async () => ((await modeNow(c)) !== 'grounded' ? true : null)).finally(() => c.keyboard.up('Space'));
    await ridersEverywhere('C on B after the climb', { c: 'b' });
    checks.climb = { cMode: (await waitFor("C's controller carried", 60_000, async () => ((await modeNow(c)) === 'carried' ? 'carried' : null))).value };

    // Grab a stack: A lifts B, and C comes along on B's head.
    await relock(b);
    const aimed = await aimAtPlayer(a, ids.b);
    await a.keyboard.press('KeyG');
    await ridersEverywhere('the tower A, B, C', { b: 'a', c: 'b' });
    await settle(a, 1500);
    const tower = {};
    for (const [k, p] of Object.entries(pages)) {
      tower[k] = await p.evaluate(([ia, ib, ic]) => {
        const me = window.__room.you();
        const c = window.__carry();
        const at = (id) => (id === me ? window.__player.position() : c.drawn[id]);
        return { a: at(ia), b: at(ib), c: at(ic), mode: window.__player.mode(), hint: [...document.querySelectorAll('[data-control]')].map((e) => e.getAttribute('data-control')) };
      }, [ids.a, ids.b, ids.c]);
      const t = tower[k];
      for (const [who, depth] of [['b', 1], ['c', 2]]) {
        const gap = Math.hypot(t[who][0] - t.a[0], t[who][1] - (t.a[1] + depth * RIDE_HEIGHT), t[who][2] - t.a[2]);
        if (gap > 0.05) fail(`${K(k)} draws ${K(who)} ${gap.toFixed(2)} m off its place in the tower: ${JSON.stringify(t)}`);
      }
    }
    if (tower.b.mode !== 'carried' || tower.c.mode !== 'carried') fail(`riders' controllers: B ${tower.b.mode}, C ${tower.c.mode}`);
    if (!tower.b.hint.includes('wriggle') || !tower.c.hint.includes('wriggle')) fail(`the riders' controls hint lacks the wriggle line: ${tower.b.hint}`);
    if (!tower.a.hint.includes('throw-player') || !tower.a.hint.includes('set-down')) fail(`the carrier's hint lacks throw and set down: ${tower.a.hint}`);
    checks.tower = { aim: aimed, tower };
    await b.screenshot({ path: join(dir, 'b-carried.png') });
    checks.towerShots = { a: await shootToward(a, { x: tower.a.a[0] + 8, z: tower.a.a[2] }, join(dir, 'a-tower-orbit.png')) };
    const cShot = pixelStats(await c.screenshot({ path: join(dir, 'c-top-of-tower.png') }));
    checks.towerShots.c = cShot;

    // The stack rides the carrier: A walks, and B and C follow on their own screens.
    await relock(a);
    const before = await position(a);
    await hold(a, 'KeyW', 700);
    await settle(a, 1200);
    const after = await position(a);
    const walked = planar(before, after);
    if (walked < 2) fail(`A walked only ${walked.toFixed(2)} m with the stack`);
    const follow = {};
    for (const [k, depth] of [['b', 1], ['c', 2]]) {
      follow[k] = (await waitFor(`${K(k)} following A's walk`, 60_000, async () => {
        const own = await position(pages[k]);
        const aSeen = (await carryNow(pages[k])).drawn[ids.a];
        const gap = Math.hypot(own[0] - after[0], own[2] - after[2]);
        const stack = Math.hypot(own[0] - aSeen[0], own[1] - (aSeen[1] + depth * RIDE_HEIGHT), own[2] - aSeen[2]);
        return gap < 0.3 && stack < 0.05 ? { own, aSeen, gap, stack } : null;
      })).value;
    }
    checks.follow = { walked, follow };

    // Throw: only the top (C) flies; B stays on A. C's own client flies it, and both screens agree where it lands.
    await a.evaluate(() => document.exitPointerLock());
    await relock(a);
    const dry = await a.evaluate(([H, S, L, G]) => {
      const [x, y, z] = window.__player.position();
      const out = [];
      for (let i = 0; i < 24; i++) {
        const yaw = (i * Math.PI) / 12, pitch = 0.1;
        const f = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch) + L, -Math.cos(yaw) * Math.cos(pitch)];
        const k = S / Math.hypot(...f);
        let p = [x, y + 2 * H, z], v = [f[0] * k, f[1] * k, f[2] * k];
        for (let t = 0; t < 4; t += 1 / 120) {
          v[1] -= G / 120;
          p = [p[0] + v[0] / 120, p[1] + v[1] / 120, p[2] + v[2] / 120];
          if (p[1] <= window.__ground.heightAt(p[0], p[2])) break;
        }
        const ok = !window.__ground.isWater(p[0], p[2]) && window.__ground.trail.some((q) => Math.hypot(q.x - p[0], q.z - p[2]) < 30);
        out.push({ yaw, pitch, at: p, ok, d: Math.hypot(p[0] - x, p[2] - z) });
      }
      return out.filter((o) => o.ok).sort((p, q) => q.d - p.d)[0] ?? null;
    }, [RIDE_HEIGHT, 17, 0.55, 30]);
    if (!dry) fail('no throw direction from here predicts a dry landing');
    await lookAt(a, dry.yaw, dry.pitch);
    await settle(a, 400);
    await a.mouse.down();
    await a.mouse.up();
    await ridersEverywhere('B still on A after the throw', { b: 'a' });
    const flew = await waitFor('C flying', 45_000, async () => ((await modeNow(c)) === 'flung' ? true : null)).catch(() => null);
    const landed = (await waitFor('C landing', 60_000, async () => {
      const m = await modeNow(c);
      return m === 'grounded' ? m : m === 'respawning' ? fail('the throw landed C in the sea') : null;
    })).value;
    await settle(c, 1500);
    const cLand = await position(c);
    const aSeesC = (await carryNow(a)).drawn[ids.c];
    const bSeesC = (await carryNow(b)).drawn[ids.c];
    const landingGap = Math.hypot(cLand[0] - aSeesC[0], cLand[1] - aSeesC[1], cLand[2] - aSeesC[2]);
    const landingGapB = Math.hypot(cLand[0] - bSeesC[0], cLand[1] - bSeesC[1], cLand[2] - bSeesC[2]);
    const aNow = await position(a);
    const distance = planar(aNow, cLand);
    if (landingGap > 0.5 || landingGapB > 0.5) fail(`C lands at ${cLand} on its screen, ${aSeesC} on A's and ${bSeesC} on B's`);
    if (distance < 3) fail(`C landed only ${distance.toFixed(2)} m from A`);
    const launches = frames.c.received.filter((f) => f.msg?.type === 'launch' && f.msg.player === ids.c);
    if (launches.length !== 1) fail(`C received ${launches.length} launches for itself`);
    checks.throw = { look: dry, flewSeen: Boolean(flew), landed, cLand, aSeesC, bSeesC, landingGap, landingGapB, distance, launch: launches[0].msg };
    await a.screenshot({ path: join(dir, 'a-after-throw.png') });

    // Wriggle: B taps Space five times and hops off A.
    await relock(b);
    await tapSpace(b, 5, 120);
    await ridersEverywhere('nobody riding after the wriggle', {});
    const wriggled = (await waitFor('B landing after the wriggle', 60_000, async () => ((await modeNow(b)) === 'grounded' ? await position(b) : null))).value;
    const struggle = frames.b.sent.filter((f) => f.msg?.type === 'struggle').length;
    if (struggle !== 1) fail(`B sent ${struggle} struggle frames for five taps`);
    const regrab = await rawReply(a, frames.a, raw('grabPlayer', { target: ids.b }));
    if (regrab.msg.type !== 'reject' || regrab.msg.reason.code !== 'player-unavailable') fail(`regrabbing a just-freed player gave ${JSON.stringify(regrab.msg)}`);
    checks.wriggle = { wriggled, regrab: regrab.msg.reason };

    // Gather while carried: the facilitator's teleport takes the stack apart first.
    await settle(a, 3500);
    await aimAtPlayer(a, ids.b);
    await a.keyboard.press('KeyG');
    await ridersEverywhere('B on A again', { b: 'a' });
    await b.evaluate(() => document.exitPointerLock());
    await settle(b, 300);
    await barClick(b, 'gather');
    await ridersEverywhere('nobody riding after the gather', {});
    await waitFor('B on its feet at the stop', 60_000, async () => ((await modeNow(b)) === 'grounded' ? true : null));
    checks.gather = { bMode: await modeNow(b), bAt: await position(b) };
    // The gather stands everyone together: C walks off, or it blocks A's aim at B.
    await relock(c);
    await hold(c, 'KeyW', 700);
    await c.evaluate(() => document.exitPointerLock());

    // Kill flag: switching grabbing off drops a carried player and refuses player grabs.
    await settle(a, 1000);
    await aimAtPlayer(a, ids.b);
    await a.keyboard.press('KeyG');
    await ridersEverywhere('B on A for the kill flag', { b: 'a' });
    await b.evaluate(() => document.exitPointerLock());
    await barGrabbing(b);
    await ridersEverywhere('nobody riding with grabbing off', {});
    const off = await rawReply(a, frames.a, raw('grabPlayer', { target: ids.b }));
    if (off.msg.type !== 'reject' || off.msg.reason.code !== 'toys-off') fail(`a player grab with grabbing off gave ${JSON.stringify(off.msg)}`);
    await barGrabbing(b);
    for (const [k, p] of Object.entries(pages)) await waitFor(`${K(k)} with grabbing back on`, 60_000, async () => (await toysNow(p)).on === true);
    await waitFor('B on its feet after the drop', 60_000, async () => ((await modeNow(b)) === 'grounded' ? true : null));
    checks.killFlag = { off: off.msg.reason };

    // Disconnect: A carries B, then A's browser closes; B comes down on its own.
    await relock(b);
    await settle(a, 1000);
    await aimAtPlayer(a, ids.b);
    await a.keyboard.press('KeyG');
    await ridersEverywhere('B on A before the disconnect', { b: 'a' });
    await waitFor('B carried', 45_000, async () => ((await modeNow(b)) === 'carried' ? true : null));
    await ctxs.a.close();
    delete pages.a;
    // C may stand right under the fall, and landing on another player's roof is a climb, not a fault.
    const ridersLeft = {};
    for (const k of ['b', 'c']) {
      ridersLeft[k] = (await waitFor(`nobody on A in ${K(k)} after A left`, 90_000, async () => {
        const { riders } = await carryNow(pages[k]);
        return riders.some((r) => r.includes(ids.a)) ? null : { riders };
      })).value.riders;
    }
    const down = (await waitFor('B down after A left', 60_000, async () => {
      const onC = (await carryNow(b)).riders.some(([r, m]) => r === ids.b && m === ids.c);
      return (await modeNow(b)) === (onC ? 'carried' : 'grounded') ? { at: await position(b), onC } : null;
    })).value;
    checks.disconnect = { down, riders: ridersLeft };

    const leaks = [];
    for (const k of Object.keys(frames)) {
      for (const f of ofType(frames[k].received, 'toys')) if (/"author"\s*:/.test(f.raw)) leaks.push(`${k}: toys frame with an author key`);
    }
    if (leaks.length) fail(leaks.join(', '));
    const result = {
      feature: 'throw-players',
      url: links.playerLink,
      ids,
      checks,
      errors,
      summary: { typing: checks.typing.reply.code, tower: Object.keys(checks.tower.tower).length, landingGap: checks.throw.landingGap, thrownDistance: checks.throw.distance, wriggleRegrab: checks.wriggle.regrab.code, killFlag: checks.killFlag.off.code },
    };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (Object.values(errors).some((e) => e.length)) fail(`page errors:\n${Object.values(errors).flat().join('\n')}`);
    return result;
  } finally {
    for (const k of Object.keys(frames)) {
      writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, errors: errors[k], sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    }
    for (const browser of browsers) await browser.close();
  }
}

// Mirrors art/island/look.json outline.colour. SCENE is the frame below the HUD and above the station prompt,
// the command bar and the controls hint, which sits on top of the bar from about y 520 and is ink-dark.
const INK = [0x1e, 0x24, 0x30];
const SCENE = { x: 0, y: 110, w: 950, h: 400 };

// The width of the ink line at each ink-coloured pixel: the shorter of its horizontal and
// vertical runs, so a line at any angle reads as its thickness rather than its length.
// A crisp outline is 1 to 3 px at 1x DPR; a halo or a smear shows up as wide pixels.
// The region keeps the HUD and the command bar (dark borders and text) out of the count.
function inkWidths(buffer, region, wideAt = 4) {
  const { width, height, data } = PNG.sync.read(buffer);
  const r = region ?? { x: 0, y: 0, w: width, h: height };
  const ink = new Uint8Array(r.w * r.h);
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const i = ((y + r.y) * width + x + r.x) * 4;
      ink[y * r.w + x] = near([data[i], data[i + 1], data[i + 2]], INK, 28) ? 1 : 0;
    }
  }
  const hrun = new Uint16Array(r.w * r.h);
  const vrun = new Uint16Array(r.w * r.h);
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; ) {
      let e = x;
      while (e < r.w && ink[y * r.w + e]) e++;
      for (let k = x; k < e; k++) hrun[y * r.w + k] = e - x;
      x = e === x ? x + 1 : e;
    }
  }
  for (let x = 0; x < r.w; x++) {
    for (let y = 0; y < r.h; ) {
      let e = y;
      while (e < r.h && ink[e * r.w + x]) e++;
      for (let k = y; k < e; k++) vrun[k * r.w + x] = e - y;
      y = e === y ? y + 1 : e;
    }
  }
  const widths = [];
  for (let i = 0; i < ink.length; i++) if (ink[i]) widths.push(Math.min(hrun[i], vrun[i]));
  widths.sort((a, b) => a - b);
  const q = (p) => (widths.length ? widths[Math.min(widths.length - 1, Math.floor(p * widths.length))] : 0);
  return { inkPixels: widths.length, median: q(0.5), p90: q(0.9), p99: q(0.99), wide: widths.filter((w) => w > wideAt).length };
}

// Crops a region out of a screenshot and scales it up by nearest neighbour, for the eye.
function cropZoom(buffer, { x, y, w, h }, scale, path) {
  const src = PNG.sync.read(buffer);
  const out = new PNG({ width: w * scale, height: h * scale });
  for (let j = 0; j < h * scale; j++) {
    for (let i = 0; i < w * scale; i++) {
      const s = ((y + Math.floor(j / scale)) * src.width + x + Math.floor(i / scale)) * 4;
      const d = (j * w * scale + i) * 4;
      for (let k = 0; k < 4; k++) out.data[d + k] = src.data[s + k];
    }
  }
  writeFileSync(path, PNG.sync.write(out));
}

async function orbitShot(page, dir, name, scale = 1) {
  const buffer = await page.screenshot({ path: join(dir, `${name}.png`) });
  const state = await page.evaluate(() => {
    const cam = window.__camera.position();
    const target = window.__camera.target();
    return {
      mode: window.__camera.mode(),
      fov: window.__camera.fov(),
      orbit: window.__camera.orbit(),
      reach: Math.hypot(cam[0] - target[0], cam[1] - target[1], cam[2] - target[2]),
      dpr: window.devicePixelRatio,
    };
  });
  const scaled = (r) => ({ x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale });
  const ink = inkWidths(buffer, scaled(SCENE), 4 * scale);
  const crops = { centre: { x: 560, y: 300, w: 160, h: 120 }, far: { x: 120, y: 120, w: 240, h: 120 } };
  for (const [k, c] of Object.entries(crops)) cropZoom(buffer, scaled(c), 4 / scale, join(dir, `${name}-${k}-x4.png`));
  return { ...state, ink };
}

// Spawn, a few metres up the trail and the signs station, in the orbit view at 1x DPR, and
// spawn again at 2x. The spawn run starts from settings stored before the orbit had its own
// field of view, with a wide first-person 100 degrees.
async function cameraInk(url, dir) {
  const shots = {};
  const views = [
    { name: 'spawn', at: url, stored: { fov: 100, sensitivity: 1 } },
    { name: 'trail', at: url, walkMs: 900 },
    { name: 'station', at: `${url}?at=signs` },
    { name: 'spawn-dpr2', at: url, scale: 2 },
  ];
  for (const v of views) {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: v.scale ?? 1 });
      const errors = [];
      watchErrors(page, errors);
      if (v.stored) await page.addInitScript((s) => localStorage.setItem('retro-island.settings', JSON.stringify(s)), v.stored);
      await page.goto(v.at);
      await joinIsland(page, 'Walker', 'coral', { timeout: 120_000 });
      await doctor(page);
      await focus(page);
      const firstFov = await page.evaluate(() => window.__camera.fov());
      await page.keyboard.press('KeyV');
      await settle(page, 1500);
      const from = await position(page);
      if (v.walkMs) await hold(page, 'KeyW', v.walkMs);
      await settle(page, 1200);
      const walked = planar(from, await position(page));
      shots[v.name] = { ...(await orbitShot(page, dir, v.name, v.scale ?? 1)), firstFov, walked, errors };
      console.log(`${v.name} ${JSON.stringify(shots[v.name])}`);
    } finally {
      await browser.close();
    }
  }
  const result = finish(dir, { feature: 'camera-ink', url, orbitRange: ORBIT, scene: SCENE, shots, errors: Object.values(shots).flatMap((s) => s.errors) });
  const { spawn, trail } = shots;
  if (spawn.firstFov !== 100) fail(`the stored first-person 100 degrees read back as ${spawn.firstFov}`);
  for (const [name, s] of Object.entries(shots)) {
    if (s.mode !== 'orbit') fail(`${name}: V did not reach the orbit view (${s.mode})`);
    if (s.fov !== 55) fail(`${name}: the orbit field of view is ${s.fov}, expected the 55 degree default`);
    if (Math.abs(s.orbit.distance - ORBIT.start) > 1e-9) fail(`${name}: orbit distance ${s.orbit.distance}, expected ${ORBIT.start}`);
    if (!(s.reach > ORBIT.min - 0.5 && s.reach <= ORBIT.start + 1e-6)) fail(`${name}: camera sits ${s.reach.toFixed(2)} from the target, outside ${ORBIT.min} to ${ORBIT.start}`);
    const px = s.dpr;
    if (s.ink.inkPixels < 1000 * px * px) fail(`${name}: only ${s.ink.inkPixels} ink pixels, the outline is not drawing`);
    if (s.ink.median > 2 * px) fail(`${name}: median ink width ${s.ink.median} px at DPR ${px}, expected at most ${2 * px}`);
    if (s.ink.p90 > 3 * px) fail(`${name}: 90th percentile ink width ${s.ink.p90} px at DPR ${px}, expected at most ${3 * px}`);
    if (s.ink.wide > 0.02 * s.ink.inkPixels) fail(`${name}: ${s.ink.wide} of ${s.ink.inkPixels} ink pixels sit in runs over ${4 * px} px both ways (halos)`);
  }
  if (shots['spawn-dpr2'].ink.median < 2) fail(`at DPR 2 the median ink width is ${shots['spawn-dpr2'].ink.median} px, it does not scale with the pixel ratio`);
  if (trail.walked < 3) fail(`W moved the player only ${trail.walked.toFixed(2)} up the trail`);
  return result;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary' };

/** Serves each folder under its URL prefix, longest prefix first, and 404s everything else, so a wrong path shows. */
async function serveStatic(mounts) {
  const server = createHttpServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://static');
    const [prefix, folder] = mounts.find(([p]) => pathname.startsWith(p)) ?? [];
    const root = folder && join(ROOT, folder);
    const file = root && join(root, pathname.slice(prefix.length) || 'index.html');
    if (!file?.startsWith(root + sep) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

async function embed(_url, dir, ctl) {
  if (!ctl) fail('embed builds and serves its own host page, so it has no --url mode');
  const build = (...args) => execFileSync('npx', ['vite', 'build', ...args], { cwd: ROOT, stdio: 'pipe' });
  build('--mode', 'embed');
  build();
  const site = await serveStatic([['/retro/', 'dist-embed'], ['/site/', 'dist'], ['/', 'examples/embed']]);
  const browser = await launchBrowser();
  const errors = [];
  const requests = [];
  const result = { feature: 'embed' };
  try {
    const page = await (await newContext(browser, site.url)).newPage();
    watchErrors(page, errors);
    const frames = recordRaw(page);
    page.on('request', (q) => requests.push(q.url()));
    const sockets = [];
    page.on('websocket', (ws) => sockets.push(ws));
    await page.goto(`${site.url}/?room=127.0.0.1:${ctl.stack.roomPort}`);
    const globals = () => page.evaluate(() => Object.keys(window).filter((k) => k.startsWith('__')).sort());
    const globalsBefore = await globals();
    const toggle = page.locator('#toggle');

    const visit = async (name, colour, shot) => {
      const from = { sent: frames.sent.length, received: frames.received.length };
      await toggle.click();
      await joinIsland(page, name, colour, { timeout: 60_000 });
      const { value: welcome } = await waitFor(`welcome for ${name}`, 15_000, () => ofType(frames.received.slice(from.received), 'welcome')[0]?.msg);
      const pos = () => ofType(frames.sent.slice(from.sent), 'pos').map((f) => f.msg);
      const start = (await waitFor('a first position', 30_000, () => pos()[0])).value;
      await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 2);
      await waitFor('pointer lock', 10_000, () => page.evaluate(() => document.pointerLockElement !== null));
      // A key pressed before the page has handled pointerlockchange is ignored.
      await settle(page, 1000);
      await page.keyboard.down('KeyW');
      const walked = (await waitFor('the player to walk', 20_000, () => pos().map((p) => Math.hypot(p.x - start.x, p.z - start.z)).find((d) => d > 1))).value;
      await page.keyboard.up('KeyW');
      await page.screenshot({ path: join(dir, shot) });
      return { room: /#\/r\/([^/]+)/.exec(page.url())?.[1], you: welcome.you, players: welcome.players.length, walked };
    };

    result.first = await visit('Ana', 'coral', 'first-mount.png');
    if (await page.evaluate(() => document.getElementById('retro').childElementCount) === 0) fail('the app did not render inside the host element');
    // Left by the host page's own code, with the pointer still locked in the game.
    await page.evaluate(() => document.getElementById('toggle').click());
    await waitFor('the pointer to be free after unmount', 5_000, () => page.evaluate(() => document.pointerLockElement === null));
    await waitFor('the socket to close after unmount', 10_000, () => sockets.every((ws) => ws.isClosed()));
    result.afterUnmount = {
      children: await page.evaluate(() => document.getElementById('retro').childNodes.length),
      canvases: await page.locator('canvas').count(),
      globals: (await globals()).filter((k) => !globalsBefore.includes(k)),
      sentLater: 0,
    };
    const sentAtUnmount = frames.sent.length;
    await page.waitForTimeout(1500);
    result.afterUnmount.sentLater = frames.sent.length - sentAtUnmount;
    await page.screenshot({ path: join(dir, 'unmounted.png') });
    const left = result.afterUnmount;
    if (left.children || left.canvases || left.globals.length || left.sentLater) fail(`unmount left ${JSON.stringify(left)}`);

    // Mounted and unmounted before the room server has answered, with the models left to their default address.
    let letThrough = () => {};
    const held = new Promise((done) => (letThrough = done));
    await page.route(/\/parties\/retro-room\//, async (route) => {
      await held;
      await route.continue();
    });
    const asked = page.waitForRequest((q) => q.method() === 'POST' && q.url().includes('/parties/retro-room/'), { timeout: 15_000 });
    await page.evaluate(async (roomHost) => {
      const { mountRetroIsland } = await import('/retro/retro-island.js');
      window.staleHandle = mountRetroIsland(document.getElementById('retro'), { roomHost });
    }, `127.0.0.1:${ctl.stack.roomPort}`);
    const creation = await asked;
    await page.evaluate(() => window.staleHandle.unmount());
    letThrough();
    const created = (await creation.response())?.status();
    if (created !== 201) fail(`the early mount's room was answered with ${created}`);
    await page.unroute(/\/parties\/retro-room\//);
    await page.waitForTimeout(1000);
    const hash = await page.evaluate(() => location.hash);
    if (hash) fail(`a room created after its unmount wrote ${hash} to the address bar`);

    result.second = await visit('Ben', 'sky', 'second-mount.png');
    const guarded = await page.evaluate(async () => {
      const { mountRetroIsland } = await import('/retro/retro-island.js');
      window.staleHandle.unmount();
      try {
        mountRetroIsland(document.createElement('div'));
        return false;
      } catch {
        return document.querySelectorAll('canvas').length === 1;
      }
    });
    if (!guarded) fail('an old handle disturbed the mount after it');
    if (!result.second.room || result.second.room === result.first.room) fail(`the second mount opened room ${result.second.room}`);
    if (result.second.players !== 1) fail(`the second room holds ${result.second.players} players`);
    await page.close();

    // The ordinary page build, under a sub-path it was not told about.
    const sub = await (await newContext(browser, site.url)).newPage();
    const subRequests = [];
    sub.on('request', (q) => subRequests.push(new URL(q.url()).pathname));
    await sub.goto(`${site.url}/site/`);
    await waitFor('the page build to ask for its models', 20_000, () => subRequests.some((p) => p.endsWith('.glb')));
    await settle(sub, 500);

    const paths = [...requests.filter((u) => u.startsWith(site.url)).map((u) => new URL(u).pathname), ...subRequests];
    result.models = [...new Set(paths.filter((p) => p.endsWith('.glb')))].sort();
    result.offSite = [...new Set(requests.filter((u) => /^https?:/.test(u) && !u.startsWith(site.url) && !u.includes(`:${ctl.stack.roomPort}/`)).map((u) => new URL(u).origin))];
    const astray = result.models.filter((p) => !p.startsWith('/retro/models/') && !p.startsWith('/site/models/'));
    if (astray.length) fail(`models were asked for at ${astray.join(', ')}`);
    if (!result.models.some((p) => p.startsWith('/retro/')) || !result.models.some((p) => p.startsWith('/site/'))) fail(`models came from ${result.models.join(', ')}`);
    if (result.offSite.length) fail(`the embed reached ${result.offSite.join(', ')}`);
    if (errors.length) fail(`page errors:\n${errors.join('\n')}`);
    result.summary = { first: result.first, afterUnmount: left, second: result.second, models: result.models.length, offSite: result.offSite };
    return result;
  } finally {
    writeFileSync(join(dir, 'result.json'), JSON.stringify({ ...result, errors }, null, 2) + '\n');
    await browser.close();
    site.close();
  }
}

/**
 * T63: the facilitator's setup. The creating load opens it, each step can be skipped,
 * the 45 minute preset changes the context timer, a pasted wrap-up export becomes
 * signposts, and Edit setup reopens it on the current values.
 */
async function setupFeature(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'], d: ['Dee', 'lime'] };
  const errors = { a: [], b: [], c: [], d: [] };
  const frames = {};
  const pages = {};
  const ids = {};
  const K = (k) => k.toUpperCase();
  const purpose = 'Look back on the last two weeks and pick one thing to change. Be candid and kind.';
  // The tool's own wrap-up export, as formatExport writes it: a header, three rows, the next facilitator.
  const exported = [
    'Paste this into the team page',
    'Write the deploy runbook | Sam | next sprint | - | draft',
    'Halve the deploy time | Ben | 2026-12-20 | https://example.com/deploys | in progress',
    'Book a demo slot | - | - | - | draft',
    'Next facilitator: Ana',
  ].join('\n');
  const want = [
    { text: 'Write the deploy runbook', ownerHint: 'Sam', due: 'next sprint' },
    { text: 'Halve the deploy time', ownerHint: 'Ben', due: '2026-12-20' },
    { text: 'Book a demo slot', ownerHint: '', due: '' },
  ];
  const open = async (k, target, opts) => {
    const ctx = await newContext(browser, url);
    pages[k] = await ctx.newPage();
    watchErrors(pages[k], errors[k]);
    frames[k] = recordRaw(pages[k]);
    await pages[k].goto(target);
    const link = opts?.keepSetup ? (await (await pages[k].waitForSelector('[data-facilitator-link]')).textContent()).trim() : null;
    const playerLink = pages[k].url();
    await joinIsland(pages[k], ...names[k], opts);
    ids[k] = (await viewWhere(pages[k], `first view in ${K(k)}`, () => true)).you.id;
    return { facLink: link, playerLink };
  };
  const shot = (p, name) => p.screenshot({ path: join(dir, name) });
  const field = (p, name) => p.locator(`[data-setup] [data-setup-field="${name}"]`);
  const act = (p, name) => p.locator(`[data-setup] [data-setup-action="${name}"]`);
  const stepOf = (p) => p.locator('[data-setup]').getAttribute('data-setup');
  const inputMode = (p) => p.evaluate(() => window.__input().mode);
  const boardHidden = (p) => p.evaluate(() => document.querySelector('[data-board]').hidden);
  const focusInSetup = (p) => p.evaluate(() => !!document.activeElement?.closest('[data-setup]'));
  const confirmShown = (p) => p.locator('[data-setup] [data-setup-confirm]').count();
  /** Back then Next over an unchanged paste: no replace confirm, and the agenda step. */
  const backAndNext = async (p, who) => {
    await act(p, 'back').click();
    await waitFor(`${who} back on the actions step`, 5_000, async () => (await stepOf(p)) === '1');
    const box = await field(p, 'previous').inputValue();
    await act(p, 'next').click();
    await settle(p, 400);
    if (await confirmShown(p)) fail(`${who}: Back then Next over an unchanged paste raised the replace confirm`);
    if ((await stepOf(p)) !== '2') fail(`${who}: Back then Next left setup on step ${await stepOf(p)}`);
    return box;
  };
  /** Setup owns the keyboard: Tab stays inside it, from the body too, and the board never opens under it. */
  const keyboardHeld = async (p, who) => {
    const mode = await inputMode(p);
    if (mode !== 'setup') fail(`${who}: input mode is ${mode} with setup open`);
    await p.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 12; i++) {
      await p.keyboard.press(i % 4 === 3 ? 'Shift+Tab' : 'Tab');
      if (!(await focusInSetup(p))) fail(`${who}: Tab ${i + 1} left setup for ${await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))}`);
    }
    await p.keyboard.press('Escape');
    if (!(await boardHidden(p))) fail(`${who}: the board opened under setup`);
    if (!(await p.locator('[data-setup]').count())) fail(`${who}: Escape closed setup`);
    return { mode, tabs: 12 };
  };
  const result = { feature: 'setup' };
  try {
    // The creating load: setup opens over the island once the facilitator has joined.
    const links = await open('a', url.replace(/#.*$/, ''), { keepSetup: true });
    const { a } = pages;
    await a.locator('[data-setup]').waitFor({ timeout: 15_000 });
    await open('b', links.playerLink);
    const { b } = pages;
    if (await b.locator('[data-setup]').count()) fail('setup opened for a player');
    await waitFor('the waiting line counting two', 5_000, async () => (await a.locator('[data-setup-waiting]').getAttribute('data-setup-waiting')) === '2');
    result.opened = {
      step: await stepOf(a),
      purpose: await field(a, 'purpose').inputValue(),
      icebreaker: await field(a, 'icebreaker').inputValue(),
      waiting: (await a.locator('[data-setup-waiting]').textContent()).trim(),
      steps: await a.$$eval('[data-setup] [data-setup-nav]', (els) => els.map((e) => e.textContent.trim())),
    };
    if (result.opened.step !== '0' || result.opened.purpose !== '' || result.opened.icebreaker !== '') fail(`setup opened as ${JSON.stringify(result.opened)}`);
    if (result.opened.waiting !== 'Waiting for the team · 2 here') fail(`the waiting line reads "${result.opened.waiting}"`);
    result.keyboard = { opened: await keyboardHeld(a, 'A on the creating load') };

    // Step 1: purpose typed, icebreaker from the bank.
    await field(a, 'purpose').fill(purpose);
    await act(a, 'shuffle').click();
    const icebreaker = await field(a, 'icebreaker').inputValue();
    if (!icebreaker.endsWith('?')) fail(`Shuffle put "${icebreaker}" in the icebreaker`);
    await act(a, 'shuffle').click();
    const second = await field(a, 'icebreaker').inputValue();
    if (second === icebreaker) fail('a second Shuffle offered the same question');
    await shot(a, 'setup-1-purpose.png');
    await act(a, 'next').click();
    await viewWhere(b, 'the purpose and icebreaker in B', (v) => v.purpose === purpose && v.icebreaker === second);
    result.texts = { purpose, icebreaker: second };

    // Step 2: the wrap-up export pasted as it is.
    if ((await stepOf(a)) !== '1') fail('Next did not move to last retro’s actions');
    await field(a, 'previous').fill(exported);
    await waitFor('three signposts counted', 5_000, async () => (await a.locator('[data-setup] [data-setup-count]').getAttribute('data-setup-count')) === '3');
    await shot(a, 'setup-2-actions.png');
    await act(a, 'next').click();
    const set = await viewWhere(b, 'three signposts in B', (v) => v.previous.length === 3);
    result.previous = set.previous.map(({ text, ownerHint, due }) => ({ text, ownerHint, due }));
    if (JSON.stringify(result.previous) !== JSON.stringify(want)) fail(`the room holds ${JSON.stringify(result.previous)}`);
    // The list this setup just put up is not a change: Back then Next asks nothing and keeps the paste.
    const kept = await backAndNext(a, 'A');
    if (kept !== exported) fail(`after Back the paste box shows "${kept}"`);
    if ((await retroView(b)).previous.length !== 3) fail('Back then Next changed the signposts');

    // Step 3: the 45 minute preset and four pebbles each.
    const before = await retroView(b);
    if (before.timer.durationMs !== 5 * 60_000) fail(`the context timer starts at ${before.timer.durationMs} ms`);
    await a.locator('[data-setup] [data-setup-preset="45"]').click();
    const planned = await viewWhere(b, 'the 45 minute plan in B', (v) => v.plan.minutes.context === 4);
    if (planned.timer.kind !== 'idle' || planned.timer.durationMs !== 4 * 60_000) fail(`after the preset the context timer is ${JSON.stringify(planned.timer)}`);
    await waitFor('the 45 preset pressed', 5_000, async () => (await a.locator('[data-setup] [data-setup-preset="45"]').getAttribute('aria-pressed')) === 'true');
    const timeline = await a.locator('[data-setup] [data-setup-timeline]').getAttribute('data-setup-timeline');
    if (timeline !== '4,4,8,7,14,8') fail(`the timeline reads ${timeline}`);
    const clockB = (await b.locator('[data-hud] [data-timer]').textContent()).trim();
    if (clockB !== '4:00') fail(`B's HUD clock reads ${clockB} after the preset`);
    await field(a, 'pebbles').fill('4');
    await field(a, 'pebbles').blur();
    const ruled = await viewWhere(b, 'four pebbles each in B', (v) => v.rules.pebbles === 4);
    if (ruled.you.pebblesLeft !== 4) fail(`B has ${ruled.you.pebblesLeft} pebbles left`);
    // Most on one theme equal to pebbles means no cap, so raising pebbles keeps the room uncapped.
    if (ruled.rules.maxOnOneTheme !== 4) fail(`raising pebbles left most on one theme at ${ruled.rules.maxOnOneTheme}`);
    result.plan = { before: before.timer, after: planned.timer, minutes: planned.plan.minutes, clockB, rules: ruled.rules };
    await shot(a, 'setup-3-agenda.png');
    // An invalid rule draft holds the step with its reason, and never reaches the room.
    await field(a, 'maxOnOneTheme').fill('9');
    await field(a, 'maxOnOneTheme').blur();
    const note = a.locator('[data-setup] [data-setup-rules-note]');
    const held = {
      note: await note.getAttribute('data-setup-rules-note'),
      text: (await note.textContent()).trim(),
      next: await act(a, 'next').isDisabled(),
      back: await act(a, 'back').isDisabled(),
      nav: await a.locator('[data-setup] [data-setup-nav="0"]').isDisabled(),
    };
    if (held.note !== 'invalid' || held.text !== 'Whole numbers only. Most on one theme cannot be more than pebbles each.') fail(`an invalid draft shows ${JSON.stringify(held)}`);
    if (!held.next || !held.back || !held.nav) fail(`an invalid draft leaves a way off the step: ${JSON.stringify(held)}`);
    await shot(a, 'setup-3-invalid.png');
    await settle(a, 300);
    if ((await retroView(b)).rules.maxOnOneTheme !== 4) fail('an invalid draft reached the room');
    await field(a, 'maxOnOneTheme').fill('3');
    if (await act(a, 'next').isDisabled()) fail('Next stays disabled once the draft is valid again');
    result.invalidRules = held;
    await act(a, 'next').click();

    // Step 4: the invite holds both links; Open the island closes setup.
    const player = (await a.locator('[data-setup] [data-setup-player-link]').textContent()).trim();
    const facilitator = (await a.locator('[data-setup] [data-setup-facilitator-link]').textContent()).trim();
    if (player !== links.playerLink || facilitator !== links.facLink) fail(`the invite shows ${player} and ${facilitator}`);
    await shot(a, 'setup-4-invite.png');
    await act(a, 'open').click();
    await a.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
    await shot(a, 'a-island-after-setup.png');

    // Open the island gives the keyboard back: Tab opens the board.
    if ((await inputMode(a)) !== 'explore') fail(`input mode is ${await inputMode(a)} after Open the island`);
    await openBoard(a, 'A');
    // Reachable again from the bar's Edit setup, on the room's current values; from the open board, setup replaces it.
    await barClick(a, 'editSetup');
    await a.locator('[data-setup]').waitFor({ timeout: 5_000 });
    if (!(await boardHidden(a))) fail('the board stayed open under setup');
    result.keyboard.fromBoard = await keyboardHeld(a, 'A from the open board');
    result.reopened = { step: await stepOf(a), purpose: await field(a, 'purpose').inputValue(), icebreaker: await field(a, 'icebreaker').inputValue() };
    if (result.reopened.step !== '0' || result.reopened.purpose !== purpose || result.reopened.icebreaker !== second) fail(`Edit setup reopened as ${JSON.stringify(result.reopened)}`);
    await shot(a, 'setup-reopened.png');
    await act(a, 'next').click();
    const shown = await field(a, 'previous').inputValue();
    if (!shown.startsWith('Write the deploy runbook | Sam | next sprint')) fail(`the reopened paste box shows "${shown}"`);
    // Replacing signposts that are up asks first; Keep them leaves the trail as it is.
    await field(a, 'previous').fill('Only one now');
    await act(a, 'next').click();
    await a.locator('[data-setup] [data-setup-confirm="replaceSignposts"]').waitFor({ timeout: 5_000 });
    const confirm = (await a.locator('[data-setup] [data-setup-confirm] p').textContent()).trim();
    if (confirm !== 'Replace the 3 signposts on the trail? Their done, carry forward and re-scope marks are lost.') fail(`the confirm reads "${confirm}"`);
    if ((await act(a, 'next').getAttribute('class')).includes('primary')) fail('Next keeps the sun while the confirm is open');
    await shot(a, 'setup-replace-confirm.png');
    await act(a, 'keep').click();
    await waitFor('the agenda step after Keep them', 5_000, async () => (await stepOf(a)) === '2');
    await settle(a, 500);
    if ((await retroView(b)).previous.length !== 3) fail('Keep them changed the signposts');
    const afterKeep = await backAndNext(a, 'A after Keep them');
    if (afterKeep.split('\n').length !== 3 || !afterKeep.startsWith('Write the deploy runbook | Sam | next sprint')) fail(`after Keep them the paste box shows "${afterKeep}"`);
    result.keep = { box: afterKeep };
    await a.locator('[data-setup] [data-setup-nav]').last().click();
    await act(a, 'open').click();
    await a.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });

    // The pasted export is on the trail: B reads three signposts on the review board.
    await accepted(a, { type: 'phase/advance' }, 'A');
    await viewWhere(b, 'the review phase in B', (v) => v.phase === 'review');
    await openBoard(b, 'B');
    await waitFor('three signposts on B’s board', 5_000, async () => (await signpostDom(b)).length === 3);
    result.signposts = await signpostDom(b);
    const reviewTimer = (await retroView(b)).timer.durationMs;
    if (reviewTimer !== 4 * 60_000) fail(`the review timer starts at ${reviewTimer} ms, not the plan's 4 minutes`);
    await shot(b, 'b-signposts.png');

    // A second room whose facilitator skips every step: nothing changes and the review stop has nothing to review.
    const cLinks = await open('c', url.replace(/#.*$/, ''), { keepSetup: true });
    const { c } = pages;
    await c.locator('[data-setup]').waitFor({ timeout: 15_000 });
    await shot(c, 'c-setup-open.png');
    const skipped = [];
    for (let i = 0; i < 3; i++) {
      skipped.push(await stepOf(c));
      await act(c, 'next').click();
    }
    await shot(c, 'c-skipped-invite.png');
    await act(c, 'open').click();
    await c.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
    const untouched = await retroView(c);
    const defaults = { purpose: '', icebreaker: '', previous: [], minutes: { context: 5, review: 5, gather: 10, cluster: 10, vote: 20, actions: 10 }, rules: { pebbles: 3, maxOnOneTheme: 3, topics: 3, topicMinutes: 6 } };
    const got = { purpose: untouched.purpose, icebreaker: untouched.icebreaker, previous: untouched.previous, minutes: untouched.plan.minutes, rules: untouched.rules };
    if (JSON.stringify(got) !== JSON.stringify(defaults)) fail(`skipping every step left ${JSON.stringify(got)}`);
    await accepted(c, { type: 'phase/advance' }, 'C');
    await viewWhere(c, 'the review phase in C', (v) => v.phase === 'review');
    await openBoard(c, 'C');
    const empty = (await c.locator('[data-board] [data-signposts-empty]').textContent()).trim();
    if (empty !== 'Nothing to review: no actions were pasted at setup.') fail(`the empty review reads "${empty}"`);
    await shot(c, 'c-review-empty.png');
    result.skipped = { steps: skipped, view: got, empty };
    await closeBoard(c);

    // C reopens setup in review: two signposts, then Replace with one; neither list asks again on Back then Next.
    await barClick(c, 'editSetup');
    await c.locator('[data-setup]').waitFor({ timeout: 5_000 });
    await act(c, 'next').click();
    await field(c, 'previous').fill('Tidy the backlog | Cyd\nPair on deploys');
    await act(c, 'next').click();
    await viewWhere(c, 'two signposts in C', (v) => v.previous.length === 2);
    await backAndNext(c, 'C');
    await act(c, 'back').click();
    await field(c, 'previous').fill('Only the backlog | Cyd');
    await act(c, 'next').click();
    await c.locator('[data-setup] [data-setup-confirm="replaceSignposts"]').waitFor({ timeout: 5_000 });
    await act(c, 'replace').click();
    await viewWhere(c, 'one signpost in C', (v) => v.previous.length === 1);
    const replaced = await backAndNext(c, 'C after Replace');
    if (replaced !== 'Only the backlog | Cyd') fail(`after Replace the paste box shows "${replaced}"`);
    await c.locator('[data-setup] [data-setup-nav]').last().click();
    await act(c, 'open').click();
    await c.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });

    // A pebble down, then a step back from the vote: setup shows the rules locked from the view, and a preset leaves them locked.
    await accepted(c, { type: 'phase/advance' }, 'C');
    await accepted(c, { type: 'card/add', column: 'well', text: 'Pairing helped' }, 'C');
    await accepted(c, { type: 'cards/reveal', force: true }, 'C');
    await accepted(c, { type: 'phase/advance' }, 'C');
    const revealed = await viewWhere(c, 'a revealed card in C', (v) => v.phase === 'cluster' && v.cards.length === 1);
    await accepted(c, { type: 'theme/create', name: 'Flow', cards: [revealed.cards[0].id] }, 'C');
    await accepted(c, { type: 'phase/advance' }, 'C');
    const voting = await viewWhere(c, 'the vote in C', (v) => v.phase === 'vote' && v.themes.length === 1);
    await accepted(c, { type: 'vote/cast', theme: voting.themes[0].id }, 'C');
    await accepted(c, { type: 'phase/back' }, 'C');
    const back = await viewWhere(c, 'cluster again in C', (v) => v.phase === 'cluster');
    if (back.rulesOpen !== false) fail(`after a pebble and a step back C's view says rulesOpen ${back.rulesOpen}`);
    await barClick(c, 'editSetup');
    await c.locator('[data-setup]').waitFor({ timeout: 5_000 });
    await c.locator('[data-setup] [data-setup-nav="2"]').click();
    const lockedState = async () => ({
      note: await c.locator('[data-setup] [data-setup-rules-note]').getAttribute('data-setup-rules-note'),
      disabled: await c.$$eval('[data-setup] .setup-rules input', (els) => els.map((e) => e.disabled)),
      values: await c.$$eval('[data-setup] .setup-rules input', (els) => els.map((e) => e.value)),
    });
    const locked = await lockedState();
    await c.locator('[data-setup] [data-setup-preset="90"]').click();
    await viewWhere(c, 'the 90 minute plan in C', (v) => v.plan.minutes.context === 7);
    await settle(c, 300);
    const afterPreset = await lockedState();
    await shot(c, 'c-rules-locked.png');
    for (const [when, st] of Object.entries({ locked, afterPreset })) {
      if (st.note !== 'locked' || !st.disabled.every(Boolean) || st.values.join() !== '3,3,3,6') fail(`rules ${when}: ${JSON.stringify(st)}`);
    }
    result.rulesLocked = { locked, afterPreset };
    await c.locator('[data-setup] [data-setup-nav]').last().click();
    await act(c, 'open').click();
    await c.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });

    // The gather line reads its minutes from the plan, 15 under the 90 minute preset.
    await accepted(c, { type: 'phase/back' }, 'C');
    await viewWhere(c, 'gather in C', (v) => v.phase === 'gather');
    await barDrawer(c);
    result.gatherSay = (await waitFor('the gather line in C', 5_000, async () => {
      const t = (await barOf(c, '[data-run-say]').textContent()).trim();
      return t.includes('quiet writing') ? t : null;
    })).value;
    if (!result.gatherSay.startsWith('15 minutes of quiet writing.')) fail(`the gather line reads "${result.gatherSay}"`);

    // The role moves to another browser while setup is open: the old one gets its HUD back.
    await barClick(c, 'editSetup');
    await c.locator('[data-setup]').waitFor({ timeout: 5_000 });
    await open('d', cLinks.facLink);
    await waitFor('C losing the role', 15_000, async () => !(await retroView(c)).you.isFacilitator);
    await c.locator('[data-setup]').waitFor({ state: 'detached', timeout: 5_000 });
    await c.locator('[data-hud]').waitFor({ timeout: 5_000 });
    if ((await c.evaluate(() => window.__input().mode)) !== 'explore') fail('C: input mode stuck after losing the role in setup');
    result.handover = { hud: true };
    await shot(c, 'c-after-handover.png');

    // Frames: plan and rules are plain numbers for everyone, and no D5 leak rides along.
    const leaks = [];
    const token = links.facLink.split('/f/')[1];
    for (const k of ['a', 'b', 'c']) {
      const views = viewsIn(frames[k].received);
      if (views.length === 0) leaks.push(`${K(k)}: no view frames`);
      for (const v of views) {
        if (Object.keys(v.plan).join() !== 'minutes' || Object.keys(v.plan.minutes).sort().join() !== 'actions,cluster,context,gather,review,vote') leaks.push(`${K(k)}: plan ${JSON.stringify(v.plan)}`);
        if (!Object.values(v.plan.minutes).every(Number.isInteger)) leaks.push(`${K(k)}: plan minutes not whole`);
        if (Object.keys(v.rules).sort().join() !== 'maxOnOneTheme,pebbles,topicMinutes,topics' || !Object.values(v.rules).every(Number.isInteger)) leaks.push(`${K(k)}: rules ${JSON.stringify(v.rules)}`);
      }
      const checked = frameLeaks(K(k), frames[k].received, { secrets: k === 'c' ? [] : [token], playerIds: Object.values(ids), othersTexts: [], ownMoods: [] });
      leaks.push(...checked.leaks);
      for (const f of frames[k].received) leaks.push(...cardLeaks(f, Object.values(ids)).map((l) => `${K(k)}: ${l}`));
    }
    if (leaks.length) fail(`frame checks: ${[...new Set(leaks)].join(', ')}`);
    result.frames = Object.fromEntries(['a', 'b', 'c'].map((k) => [k, viewsIn(frames[k].received).length]));

    result.errors = errors;
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    if (Object.values(errors).some((e) => e.length)) fail(`page errors:\n${Object.values(errors).flat().join('\n')}`);
    result.summary = { opened: result.opened, previous: result.previous.length, plan: result.plan, reopened: result.reopened, skipped: result.skipped.steps, frames: result.frames };
    return result;
  } finally {
    for (const k of Object.keys(frames)) writeFileSync(join(dir, `frames-${k}.json`), JSON.stringify({ player: names[k][0], ids, sent: frames[k].sent, received: frames[k].received }, null, 2) + '\n');
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

// T78: the facilitator console in a second tab, relaying through the island tab.
const CONSOLE = '[data-console="live"]';
const conOf = (page, target) => page.locator(`${CONSOLE} ${barSelector(target)}`);

/** Records every BroadcastChannel message a page receives, from before its first script. */
const RELAY_RECORDER = () => {
  window.__relayFrames = [];
  const Native = window.BroadcastChannel;
  window.BroadcastChannel = class extends Native {
    constructor(name) {
      super(name);
      this.addEventListener('message', (e) => window.__relayFrames.push({ at: Date.now(), name, data: e.data }));
    }
  };
};

/** What the console and the island's bar each say the run sheet holds: the primary and readiness. */
async function sheetState(page, scope) {
  return page.evaluate((root) => {
    const el = document.querySelector(root);
    if (!el) return null;
    const p = el.querySelector('[data-command="primary"]');
    const next = el.querySelector('[data-command="next"]');
    const finish = el.querySelector('[data-command="finish"]');
    return {
      phase: el.querySelector('[data-command-phase]')?.getAttribute('data-command-phase') ?? null,
      primary: p ? (p.hasAttribute('data-primary-done') ? `done: ${p.textContent.trim()}` : p.getAttribute('data-primary-type')) : null,
      ready: next ? next.getAttribute('data-ready') : finish ? `finish ${finish.disabled ? 'disabled' : 'enabled'}` : null,
    };
  }, scope);
}

/** The console and the expanded bar must agree on the primary and readiness at this step. */
async function sameSheet(island, con, step, checks) {
  let last = null;
  await waitFor(`console and bar to agree ${step}`, 10_000, async () => {
    const bar = await sheetState(island, '[data-command-bar=""]');
    const cons = await sheetState(con, CONSOLE);
    last = { bar, console: cons };
    return bar && cons && JSON.stringify(bar) === JSON.stringify(cons) ? true : null;
  }).catch(() => fail(`${step}: the console and the bar disagree: ${JSON.stringify(last)}`));
  checks.steps.push({ step, ...last.bar });
  return last.bar;
}

const FEED_LINE = /^\d\d:\d\d (.+ joined|.+ left|\d+ of \d+ moods logged|Cards written: \d+)$/;

async function facilitatorConsole(url, dir) {
  const browser = await launchBrowser();
  const names = { a: ['Ana', 'coral'], b: ['Ben', 'sky'], c: ['Cyd', 'mint'] };
  const errors = { a: [], b: [], c: [], console: [] };
  const pages = {};
  const checks = { steps: [], load: loadavg()[0] };
  const cardTexts = ['console card one', 'console card two', 'console card three'];
  let con = null;
  let links;
  let ctxA;
  try {
    for (const k of ['a', 'b', 'c']) {
      const ctx = await newContext(browser, url);
      if (k === 'a') {
        ctxA = ctx;
        await ctx.addInitScript(RELAY_RECORDER);
        links = await createRoom(ctx, url);
      }
      pages[k] = await ctx.newPage();
      watchErrors(pages[k], errors[k]);
      if (k === 'a') await openFacilitatorLink(pages[k], links);
      else await pages[k].goto(links.playerLink);
      await joinIsland(pages[k], ...names[k]);
      await viewWhere(pages[k], `first view in ${k.toUpperCase()}`, () => true);
    }
    const { a, b, c } = pages;
    await viewWhere(a, 'A facilitating through the link', (v) => v.you.isFacilitator);
    await waitBar(a, 'A', true);
    await framesSteady(a, 'A after joining');
    const ids = { a: (await retroView(a)).you.id, b: (await retroView(b)).you.id, c: (await retroView(c)).you.id };

    // Open console, from More in the bar, opens the console tab and collapses the bar to its pill.
    const popup = a.waitForEvent('popup');
    await barClick(a, 'openConsole');
    con = await popup;
    watchErrors(con, errors.console);
    // The console never opens a socket of its own: every room frame goes through the island tab.
    // The dev server's own hot-reload socket shares the page's host and port; it is recorded, not counted.
    const consoleSockets = [];
    const devServerSockets = [];
    con.on('websocket', (ws) => (new URL(ws.url()).host === new URL(con.url()).host ? devServerSockets : consoleSockets).push(ws.url()));
    await con.locator(CONSOLE).waitFor({ timeout: 20_000 });
    await framesSteady(con, 'the console tab');
    await framesSteady(a, 'A after opening the console');
    checks.consoleUrl = con.url();
    if (!/#\/r\/[A-Za-z0-9_-]{22}\/console$/.test(checks.consoleUrl)) fail(`the console opened at ${checks.consoleUrl}`);
    checks.consoleTitle = await con.title();
    if (checks.consoleTitle !== 'Retro console') fail(`the console tab is titled "${checks.consoleTitle}"`);
    await a.locator('[data-command-bar="pill"]').waitFor({ timeout: 10_000 });
    checks.pill = (await a.locator('[data-command-bar="pill"]').textContent()).trim();
    if (!checks.pill.includes('Console open in another tab')) fail(`the pill reads "${checks.pill}"`);
    checks.consoleCanvas = await con.locator('canvas').count();
    if (checks.consoleCanvas) fail('the console draws a canvas');
    // The tab's name outlives navigation to other sites, so it must not carry the room id.
    checks.consoleWindowName = await con.evaluate(() => window.name);
    if (!/^retro-console-[0-9a-f]{8}$/.test(checks.consoleWindowName) || checks.consoleWindowName.includes(links.roomId)) fail(`the console tab is named "${checks.consoleWindowName}"`);

    // A second console of the same room says one is already open, and closing it leaves the first driving.
    const second = await ctxA.newPage();
    watchErrors(second, errors.console);
    await second.goto(checks.consoleUrl);
    await second.locator('[data-console="blocked"]').waitFor({ timeout: 20_000 });
    checks.secondConsole = (await second.locator('[data-console="blocked"] h3').textContent()).trim();
    if (checks.secondConsole !== 'A console is already open') fail(`a second console reads "${checks.secondConsole}"`);
    await second.close();
    await framesSteady(a, 'A after the second console closed');
    if (!(await a.locator('[data-command-bar="pill"]').count())) fail('closing a second, waiting console expanded the bar');
    if (!(await con.locator(CONSOLE).count())) fail('closing a second, waiting console stopped the first');
    await con.screenshot({ path: join(dir, 'console-context.png') });
    await a.screenshot({ path: join(dir, 'island-pill-context.png') });

    // Expand brings the bar back while the console stays open, so the two can be compared.
    await a.locator('[data-command-bar="pill"] [data-command="expand"]').click();
    await a.locator('[data-command-bar=""]').waitFor({ timeout: 5_000 });

    // Context and review, driven from the console.
    for (const [p, mood] of [[b, 2], [c, 4]]) await accepted(p, { type: 'mood/log', mood }, 'mood');
    await sameSheet(a, con, 'context, two of three moods', checks);
    await conOf(con, '[data-command="primary"][data-primary-type="moods/close"]').click();
    await viewWhere(a, 'the mood check closed', (v) => v.mood.kind === 'closed');
    await sameSheet(a, con, 'context, mood check closed', checks);
    await conOf(con, 'next').click();
    await viewWhere(a, 'review', (v) => v.phase === 'review');
    await sameSheet(a, con, 'review, nothing pasted', checks);
    await conOf(con, 'next').click();
    await viewWhere(a, 'gather', (v) => v.phase === 'gather');

    // Gather, the full phase: reveal, then Next, from the console with the island tab open.
    await sameSheet(a, con, 'gather, nothing written', checks);
    await accepted(b, { type: 'card/add', column: 'well', text: cardTexts[0] }, 'card');
    await accepted(b, { type: 'card/add', column: 'improve', text: cardTexts[1] }, 'card');
    await accepted(c, { type: 'card/add', column: 'ask', text: cardTexts[2] }, 'card');
    // Other players' cards reach the facilitator only at the room's next pending step (D5).
    await viewWhere(a, 'the stepped count of three', (v) => v.pending.well + v.pending.improve + v.pending.ask === 3, PENDING_STEP_WAIT_MS);
    await sameSheet(a, con, 'gather, three written', checks);
    await waitFor('the cards line in the console feed', 5_000, async () => (await con.locator('[data-feed-line="cards"]').count()) > 0);
    checks.domBeforeReveal = await con.evaluate((texts) => texts.filter((t) => document.body.innerText.includes(t)), cardTexts);
    if (checks.domBeforeReveal.length) fail(`the console shows card text before the reveal: ${checks.domBeforeReveal}`);
    await con.screenshot({ path: join(dir, 'console-gather-in-progress.png') });
    await a.screenshot({ path: join(dir, 'island-gather-in-progress.png') });
    await conOf(con, '[data-command="primary"][data-primary-type="cards/reveal"]').click();
    await viewWhere(a, 'the reveal', (v) => v.batches === 1);
    if (await con.locator('[data-confirm]').count()) fail('a full batch asked before revealing');
    await sameSheet(a, con, 'gather, revealed', checks);
    await con.screenshot({ path: join(dir, 'console-gather-ready.png') });
    await conOf(con, 'next').click();
    await viewWhere(a, 'cluster', (v) => v.phase === 'cluster');
    await sameSheet(a, con, 'cluster, after Next from the console', checks);

    // The agenda: planned starts and over, under or on time once the trail has started.
    checks.agenda = await con.evaluate(() => ({
      rows: [...document.querySelectorAll('[data-agenda-row]')].map((r) => [r.getAttribute('data-agenda-row'), r.getAttribute('data-agenda-state'), r.querySelector('[data-agenda-start]').textContent]),
      status: document.querySelector('[data-agenda-status]')?.textContent ?? null,
      kind: document.querySelector('[data-agenda-status]')?.getAttribute('data-agenda-status') ?? null,
    }));
    if (checks.agenda.rows.length !== 6 || !checks.agenda.rows.every((r) => /^\d\d:\d\d$/.test(r[2]))) fail(`agenda rows: ${JSON.stringify(checks.agenda.rows)}`);
    if (!/^(Running \d+ min (over|under)|On time)\. Started \d\d:\d\d\.$/.test(checks.agenda.status ?? '')) fail(`agenda status: ${checks.agenda.status}`);
    const said = /over/.test(checks.agenda.status) ? 'over' : /under/.test(checks.agenda.status) ? 'under' : 'on-time';
    if (checks.agenda.kind !== said) fail(`the agenda status reads "${checks.agenda.status}" but is marked ${checks.agenda.kind}`);

    // Room totals, joins and leaves only (D5): every feed line, and every relayed frame.
    await c.close();
    await waitFor('the leave in the console feed', 15_000, async () => (await con.locator('[data-feed-line="left"]').count()) > 0);
    checks.feed = await con.$$eval('[data-feed-line]', (els) => els.map((e) => e.textContent.trim()));
    const odd = checks.feed.filter((l) => !FEED_LINE.test(l));
    if (odd.length) fail(`feed lines that are not room totals, joins or leaves: ${JSON.stringify(odd)}`);
    const relay = await con.evaluate(() => window.__relayFrames);
    writeFileSync(join(dir, 'relay-frames.json'), JSON.stringify({ ids, frames: relay }, null, 2) + '\n');
    const views = relay.filter((f) => f.data?.kind === 'view');
    checks.relayFrames = { total: relay.length, views: views.length, rooms: [...new Set(relay.map((f) => f.data?.room))] };
    if (!views.length) fail('the console received no relayed view');
    if (checks.relayFrames.rooms.join() !== links.roomId) fail(`relay frames name rooms ${checks.relayFrames.rooms}`);
    const leaks = [];
    const revealedAt = views.find((f) => f.data.view.batches > 0)?.at ?? Infinity;
    for (const f of views) {
      const v = f.data.view;
      const raw = JSON.stringify(f.data);
      if (v.you.id !== ids.a || !v.you.isFacilitator) leaks.push(`a view for ${v.you.id}, not the facilitator's`);
      if (/"author"\s*:/.test(raw)) leaks.push('an author field');
      for (const card of [...v.cards, ...v.myCards]) if ([ids.b, ids.c].some((id) => JSON.stringify(card).includes(id))) leaks.push('a card carrying a player id');
      if (f.at < revealedAt && cardTexts.some((t) => raw.includes(t))) leaks.push('card text before the reveal');
      if (v.mood.kind === 'open' && Object.keys(v.mood).sort().join() !== 'kind,logged,mine') leaks.push(`mood holds ${Object.keys(v.mood)}`);
      if (v.mood.mine !== null && v.mood.mine !== undefined) leaks.push('a mood marked as the facilitator\'s, who logged none');
    }
    checks.relayLeaks = [...new Set(leaks)];
    if (checks.relayLeaks.length) fail(`relayed frames leak: ${checks.relayLeaks}`);

    // Closing the console with its goodbye expands the bar; a new console collapses it again.
    await con.close();
    con = null;
    await a.locator('[data-command-bar=""]').waitFor({ timeout: 10_000 });
    const reopened = a.waitForEvent('popup');
    await barClick(a, 'openConsole');
    con = await reopened;
    watchErrors(con, errors.console);
    await con.locator(CONSOLE).waitFor({ timeout: 20_000 });
    await framesSteady(a, 'A after reopening the console');
    await a.locator('[data-command-bar="pill"]').waitFor({ timeout: 10_000 });
    await a.screenshot({ path: join(dir, 'island-pill-cluster.png') });
    await con.screenshot({ path: join(dir, 'console-cluster.png') });
    // A console tab that goes without a goodbye releases its lock, and the bar comes back. The tab
    // shares its opener's renderer, so crashing it would take the island too: the goodbye is
    // dropped instead, and the tab closes with only its lock to tell the island.
    await con.evaluate(() => {
      const post = BroadcastChannel.prototype.postMessage;
      BroadcastChannel.prototype.postMessage = function (m) {
        if (m?.kind !== 'bye') post.call(this, m);
      };
    });
    const crashedAt = Date.now();
    await con.close();
    con = null;
    await a.locator('[data-command-bar=""]').waitFor({ timeout: 10_000 });
    checks.crashToBarMs = Date.now() - crashedAt;
    checks.load = [checks.load, loadavg()[0]];
    checks.consoleSockets = consoleSockets;
    checks.devServerSockets = devServerSockets;
    if (consoleSockets.length) fail(`the console opened sockets: ${consoleSockets}`);
    const result = { feature: 'console', url: links.playerLink, ...checks, errors };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    for (const [k, list] of Object.entries(errors)) if (list.length) fail(`${k} page errors: ${list.join(' | ')}`);
    return { summary: { steps: checks.steps.length, feed: checks.feed, agenda: checks.agenda.status, crashToBarMs: checks.crashToBarMs } };
  } finally {
    // The console's last state, for a run that stopped partway.
    if (con && !con.isClosed()) {
      await con.screenshot({ path: join(dir, 'console-last.png') }).catch(() => {});
      const last = await con.evaluate(async () => ({ text: document.body.innerText, relay: window.__relayFrames ?? null, locks: await navigator.locks?.query() })).catch((e) => ({ error: String(e) }));
      last.islandRelay = await pages.a?.evaluate(() => window.__relayFrames ?? null).catch((e) => String(e));
      writeFileSync(join(dir, 'console-last.json'), JSON.stringify(last, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'errors.json'), JSON.stringify(errors, null, 2) + '\n');
    await browser.close();
  }
}

const FEATURES = {
  embed,
  'walk-capsule': walkCapsule,
  'controls-hint': controlsHint,
  'frame-rate': frameRate,
  'sea-respawn': seaRespawn,
  'open-sea': openSea,
  whirlpool,
  'camera-clip': cameraClip,
  'first-person-view': firstPersonView,
  'typing-mode': typingMode,
  'aim-reach': aimReach,
  settings: settingsPanel,
  'board-shell': boardShell,
  'two-players': twoPlayers,
  'shared-retro': sharedRetro,
  'command-bar': commandBar,
  console: facilitatorConsole,
  reflections,
  campfire,
  setup: setupFeature,
  signposts,
  lifecycle,
  'world-state': worldState,
  'card-preview': cardPreview,
  'hover-preview': hoverPreview,
  flags,
  cluster,
  voting,
  'three-player-frame-time': threePlayerFrameTime,
  'house-head': houseHead,
  island,
  finish: finishRetro,
  crystal,
  grab,
  'reveal-authors': revealAuthors,
  'author-cubes': authorCubes,
  'throw-players': throwPlayers,
  'camera-ink': cameraInk,
};

async function runFeature(name, givenUrl) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(EVIDENCE_ROOT, name, stamp);
  mkdirSync(dir, { recursive: true });
  const stack = givenUrl ? { url: givenUrl, stop() {} } : await launchStack();
  console.log(givenUrl ? `using ${givenUrl}, evidence ${dir}` : `dev:all ${stack.url} (process group ${stack.pid}), evidence ${dir}`);
  // A feature that restarts the stack swaps it here, so the finally block stops whichever is current.
  const ctl = givenUrl
    ? null
    : {
        stack,
        async relaunch(options) {
          await ctl.stack.stopped();
          ctl.stack = await launchStack(options);
          console.log(`relaunched dev:all ${ctl.stack.url} (process group ${ctl.stack.pid})`);
          return ctl.stack;
        },
      };
  try {
    const result = await FEATURES[name](stack.url, dir, ctl);
    if (result?.summary) console.log(JSON.stringify({ ok: true, ...result.summary }, null, 2));
  } catch (e) {
    e.evidence = dir;
    throw e;
  } finally {
    (ctl?.stack ?? stack).stop();
  }
  console.log(`PASS ${name}: evidence in ${dir}`);
  return dir;
}

/**
 * Every feature in turn, failures included, then one entry per feature and backend in
 * verify-evidence/baseline.json (T74). Exits non-zero when any feature failed.
 */
/**
 * The backend a feature's checks need, from the `Backend:` line of its doc: `gpu`, `swiftshader` or `either`. A `gpu`
 * or `swiftshader` line also names, as `Explained failure: \`text\``, the failure it explains on the other backend.
 */
function backendNeed(feature) {
  const doc = readFileSync(join(ROOT, '.claude/skills/verify/features', `${feature}.md`), 'utf8');
  const line = /^Backend: (gpu|swiftshader|either)\b.*$/m.exec(doc);
  if (!line) fail(`features/${feature}.md has no "Backend: gpu|swiftshader|either" line`);
  const explains = /Explained failure: `([^`]+)`/.exec(line[0])?.[1] ?? null;
  if (line[1] !== 'either' && !explains) fail(`features/${feature}.md says Backend: ${line[1]} but names no Explained failure`);
  return { need: line[1], explains };
}

/** The WebGL renderer this backend gets here, so a baseline row says what it actually ran on. */
async function rendererName() {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    return await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      return gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
    });
  } finally {
    await browser.close();
  }
}

/**
 * Runs every feature without stopping and records each verdict in verify-evidence/baseline.json. The other backend's
 * entries are kept only when they ran at the same commit over the same features, so the file never pairs runs of
 * different code. A failure is `explained` only on a backend the feature's doc rules out, and only when its message
 * holds the doc's named failure; any other failure there is a `fail`.
 */
async function runAll() {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT, encoding: 'utf8' }).trim() !== '';
  const features = Object.keys(FEATURES);
  const needs = Object.fromEntries(features.map((f) => [f, backendNeed(f)]));
  const renderer = await rendererName();
  console.log(`${backend}: ${renderer}`);
  if (backend === 'gpu' && /swiftshader/i.test(renderer ?? 'swiftshader')) fail(`--gpu got a software renderer: ${renderer}`);
  const entries = [];
  for (const feature of features) {
    const started = Date.now();
    let verdict = 'pass';
    let evidence = null;
    let error = null;
    try {
      evidence = await runFeature(feature);
    } catch (e) {
      const { need, explains } = needs[feature];
      error = `${e.message}${whereIn(e) ? ` (verify.mjs ${whereIn(e)})` : ''}`;
      verdict = need !== 'either' && need !== backend && error.includes(explains) ? 'explained' : 'fail';
      evidence = e.evidence ?? null;
      console.error(`FAIL ${feature}: ${error}`);
    }
    entries.push({ feature, backend, renderer, verdict, ms: Date.now() - started, commit, ...(dirty ? { dirty } : {}), evidence, ...(error ? { error } : {}) });
  }
  const file = join(EVIDENCE_ROOT, 'baseline.json');
  const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((e) => e.backend !== backend) : [];
  const sameRun = (e) => e.commit === commit && !e.dirty === !dirty;
  const kept = before.length === features.length && before.every(sameRun) && before.every((e) => features.includes(e.feature)) ? before : [];
  if (before.length && !kept.length) console.log(`dropped ${before.length} ${before[0].backend} entries from another commit or feature list`);
  mkdirSync(EVIDENCE_ROOT, { recursive: true });
  writeFileSync(file, JSON.stringify([...kept, ...entries], null, 2) + '\n');
  const of = (v) => entries.filter((e) => e.verdict === v).map((e) => e.feature);
  const [failed, explained] = [of('fail'), of('explained')];
  console.log(`${backend} baseline at ${commit}${dirty ? ' (uncommitted changes)' : ''}: ${of('pass').length} pass, ${explained.length} explained${explained.length ? ` (${explained.join(', ')})` : ''}, ${failed.length} fail${failed.length ? ` (${failed.join(', ')})` : ''}; ${file}`);
  if (failed.length) process.exitCode = 1;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--gpu')) backend = 'gpu';
  const [cmd, ...rest] = args.filter((a) => a !== '--gpu');
  if (cmd === 'doctor') {
    const [arg] = rest;
    if (!arg) fail('usage: verify.mjs doctor <url>');
    const { browser, page } = await openPage(arg);
    try {
      console.log(JSON.stringify(await doctor(page), null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  if (cmd === 'all') return runAll();
  if (!FEATURES[cmd]) fail(`usage: verify.mjs <${Object.keys(FEATURES).join('|')}|all> [--gpu] [--url <page-url>] | doctor <url> [--gpu]`);
  const urlFlag = rest.indexOf('--url');
  const givenUrl = urlFlag >= 0 ? rest[urlFlag + 1] : null;
  if (urlFlag >= 0 && !givenUrl) fail('--url needs a page URL');
  await runFeature(cmd, givenUrl);
}

/** The verify.mjs lines a failure came through, innermost first, so a bare Playwright timeout names its step. */
const whereIn = (e) => [...String(e.stack ?? '').matchAll(/verify\.mjs:(\d+)/g)].map((m) => m[1]).slice(0, 4).join(' < ');

main().catch((e) => {
  console.error(`FAIL: ${e.message}${whereIn(e) ? ` (verify.mjs ${whereIn(e)})` : ''}`);
  if (process.env.VERIFY_STACK) console.error(e.stack);
  process.exitCode = 1;
});
