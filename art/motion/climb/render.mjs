// Renders the candidate climbs from lab.html and measures them.
//   node art/motion/climb/render.mjs [style...]   one contact sheet per candidate, and measures.json
// Run from the repo root. The lab loads three.js r169 from jsDelivr, so this needs network access.
// Fails if a house or torso goes into the rock in any cycle.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, 'candidates');
fs.mkdirSync(out, { recursive: true });
// Use the real GPU where there is one (Metal on a Mac).
const gpu = process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal', '--enable-gpu'] : [];
const errors = [];

/** Rows of the sheet: label, move, camera, slope, and the seconds to freeze at (or a cycle to split evenly). */
const ROWS = [
  ['Up, one cycle, 80 degrees', 'climb', 'quarter', 80, 'cycle'],
  ['Up, from the game camera', 'climb', 'game', 80, 'cycle'],
  ['Up, from the side, 55 degrees', 'climb', 'side', 55, 'cycle'],
  ['Down', 'down', 'quarter', 80, 'cycle'],
  ['Left', 'left', 'quarter', 80, 'cycle'],
  ['Right', 'right', 'quarter', 80, 'cycle'],
  ['Ladder, 90 degrees', 'ladder', 'quarter', 90, 'cycle'],
  ['Grab from a walk', 'grabwalk', 'side', 80, [0.55, 0.68, 0.75, 0.8, 0.86, 1.2]],
  ['Grab from a jump', 'grabjump', 'side', 80, [0.15, 0.36, 0.43, 0.5, 0.56, 1]],
  ['Mantle', 'mantle', 'side', 80, [0.55, 0.75, 0.88, 0.98, 1.08, 1.3]],
  ['Let go', 'letgo', 'side', 80, [0.55, 0.7, 0.8, 0.95, 1.15, 1.4]],
  ['Tired', 'tired', 'quarter', 80, 'cycle'],
  ['Slip', 'slip', 'side', 80, [0.5, 0.75, 0.95, 1.13, 1.25, 1.35]],
];

await import('./climb.js');
const styles = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(globalThis.Climb.styles);

async function render(style) {
  const browser = await chromium.launch({ channel: 'chromium', args: gpu });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(dir, 'lab.html')).href);
  await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
  await page.addStyleTag({ content: '.hud,.rail,#names{display:none!important}.app{display:block!important;height:auto!important}.stage{width:300px;height:300px}' });
  const rows = [];
  for (const [label, move, cam, slope, times] of ROWS) {
    await page.evaluate((o) => window.__lab.set(o), { style, move, cam, slope });
    const period = times === 'cycle' ? await page.evaluate(([s, m]) => window.__lab.sweep(s, m, 1).period, [style, move]) : 0;
    const shots = [];
    for (const t of times === 'cycle' ? [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * period) : times) {
      await page.evaluate((x) => new Promise((r) => { window.__lab.at(x); requestAnimationFrame(() => requestAnimationFrame(r)); }), t);
      shots.push((await (await page.$('#view')).screenshot()).toString('base64'));
    }
    rows.push({ label, shots });
  }
  const measured = await page.evaluate((s) => Object.fromEntries(window.__lab.cycles.map((c) => [c, Object.fromEntries(Object.entries(window.__lab.sweep(s, c, 48)).map(([k, v]) => [k, +v.toFixed(3)]))])), style);
  for (const [c, m] of Object.entries(measured)) if (m.near < 0) errors.push(`${style} ${c}: ${m.near} m into the rock`);
  const sheet = await browser.newPage({ viewport: { width: 1200, height: 100 } });
  await sheet.setContent(`<style>body{margin:12px;font:600 18px system-ui;color:#1c2a2b;background:#eef3f1}div{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin:2px 0 10px}img{width:100%;display:block}</style>${rows.map((r) => `${r.label}<div>${r.shots.map((s) => `<img src="data:image/png;base64,${s}">`).join('')}</div>`).join('')}`);
  await sheet.screenshot({ path: path.join(out, `${style}.png`), fullPage: true });
  await sheet.close();
  console.log(style, JSON.stringify(measured));
  await browser.close();
  return [style, measured];
}

// One browser per candidate, so they render side by side.
const measures = Object.fromEntries(await Promise.all(styles.map(render)));
if (!process.argv[2]) fs.writeFileSync(path.join(out, 'measures.json'), `${JSON.stringify(measures, null, 2)}\n`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
