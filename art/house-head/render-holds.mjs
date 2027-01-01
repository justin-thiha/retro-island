// Renders the holding poses from lab.html and measures them over whole motion loops.
// Usage, from the repo root: node art/house-head/render-holds.mjs [item ...]
// Renders every item, or only those named.
// Writes holds/<item>.png and holds/clearance.json. Fails if an item or its mitten touches the head,
// or if spec.json `hold` differs from the lab's HOLD.
// The lab loads three.js r169 from jsDelivr, so this needs network access.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, 'holds');
const STEPS = 24;
const ALL = ['card', 'plane', 'ball', 'flag'];
const ITEMS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const unknown = ITEMS.filter((i) => !ALL.includes(i));
if (unknown.length) { console.error(`no such item: ${unknown.join(', ')}`); process.exit(1); }
/** Shown at: standing, one stride (sin(7t) = 1, sin(12t) = 1), the top of the jump. */
const MOTIONS = { idle: 0.75, walk: Math.PI / 14, run: Math.PI / 24, jump: 0.63 };
const FRONT = [[-1.7, 1.35, 3.5], [-0.15, 0.62, 0]];
const JUMPING = FRONT.map(([x, y, z]) => [x, y + 0.7, z]);
const SIDE = [[-2.6, 0.75, 0.6], [0, 0.55, 0.1]];
const BEHIND = [[0, 2.1, -4], [-0.1, 0.55, 0]];
// The flag reaches higher than the toys, so it is framed from further off.
const FLAG_FRONT = [[-2.1, 1.7, 5], [-0.3, 0.85, 0]];
const FLAG_JUMPING = FLAG_FRONT.map(([x, y, z]) => [x, y + 0.7, z]);
const FLAG_SIDE = [[-5, 1.4, 1], [0, 0.85, 0]];
/** The holder's own view: the game's default distance and pitch, 7 m back at 0.3 rad. */
const FLAG_OWN = [[0, 2.9, -6.7], [-0.2, 0.85, 0]];
const FLAG_OWN_SIDE = [[5.4, 2.9, -4], [-0.2, 0.85, 0]];

fs.mkdirSync(out, { recursive: true });
const errors = [];

async function shoot(page, state, [eye, target]) {
  await page.evaluate(([s, e, t]) => { window.__lab.show(s); window.__lab.look(e, t); }, [state, eye, target]);
  // Two frames: the first draws the new pose, the second its damped camera.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  return (await (await page.$('#view')).screenshot()).toString('base64');
}

async function item(browser, hold) {
  const page = await browser.newPage({ viewport: { width: 760, height: 420 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(dir, 'lab.html')).href);
  await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
  await page.addStyleTag({ content: '.hud,.rail{display:none!important}.app{display:block!important}.stage{width:380px;height:360px}' });
  const spec = await page.evaluate(() => window.__lab.hold);
  const cells = [];
  const measured = {};
  for (const [anim, frozen] of Object.entries(MOTIONS)) {
    await page.evaluate((s) => window.__lab.show(s), { hold });
    const m = await page.evaluate(([a, n]) => window.__lab.sweep(a, n), [anim, STEPS]);
    measured[anim] = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => +x.toFixed(3)) : +v.toFixed(3)]));
    cells.push({ png: await shoot(page, { hold, anim, frozen }, hold === 'flag' ? (anim === 'jump' ? FLAG_JUMPING : FLAG_FRONT) : anim === 'jump' ? JUMPING : FRONT), text: `${anim === 'idle' ? 'stand' : anim}: ${Math.round(m.head * 1000)} mm from head` });
  }
  const stand = { hold, anim: 'idle', frozen: MOTIONS.idle };
  if (hold === 'flag') {
    cells.push({ png: await shoot(page, { ...stand, own: true }, FLAG_OWN), text: 'the holder, from behind' });
    cells.push({ png: await shoot(page, { ...stand, own: true }, FLAG_OWN_SIDE), text: 'the holder, from the left' });
    cells.push({ png: await shoot(page, stand, FLAG_SIDE), text: 'others, from its right' });
  } else {
    cells.push({ png: await shoot(page, stand, SIDE), text: 'stand, from its right' });
    cells.push({ png: await shoot(page, { hold, anim: 'walk', frozen: MOTIONS.walk }, BEHIND), text: 'walk, from behind' });
  }
  await page.close();
  return { spec, cells, measured };
}

async function sheet(browser, hold, { cells }) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 100 } });
  const cell = (c) => `<figure><img src="data:image/png;base64,${c.png}"><figcaption>${c.text}</figcaption></figure>`;
  await page.setContent(`<style>body{margin:16px;font:600 20px system-ui;color:#1c2a2b;background:#eef3f1}
    div{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}figure{margin:0}img{width:100%;display:block}figcaption{padding:4px 2px}</style>
    <div>${cells.map(cell).join('')}</div>`);
  await page.screenshot({ path: path.join(out, `${hold}.png`), fullPage: true });
  await page.close();
}

// One browser per item: pages of one browser share a process, so they would measure one at a time.
const rows = await Promise.all(ITEMS.map(async (hold) => {
  const browser = await chromium.launch({ channel: 'chromium' });
  const row = await item(browser, hold);
  await sheet(browser, hold, row);
  await browser.close();
  return row;
}));

const file = path.join(out, 'clearance.json');
const measured = { ...(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}), ...Object.fromEntries(ITEMS.map((hold, i) => [hold, rows[i].measured])) };
fs.writeFileSync(file, `${JSON.stringify(Object.fromEntries(ALL.filter((k) => measured[k]).map((k) => [k, measured[k]])), null, 2)}\n`);
rows.forEach(({ measured }, i) => {
  for (const [anim, m] of Object.entries(measured)) {
    if (m.head <= 0 || m.mittenToHead <= 0) errors.push(`${ITEMS[i]} ${anim}: item ${m.head} m, mitten ${m.mittenToHead} m from the head`);
  }
});
const { note, ...hold } = JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8')).hold ?? {};
if (!isDeepStrictEqual(hold, rows[0].spec)) errors.push('spec.json `hold` differs from HOLD in lab.html');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`rendered ${ITEMS.length} holding sheets`);
