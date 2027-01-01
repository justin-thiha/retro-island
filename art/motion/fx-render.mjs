// Writes and checks what art/motion/fx-lab.html hands to the game. Usage, from the repo root:
//   node art/motion/fx-render.mjs write   fx.json, the cover masks in masks/ and the reference renders in renders/
//   node art/motion/fx-render.mjs check   fx.json and masks/ against the lab, the lab's palette against look.json,
//                                         then every effect played at 1280 and 400 px wide
// The lab loads three.js and canvas-confetti from jsDelivr, so this needs network access.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2];
if (!['check', 'write'].includes(mode)) throw new Error('say check or write');
const problems = [];
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });

async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => problems.push(`${width}px: ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${width}px console: ${m.text()}`));
  await page.goto(pathToFileURL(path.join(dir, 'fx-lab.html')).href);
  await page.waitForFunction(() => window.__fx, null, { timeout: 60000 });
  return page;
}

/** The three masks' pixels as the lab draws them: one grey byte each, 0 covered first. */
const labMasks = (page) => page.evaluate(() => ({
  width: __fx.MW, height: __fx.MH,
  masks: Object.entries(__fx.COVERS).filter(([id]) => id !== 'teleport').map(([id, c]) => [id, Array.from(__fx.mask8(id, c.mask))]),
}));
const maskFile = (id) => path.join(dir, 'masks', `${id}.png`);
const PNG_HEAD = Buffer.from('89504e470d0a1a0a', 'hex');

const RENDERS = ['cover-context', 'cover-vote', 'cover-finish', 'cover-teleport', 'tally-cover', 'effects', 'tiers'];

/** An 8-bit greyscale PNG with unfiltered rows, so readGrey can give the same bytes back. */
function greyPng(width, height, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // bits a pixel; colour type 0 is greyscale
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) rows.set(pixels.slice(y * width, (y + 1) * width), y * (width + 1) + 1);
  return Buffer.concat([PNG_HEAD, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function readGrey(file) {
  const png = fs.readFileSync(file);
  const width = png.readUInt32BE(16);
  const rows = zlib.inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  return { width, height: png.readUInt32BE(20), bits: png[24], colourType: png[25], pixels: [...rows].filter((_, i) => i % (width + 1)) };
}

async function checkFiles() {
  const page = await open(1280, 900);
  const lab = await page.evaluate(() => __fx.exportJSON());
  if (!lab.chosen) problems.push('the lab opens on values that are not the chosen ones');
  if (!isDeepStrictEqual(lab, JSON.parse(fs.readFileSync(path.join(dir, 'fx.json'), 'utf8')))) problems.push('fx.json differs from the lab: run write');
  const { width, height, masks } = await labMasks(page);
  for (const [id, pixels] of masks) if (!isDeepStrictEqual(readGrey(maskFile(id)), { width, height, bits: 8, colourType: 0, pixels })) problems.push(`masks/${id}.png differs from the lab: run write`);
  for (const name of RENDERS) if (!fs.existsSync(path.join(dir, 'renders', `${name}.png`))) problems.push(`renders/${name}.png is missing: run write`);
  await page.close();
}

async function check(width, half) {
  const page = await open(width, 900);
  const look = JSON.parse(fs.readFileSync(path.join(dir, '../island/look.json'), 'utf8'));
  const lab = await page.evaluate(() => ({ look: __fx.LOOK, json: __fx.exportJSON(), ids: [...Object.keys(__fx.EFFECTS), ...Object.keys(__fx.COVERS)] }));
  const same = (a, b, at) => {
    for (const k of Object.keys(a)) {
      if (a[k] && typeof a[k] === 'object') same(a[k], b?.[k] ?? {}, `${at}.${k}`);
      else if (a[k] !== b?.[k]) problems.push(`look.json disagrees at ${at}.${k}: lab ${a[k]}, file ${b?.[k]}`);
    }
  };
  same(lab.look, look, 'look');
  for (const role of Object.keys(look.palette)) if (!(role in lab.look.palette)) problems.push(`the lab lacks the role ${role}`);
  const roles = [...Object.values(lab.json.effects).flatMap((e) => e.colours ?? Object.values(e.layers).flatMap((l) => l.colours)), ...Object.values(lab.json.covers).flatMap((c) => [c.colour, c.band]), lab.json.tallyCover.inner, ...lab.json.tallyCover.profile.map((p) => p[2])];
  for (const r of roles) if (!(r in look.palette)) problems.push(`no such colour role: ${r}`);
  const rows = [];
  for (const id of lab.ids.filter((_, i) => i % 2 === half)) {
    const before = await page.evaluate((i) => { __fx.select(i); const n = __fx.frames(); __fx.play(); return n; }, id);
    await page.waitForFunction(() => !__fx.playing(), null, { timeout: 15000 });
    const { frames, wide, added } = await page.evaluate((i) => ({
      frames: __fx.frames(), wide: document.documentElement.scrollWidth - innerWidth,
      added: __fx.EFFECTS[i] && !__fx.EFFECTS[i].board ? (__fx.setView('high'), Math.max(...Array.from({ length: 12 }, (_, k) => { __fx.setT((k + 1) / 13 * __fx.duration()); return __fx.added(); }))) : null,
    }), id);
    await page.evaluate(() => __fx.setView('all'));
    const rest = await page.evaluate(() => __fx.frames());
    await page.waitForTimeout(400);
    const idle = (await page.evaluate(() => __fx.frames())) - rest;
    if (frames - before < 5) problems.push(`${width}px ${id}: drew only ${frames - before} frames`);
    if (idle > 1) problems.push(`${width}px ${id}: ${idle} frames while idle`); // one late resize draw is allowed
    if (wide > 0) problems.push(`${width}px ${id}: scrolls sideways by ${wide}px`);
    rows.push({ width, id, frames: frames - before, idle, 'peak added draws, High': added });
  }
  await page.close();
  return rows;
}

if (mode === 'check') {
  const rows = (await Promise.all([check(1280, 0), check(1280, 1), check(400, 0), check(400, 1), checkFiles()])).slice(0, 4).flat();
  console.table(rows);
} else {
  const shot = async (page, view, id, t) => {
    await page.evaluate(([v, i, ms]) => {
      __fx.setView(v); __fx.select(i);
      if (ms === 'live') __fx.play(); else __fx.setT(ms);
    }, [view, id, t]);
    await page.waitForTimeout(t === 'live' ? 540 : 50);
    return (await (await page.$('#stage')).screenshot()).toString('base64');
  };
  const sheet = async (file, title, columns, items) => {
    const page = await open(1280, 900);
    const cells = [];
    for (const [caption, ...args] of items) cells.push(`<figure><img src="data:image/png;base64,${await shot(page, ...args)}"><figcaption>${caption}</figcaption></figure>`);
    const out = await browser.newPage({ viewport: { width: 1600, height: 200 } });
    await out.setContent(`<style>body{margin:0;padding:20px;background:#FFF4DA;color:#1E2430;font:600 19px system-ui}h1{margin:0 0 14px;font-size:30px}main{display:grid;grid-template-columns:repeat(${columns},1fr);gap:14px}figure{margin:0}img{width:100%;display:block;border-radius:8px}figcaption{padding-top:5px}</style><h1>${title}</h1><main>${cells.join('')}</main>`);
    await out.screenshot({ path: path.join(dir, 'renders', file), fullPage: true });
    await Promise.all([out.close(), page.close()]);
  };
  for (const d of ['masks', 'renders']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const lab = await open(1280, 900);
  const fx = await lab.evaluate(() => __fx.exportJSON());
  const text = await lab.evaluate(() => document.querySelector('#out').textContent);
  fs.writeFileSync(path.join(dir, 'fx.json'), `${text}\n`);
  const { width, height, masks } = await labMasks(lab);
  for (const [id, pixels] of masks) fs.writeFileSync(maskFile(id), greyPng(width, height, pixels));
  const [stills, breakAt] = await lab.evaluate(() => [Object.fromEntries(Object.entries(__fx.EFFECTS).map(([k, f]) => [k, f.still])), __fx.EFFECTS.tallyBreak.lead]);
  await lab.close();

  const cover = (id, name) => {
    const { inMs, holdMs, outMs } = fx.covers[id];
    return [['on the way in', inMs * 0.65], ['covered', inMs + holdMs / 2], ['on the way out', inMs + holdMs + outMs * 0.35]].map(([w, t]) => [`${name}, ${w}, ${Math.round(t)} ms`, 'high', id, t]);
  };
  const { freezeMs } = fx.effects.tallyBreak;
  const { startMs, gapMs, fallMs } = fx.tallyCover.pebbles;
  const tally = [['Whole, while voting is open', -breakAt], ['Cracked and held', freezeMs / 2], ['Pieces fly', freezeMs + 270], ['First pebbles falling', startMs + fallMs * 0.75], ['One at a time on every tower', startMs + gapMs * 2 + fallMs * 0.85], ['The tallest stack finishes last', startMs + gapMs * 6 + fallMs * 0.8]];
  const still = (name, id) => [name, 'high', id, stills[id]];
  await Promise.all([
    ...[['context', 'Entering context'], ['vote', 'Entering vote'], ['finish', 'The finish'], ['teleport', 'Teleport iris']].map(([id, name]) => sheet(`cover-${id}.png`, name, 3, cover(id, name))),
    sheet('tally-cover.png', 'The tally cover break, times from the break', 3, tally.map(([c, t]) => [t > 0 ? `${c}, ${Math.round(t)} ms` : c, 'high', 'tallyBreak', breakAt + t])),
    sheet('effects.png', 'Every effect', 3, [
      still('Spawn poof', 'spawnPoof'), still('Pebble', 'impactPebble'), still('Flag', 'impactFlag'), still('Signpost', 'impactSignpost'), still('Beach ball', 'impactBall'), still('Thrown player', 'impactPlayer'),
      still('Reveal confetti, world', 'confetti'), ['Reveal confetti, board', 'high', 'confettiBoard', 'live'], still('Campfire sparks', 'campfireSparks'), still('Summit fireworks', 'fireworks'),
    ]),
    sheet('tiers.png', 'High, Medium and Low', 1, [['Spawn poof', 'all', 'spawnPoof', stills.spawnPoof], ['Tally cover break', 'all', 'tallyBreak', stills.tallyBreak], ['Summit fireworks', 'all', 'fireworks', 1570], ['Entering vote', 'all', 'vote', 260]]),
  ]);
}
await browser.close();
if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exit(1); }
console.log('ok');
