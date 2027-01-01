// Perf harness: one run measures one config and prints one JSON line, e.g.
//   node scripts/perf/measure2.mjs '{"backend":"swiftshader","dsf":2,"q":"at=summit","bots":2,"view":"orbit","windows":4,"seconds":4}'
// measure.mjs plus: noclick (skip the canvas click), first-person facing for bot rows, dumpGp and a CPU profile.
// It measures the patched production build that scripts/perf/stack.sh serves (ports in env.mjs).
import { chromium } from 'playwright';
import { randomBytes } from 'node:crypto';
import { loadavg } from 'node:os';
import { APP, ROOM, PALETTE, PALETTE_NAMES } from './env.mjs';

const cfg = { backend: 'swiftshader', dsf: 1, q: '', bots: 0, view: 'orbit', windows: 4, seconds: 4, settle: 3000, width: 1280, height: 720, shot: null, ...JSON.parse(process.argv[2] ?? '{}') };
const ARGS = {
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
  swiftshaderUncapped: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
  metal: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
  metalUncapped: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
  // Chromium's own GPU choice: a Windows or Linux laptop's integrated graphics.
  native: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info'],
};

// Runs in the page before any script: counts draws, GL program switches (three.js already skips a repeat of the bound program), CPU ms in rAF callbacks, and GPU ms per rAF callback via timer queries.
function instrument() {
  const w = (window.__fw = { draws: 0, switches: 0, resolves: 0, rafMs: 0, gpu: [], gpuDisjoint: 0 });
  for (const p of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype])
    for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const o = p[n];
      if (o) p[n] = function (...a) { w.draws++; return o.apply(this, a); };
    }
  for (const p of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    const o = p.useProgram;
    p.useProgram = function (program) { w.switches++; return o.call(this, program); };
  }
  const raf = window.requestAnimationFrame.bind(window);
  let pending = [];
  let ctx = null, ext = null;
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      if (!ctx && window.__gl) { ctx = window.__gl.getContext(); ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2'); }
      let q = null;
      if (ext && window.__fwGpu) { q = ctx.createQuery(); ctx.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      const s = performance.now();
      try { cb(t); } finally {
        w.rafMs += performance.now() - s;
        if (q) { ctx.endQuery(ext.TIME_ELAPSED_EXT); pending.push(q); }
        if (ext && pending.length) {
          const disjoint = ctx.getParameter(ext.GPU_DISJOINT_EXT);
          pending = pending.filter((pq) => {
            if (!ctx.getQueryParameter(pq, ctx.QUERY_RESULT_AVAILABLE)) return true;
            const ns = ctx.getQueryParameter(pq, ctx.QUERY_RESULT);
            if (disjoint) w.gpuDisjoint++; else w.gpu.push(ns / 1e6);
            ctx.deleteQuery(pq);
            return false;
          });
        }
      }
    });
}

function windowStats(ms) {
  return new Promise((res) => {
    const w = window.__fw;
    const b = { draws: w.draws, switches: w.switches, resolves: w.resolves, rafMs: w.rafMs, gpuN: w.gpu.length };
    const gaps = [];
    let last = performance.now();
    const end = last + ms;
    const tick = (now) => {
      gaps.push(now - last);
      last = now;
      if (now < end) return requestAnimationFrame(tick);
      const s = [...gaps].sort((x, y) => x - y);
      const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
      // R3F's frame callback plus this tick each get a query; sum per frame by dividing total by frames.
      const g = w.gpu.slice(b.gpuN);
      const gpuSum = g.reduce((x, y) => x + y, 0);
      const ri = window.__renderInfo?.() ?? null;
      const gl = window.__gl;
      res({
        frames: gaps.length, meanMs: gaps.reduce((x, y) => x + y, 0) / gaps.length, p50Ms: q(0.5), p95Ms: q(0.95), p99Ms: q(0.99), maxMs: s.at(-1),
        drawsPerFrame: (w.draws - b.draws) / gaps.length, switchesPerFrame: (w.switches - b.switches) / gaps.length, resolvesPerFrame: (w.resolves - b.resolves) / gaps.length, rafMsPerFrame: (w.rafMs - b.rafMs) / gaps.length,
        gpuMsPerFrame: g.length ? gpuSum / gaps.length : null, gpuMaxQuery: g.length ? Math.max(...g) : null, gpuQueries: g.length,
        render: ri, memory: gl ? { ...gl.info.memory, programs: gl.info.programs?.length } : null,
        heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
        dpr: gl?.getPixelRatio(),
        canvas: gl ? [gl.domElement.width, gl.domElement.height] : null,
      });
    };
    requestAnimationFrame(tick);
  });
}

function bot(roomId, i, colour) {
  const token = randomBytes(16).toString('base64url');
  const stats = { inBytes: 0, inMsgs: 0, outBytes: 0, outMsgs: 0 };
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://${ROOM}/parties/retro-room/${roomId}`);
    const timer = setTimeout(() => rej(new Error(`bot ${i} no welcome`)), 20000);
    ws.onerror = (e) => console.error("bot err", i, e.message); ws.onclose = (e) => process.env.DBG && console.error("bot close", i, e.code, e.reason);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', token, name: `Bot ${i + 1}`, initials: `B${(i + 1) % 10}`, colour }));
    ws.onmessage = (e) => {
      const raw = String(e.data); if (process.env.DBG) console.error("bot", i, raw.slice(0, 100));
      stats.inBytes += raw.length; stats.inMsgs++;
      const msg = JSON.parse(raw);
      if (msg.type === 'welcome') { clearTimeout(timer); res({ ws, id: msg.you, stats, send: (m) => { const s = JSON.stringify(m); stats.outBytes += s.length; stats.outMsgs++; ws.send(s); } }); }
      if (msg.type === 'refused') rej(new Error(`bot ${i} refused ${raw}`));
    };
  });
}

const T0 = Date.now(); const step = (m) => process.env.DBG && console.error(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`);
const r2 = (v) => Math.round(v * 100) / 100;
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ARGS[cfg.backend] });
const bots = [];
let botTimer = null;
try {
  const ctx = await browser.newContext({ viewport: { width: cfg.width, height: cfg.height }, deviceScaleFactor: cfg.dsf });
  await ctx.addInitScript(instrument);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const net = { inBytes: 0, inMsgs: 0, outBytes: 0, outMsgs: 0, types: {} };
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => { net.outBytes += String(f.payload).length; net.outMsgs++; });
    ws.on('framereceived', (f) => { const s = String(f.payload); net.inBytes += s.length; net.inMsgs++; const t = /"type":"(\w+)"/.exec(s)?.[1]; net.types[t] = (net.types[t] ?? 0) + s.length; });
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const t0 = Date.now();
  // On Auto a slow backend would change tier in the middle of a run.
  const q = new URLSearchParams(cfg.q);
  if (!q.has('quality')) q.set('quality', 'high');
  await page.goto(`${APP}?${q}`, { timeout: 120000 });
  await page.getByText('Share this link with your team').waitFor({ timeout: 60000 });
  step('join screen');
  const tJoinScreen = Date.now() - t0;
  await page.getByLabel('Your name').fill('Walker');
  await page.getByRole('radio', { name: 'coral', exact: true }).check();
  // The tab that created the room holds Join until its facilitator link is ticked as saved, then opens setup.
  await page.locator('[data-link-saved]').check();
  const tClick = Date.now();
  await page.getByRole('button', { name: 'Join' }).click();
  await page.waitForSelector('canvas', { timeout: 60000 });
  step('canvas');
  const tCanvas = Date.now() - tClick;
  const deadline = Date.now() + 180000;
  while (!(await page.evaluate(() => (window.__renderInfo?.().calls ?? 0) > 0))) { if (Date.now() > deadline) throw new Error('no frame'); await new Promise((r) => setTimeout(r, 15)); }
  step('first frame');
  const tFirstFrame = Date.now() - tClick;
  const steps = page.locator('[data-setup] [data-setup-nav]');
  await steps.first().waitFor({ timeout: 60000 });
  await steps.last().click();
  await page.locator('[data-setup] [data-setup-action="open"]').click();
  await page.locator('[data-setup]').waitFor({ state: 'detached', timeout: 15000 });
  const roomId = /#\/r\/([A-Za-z0-9_-]{22})/.exec(page.url())[1];
  const walker = await page.evaluate(() => window.__room.you());
  // Bots: colours other than the walker's coral.
  const botColours = PALETTE.filter((c) => PALETTE_NAMES[c] !== 'coral');
  for (let i = 0; i < cfg.bots; i++) bots.push(await bot(roomId, i, botColours[i % botColours.length]));
  step('bots joined');
  if (!cfg.noclick) await page.locator('canvas').click({ timeout: 10000 }).catch((e) => step('click failed ' + e.message.split('\n')[0]));
  step('clicked');
  if (cfg.view === 'orbit') {
    // KeyV is ignored until the app has seen the click's pointer lock. Without it the run would measure first person and report it as orbit.
    const until = (what, fn) => page.waitForFunction(fn, null, { timeout: 15000 }).catch(() => { throw new Error(`orbit view not reached: ${what}`); });
    await until('no pointer lock', () => { const i = window.__input(); return i.mode === 'explore' && i.locked; });
    if ((await page.evaluate(() => window.__camera.mode())) !== 'orbit') await page.keyboard.press('KeyV');
    await until('camera still on the player', () => {
      const p = window.__player.position(), c = window.__camera.position();
      return window.__camera.mode() === 'orbit' && Math.hypot(p[0] - c[0], p[2] - c[2]) > 1;
    });
  }
  await page.waitForTimeout(800);
  // Place bots in rows ahead of the walker, facing away from the camera, each circling 0.6 m.
  const at = await page.evaluate((n) => {
    const p = window.__player.position(); const c = window.__camera.position(); const tg = window.__camera.target();
    let dx = tg[0] - c[0], dz = tg[2] - c[2]; if (window.__camera.mode() === 'first') { const yaw = window.__camera.look().yaw; dx = -Math.sin(yaw); dz = -Math.cos(yaw); } const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const out = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 4), col = (i % 4) - 1.5;
      const x = p[0] + dx * (3 + row * 2) - dz * col * 1.6, z = p[2] + dz * (3 + row * 2) + dx * col * 1.6;
      out.push({ x, z, y: window.__ground.heightAt(x, z) });
    }
    return out;
  }, cfg.bots);
  const tb = Date.now();
  if (bots.length) botTimer = setInterval(() => {
    const t = (Date.now() - tb) / 1000;
    bots.forEach((b, i) => {
      const a = t * 1.2 + i;
      const { x, y, z } = at[i];
      b.send({ type: 'pos', x: x + Math.cos(a) * 0.6, y, z: z + Math.sin(a) * 0.6, ry: -a, moving: true });
    });
  }, 100);
  if (cfg.bots) {
    const dl = Date.now() + 20000;
    while ((await page.evaluate(() => window.__room.remotes().length)) < cfg.bots) { if (Date.now() > dl) throw new Error('bots not seen'); await new Promise((r) => setTimeout(r, 100)); }
  }
  step('bots seen');
  await page.waitForTimeout(cfg.settle);
  await page.evaluate(() => (window.__fwGpu = true));
  await page.waitForTimeout(300);
  const windows = [];
  for (let k = 0; k < cfg.windows; k++) {
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const n0 = { ...net, types: { ...net.types } };
    const b0 = bots.map((b) => ({ ...b.stats }));
    const w0 = Date.now();
    const s = await page.evaluate(`(${windowStats})(${cfg.seconds * 1000})`);
    const secs = (Date.now() - w0) / 1000;
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    s.mainThreadBusy = r2((m1.TaskDuration - m0.TaskDuration) / secs);
    s.scriptBusy = r2((m1.ScriptDuration - m0.ScriptDuration) / secs);
    s.styleLayoutBusy = r2((m1.RecalcStyleDuration - m0.RecalcStyleDuration + m1.LayoutDuration - m0.LayoutDuration) / secs);
    s.cdpHeapMB = r2(m1.JSHeapUsedSize / 1048576);
    s.walkerNet = { inBps: r2((net.inBytes - n0.inBytes) / secs), inMsgsPs: r2((net.inMsgs - n0.inMsgs) / secs), outBps: r2((net.outBytes - n0.outBytes) / secs), outMsgsPs: r2((net.outMsgs - n0.outMsgs) / secs),
      inByType: Object.fromEntries(Object.entries(net.types).map(([t, v]) => [t, r2((v - (n0.types[t] ?? 0)) / secs)])) };
    if (bots.length) s.botNet = { outBpsEach: r2(bots.reduce((a, b, i) => a + b.stats.outBytes - b0[i].outBytes, 0) / bots.length / secs), inBpsEach: r2(bots.reduce((a, b, i) => a + b.stats.inBytes - b0[i].inBytes, 0) / bots.length / secs) };
    windows.push(s); step('window ' + k);
  }
  if (cfg.dumpGp) {
    const r = await page.evaluate(() => new Promise((res) => { window.__gp?.clear(); window.__gpr?.clear(); let n = 0; const t = () => { if (++n < 120) requestAnimationFrame(t); else res({ frames: n, gp: [...(window.__gp ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 25), gpr: [...(window.__gpr ?? [])] }); }; requestAnimationFrame(t); }));
    console.error('GP ' + JSON.stringify(r, null, 1));
  }
  if (cfg.profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await page.waitForTimeout(4000);
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const dt = profile.timeDeltas; let total = 0;
    profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0)); total += dt[i] ?? 0; });
    const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `${(100 * v / total).toFixed(1)}% ${k}`);
    console.error('PROFILE\n' + top.join('\n'));
  }
  if (cfg.shot) await page.screenshot({ path: cfg.shot });
  const remotes = await page.evaluate(() => window.__room.remotes().length);
  const renderer = await page.evaluate(() => { const g = window.__gl.getContext(); const d = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(d.UNMASKED_RENDERER_WEBGL); });
  const med = (k, f = (w) => w[k]) => { const v = windows.map(f).filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? { med: r2(v[Math.floor(v.length / 2)]), min: r2(v[0]), max: r2(v.at(-1)) } : null; };
  const summary = {
    fps: med(null, (w) => 1000 / w.meanMs), meanMs: med('meanMs'), p95Ms: med('p95Ms'), maxMs: med('maxMs'),
    rafCpuMs: med('rafMsPerFrame'), gpuMs: med('gpuMsPerFrame'), draws: med('drawsPerFrame'), switches: med('switchesPerFrame'), resolves: med('resolvesPerFrame'), mainBusy: med('mainThreadBusy'), scriptBusy: med('scriptBusy'),
    calls: windows.at(-1).render?.calls, passes: windows.at(-1).render?.passes, triangles: windows.at(-1).render?.triangles, meshes: windows.at(-1).render?.meshes, casters: windows.at(-1).render?.casters,
    memory: windows.at(-1).memory, heapMB: r2(windows.at(-1).heapMB), canvas: windows.at(-1).canvas, dpr: windows.at(-1).dpr,
    walkerNet: windows.at(-1).walkerNet, botNet: windows.at(-1).botNet,
  };
  console.log(JSON.stringify({ cfg, renderer, load1: r2(loadavg()[0]), remotes, timing: { joinScreenMs: tJoinScreen, canvasMs: tCanvas, firstFrameMs: tFirstFrame }, summary, errors: errors.slice(0, 5), windows }));
} catch (e) {
  // One JSON line either way: runall records the error instead of an empty run.
  console.log(JSON.stringify({ cfg, error: String(e?.message ?? e).split('\n')[0] }));
} finally {
  if (botTimer) clearInterval(botTimer);
  for (const b of bots) try { b.ws.close(); } catch {}
  step('closing');
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 10000))]);
  step('closed');
  process.exit(0);
}
