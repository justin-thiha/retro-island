// Checks art/phone/lab.html and writes what it hands to the game. Usage, from the repo root:
//   node art/phone/render.mjs         phone.json, the icons and renders/
//   node art/phone/render.mjs <dir>   the same into <dir>, to look at before replacing them
// Every run first checks each layout candidate, the pill's longest lines, a touch equivalent for every ALL_CONTROLS entry,
// the icons' safe zone, the colours and the page itself, and fails loudly.
// The lab loads two fonts from Google Fonts, so this needs network access.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2] ?? here);
const look = JSON.parse(fs.readFileSync(path.join(here, '../island/look.json'), 'utf8'));
const role = (p) => p.split('.').reduce((o, k) => o?.[k], look);
const problems = [];
const SMOOTHING = 50; // blockDiff between runs reached 29; moving one button 2 px gave 116
const browser = await chromium.launch({ args: ['--disable-lcd-text', '--disable-partial-raster', '--font-render-hinting=none'] });

async function open(width, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => problems.push(`${width}px: ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${width}px console: ${m.text()}`));
  await page.goto(pathToFileURL(path.join(here, 'lab.html')).href);
  await page.evaluate(() => __phone.ready).catch((e) => { console.error([...problems, `the lab did not start: ${e.message}`].join('\n')); process.exit(1); });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wide > 0) problems.push(`${width}px: scrolls sideways by ${wide}px`);
  return page;
}
const ids = (page) => page.evaluate(() => ({ icons: Object.keys(__phone.ICONS), layouts: Object.keys(__phone.LAYOUTS) }));

/** An icon's PNG bytes at one size. */
async function icon(id, kind, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${await lab.evaluate(([i, k, s]) => __phone.iconSvg(i, k, s), [id, kind, size])}`);
  const png = await page.screenshot({ omitBackground: true });
  await page.close();
  return png;
}

async function check(icons, layouts) {
  for (const [p, hex] of Object.entries(await lab.evaluate(() => __phone.LOOK))) if (role(p) !== hex) problems.push(`the lab's ${p} is ${hex}, look.json has ${role(p)}`);
  for (const layout of layouts) {
    problems.push(...(await lab.evaluate((l) => Object.keys(__phone.STATES).flatMap((state) => {
      __phone.set({ layout: l, state, board: false });
      const { touch } = __phone.exportJSON();
      return [...document.querySelectorAll('.phone')].flatMap((el, i) => __phone.faults(touch, ...__phone.SCREENS[i], __phone.hudBoxes(el)).map((m) => `${l}, ${state}: ${m}`));
    }), layout)));
  }
  problems.push(...(await lab.evaluate(() => {
    __phone.reset();
    return __phone.longest().flatMap(([id, text]) => [...document.querySelectorAll('.ctl.pill span')].filter((el) => { el.textContent = text; return el.scrollHeight > el.clientHeight + 1; }).map(() => `the pill cuts off ${id}: ${text}`));
  })));
  const { touch } = await lab.evaluate(() => (__phone.reset(), __phone.exportJSON()));
  const controls = [...fs.readFileSync(path.join(here, '../../src/app/controls.ts'), 'utf8').split('ALL_CONTROLS = [')[1].split('] as const')[0].matchAll(/\{ id: '([\w-]+)'/g)].map((m) => m[1]);
  if (!controls.length) problems.push('found no controls in src/app/controls.ts');
  for (const id of controls) if (!touch.portrait[id] && !touch.gestures[id]) problems.push(`${id} has no touch equivalent`);
  for (const id of [...Object.keys(touch.gestures), ...Object.keys(touch.portrait)]) if (id !== 'joystick' && !controls.includes(id)) problems.push(`${id} is not in ALL_CONTROLS`);
  await Promise.all(icons.map(async (id) => {
    const key = PNG.sync.read(await icon(id, 'key', 512));
    let far = 0;
    for (let i = 3; i < key.data.length; i += 4) if (key.data[i] > 8) far = Math.max(far, Math.hypot(((i >> 2) % 512) - 255.5, Math.floor((i >> 2) / 512) - 255.5));
    if (far > 512 * 0.4) problems.push(`${id}: art reaches ${(far / 5.12).toFixed(1)}% from the centre, past the 40% safe zone`);
    for (const kind of ['apple', 'maskable']) {
      const full = PNG.sync.read(await icon(id, kind, 180));
      for (let i = 3; i < full.data.length; i += 4) if (full.data[i] !== 255) { problems.push(`${id}: the ${kind} icon has transparent pixels`); break; }
    }
  }));
}

/** The largest difference between two PNGs in the average of any 4 by 4 block, out of 255. */
function blockDiff(a, b) {
  const [p, q] = [a, b].map((x) => PNG.sync.read(x));
  if (p.width !== q.width || p.height !== q.height) return 255;
  let most = 0;
  for (let y = 0; y + 4 <= p.height; y += 4) for (let x = 0; x + 4 <= p.width; x += 4) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = ((y + j) * p.width + x + i) * 4 + c; sum += p.data[k] - q.data[k]; }
    most = Math.max(most, Math.abs(sum) / 16);
  }
  return most;
}
/** What the sheets are drawn from. Each sheet carries this, so one drawn from anything older is always replaced. */
const SOURCES = crypto.createHash('sha256').update(Buffer.concat(['lab.html', 'render.mjs', 'backdrops/portrait.jpg', 'backdrops/landscape.jpg'].map((f) => fs.readFileSync(path.join(here, f))))).digest('hex');
/** The PNG with SOURCES in a text chunk before its last chunk, IEND, which is always 12 bytes. */
function stamped(png) {
  const body = Buffer.from(`tEXtSources\0${SOURCES}`);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(body.length - 4, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]);
}
/** Chromium smooths text a little differently under load. A sheet from the same sources that differs only by that is left alone, so a second run changes no bytes. */
function writeSheet(file, png) {
  const old = fs.existsSync(file) && fs.readFileSync(file);
  if (!old || !old.includes(SOURCES) || blockDiff(old, png) > SMOOTHING) fs.writeFileSync(file, stamped(png));
}
/** A captioned sheet of element screenshots: [caption, lab state, selector]. */
async function sheet(file, title, columns, items, width = 1500) {
  if (typeof columns === 'number') columns = `repeat(${columns},1fr)`;
  const page = await open(1500);
  const cells = [];
  for (const [caption, state, selector] of items) {
    await page.evaluate((s) => { __phone.set(s); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, state);
    cells.push(`<figure><img src="data:image/png;base64,${(await page.locator(selector).screenshot()).toString('base64')}"><figcaption>${caption}</figcaption></figure>`);
  }
  const out = await browser.newPage({ viewport: { width, height: 200 } });
  await out.setContent(`<style>body{margin:0;padding:24px;background:#FFF4DA;color:#1E2430;font:600 19px system-ui}h1{margin:0 0 14px;font-size:28px}main{display:grid;grid-template-columns:${columns};gap:18px;align-items:start}figure{margin:0}img{width:100%;display:block}figcaption{padding-top:6px}</style><h1>${title}</h1><main>${cells.join('')}</main>`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeSheet(file, await out.screenshot({ fullPage: true }));
  await Promise.all([out.close(), page.close()]);
}
const frame = (w) => `.phone[data-w="${w}"]`;

async function write() {
  fs.mkdirSync(path.join(dir, 'renders'), { recursive: true });
  await lab.evaluate(() => __phone.reset()); // the check leaves the last candidate on the page
  const { json, text } = await lab.evaluate(() => ({ json: __phone.exportJSON(), text: __phone.text() }));
  for (const [k, p] of Object.entries(json.colours)) if (!role(p)) problems.push(`colours.${k}: look.json has no ${p}`);
  const pick = await lab.evaluate(() => __phone.CHOSEN);
  if (json.icon.name !== pick.icon || json.colours.theme !== pick.theme || json.colours.background !== pick.background || JSON.stringify(json.touch.portrait) !== JSON.stringify(await lab.evaluate(() => __phone.LAYOUTS[__phone.CHOSEN.layout].portrait))) problems.push('the values to write are not the picked ones');
  if (problems.length) return;
  fs.writeFileSync(path.join(dir, 'phone.json'), `${text}\n`);
  const { icon: i } = json;
  for (const [kind, file] of [['plain', i.svg], ['maskable', i.maskableSvg]]) fs.writeFileSync(path.join(dir, file), `${await lab.evaluate(([n, k]) => __phone.iconSvg(n, k), [i.name, kind])}\n`);
  await Promise.all([
    ...[['plain', 512, i.plain], ['maskable', 512, i.maskable], ['plain', 192, i.small.plain], ['maskable', 192, i.small.maskable], ['apple', 180, i.apple]].map(async ([kind, size, file]) => fs.writeFileSync(path.join(dir, file), await icon(i.name, kind, size))),
    sheet(path.join(dir, 'renders/splash.png'), 'Splash and status bar', 1, [['', {}, '#splash']], 900),
    ...[['portrait', 390], ['portrait', 360], ['landscape', 844], ['landscape', 780]].map(([o, w]) => sheet(path.join(dir, `renders/touch-${o}-${w}.png`), `Touch layout, ${o}, ${w} px wide`, o === 'portrait' ? 4 : 2, [['Walking', { state: 'walk' }, frame(w)], ['At a stop', { state: 'stop' }, frame(w)], ['Voting, aiming at a theme', { state: 'vote' }, frame(w)], ['A stop that opens later', { state: 'closed' }, frame(w)], ['Following, over time', { state: 'follow' }, frame(w)], ['At an action flag', { state: 'flag' }, frame(w)], ['On a rating stone', { state: 'stone' }, frame(w)], ['Holding the beach ball', { state: 'holding' }, frame(w)]], 1500)),
    sheet(path.join(dir, 'renders/open-island.png'), 'Board first', '390fr 844fr', [390, 844].map((w) => ['', { board: true, guides: false }, frame(w)]), 1300),
  ]);
}

const lab = await open(1280);
const { icons, layouts } = await ids(lab);
await Promise.all([check(icons, layouts), open(400)]);
if (!problems.length) await write();
await browser.close();
if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exit(1); }
console.log('ok');
