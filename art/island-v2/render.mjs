// Renders the island v2 images from lab.html.
//   node art/island-v2/render.mjs --candidates   one contact sheet per candidate look, for the pick
//   node art/island-v2/render.mjs                the hand-off references, from the chosen look in look.json
// Run from the repo root. The lab loads three.js r169 from jsDelivr, so this needs network access.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const candidates = process.argv.includes('--candidates');
// Use the real GPU where there is one (Metal on a Mac): software GL takes minutes per frame on this terrain.
const gpu = process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal', '--enable-gpu'] : [];
const browser = await chromium.launch({ args: gpu });
const page = await browser.newPage({ viewport: { width: 1960, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL(path.join(dir, 'lab.html')).href);
await page.waitForFunction(() => window.__lab, null, { timeout: 90000 });
await page.addStyleTag({ content: '.hud{display:none!important}' });

async function shot(view, minute) {
  await page.evaluate(([v, m]) => { window.__lab.setView(v); if (m != null) window.__lab.setMinute(m); }, [view, minute]);
  await page.waitForTimeout(1200);
  return (await page.$('#view')).screenshot({ timeout: 120000 });
}

if (candidates) {
  // Six views per candidate on one sheet, labelled, so the four can be compared side by side.
  const views = [['island', null, 'Whole island'], ['trail', 15, 'Trail from the signposts'], ['bridge', 25, 'Rope bridge and falls'], ['switchbacks', 50, 'Switchbacks to the spire'], ['meadow', null, 'Monoliths'], ['summit', null, 'Summit']];
  const out = path.join(dir, 'candidates');
  fs.mkdirSync(out, { recursive: true });
  const ids = await page.evaluate(() => window.__lab.directions);
  for (const id of ids) {
    await page.evaluate((d) => window.__lab.useDirection(d), id);
    const name = await page.evaluate(() => window.__lab.getLook().name);
    const tiles = [];
    for (const [v, m, label] of views) tiles.push({ label, src: 'data:image/png;base64,' + (await shot(v, m)).toString('base64') });
    const sheet = await browser.newPage({ viewport: { width: 1800, height: 660 } });
    await sheet.setContent(`<body style="margin:0;background:#111;font:600 20px system-ui;color:#fff">
      <div style="padding:12px 16px">${name}</div>
      <div style="display:grid;grid-template-columns:repeat(3,600px);gap:0">${tiles.map((t) => `<figure style="margin:0;position:relative"><img src="${t.src}" style="width:600px;height:306px;object-fit:cover;display:block"><figcaption style="position:absolute;left:8px;bottom:8px;font-size:14px;background:#0009;padding:2px 8px;border-radius:6px">${t.label}</figcaption></figure>`).join('')}</div></body>`);
    await sheet.screenshot({ path: path.join(out, `${id}.png`), fullPage: true, timeout: 120000 });
    await sheet.close();
    console.log('sheet', id);
  }
} else {
  const lookPath = path.join(dir, 'look.json');
  if (!fs.existsSync(lookPath)) { console.error('No look.json yet: pick a look in lab.html first, or run with --candidates.'); process.exit(1); }
  const look = JSON.parse(fs.readFileSync(lookPath, 'utf8'));
  await page.evaluate((L) => window.__lab.setLook(L), { version: look.version, name: look.name, from: look.from, palette: look.palette, shading: look.shading, outline: look.outline, sky: look.sky });
  // The renders must show the look the lab holds, so stop if a value in look.json has drifted from it.
  const drift = await page.evaluate((L) => {
    const shown = window.__lab.getLook(); window.__lab.useDirection(L.from); const lab = window.__lab.getLook(); window.__lab.setLook(shown);
    return ['palette', 'shading', 'outline', 'sky'].flatMap((part) => Object.keys(lab[part]).filter((k) => JSON.stringify(lab[part][k]) !== JSON.stringify(L[part][k])).map((k) => `${part}.${k}`));
  }, look);
  if (drift.length) { console.error(`look.json differs from the lab: ${drift.join(', ')}`); process.exit(1); }
  for (const sub of ['stations', 'set-pieces']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const save = async (file, buf) => fs.writeFileSync(path.join(dir, file), buf);
  await save(look.references.island, await shot('island', null));
  await save(look.references.trail, await shot('trail', 15));
  for (const [i, m] of [0, 30, 60].entries()) await save(look.references.sky[i], await shot('trail', m));
  for (const [id, s] of Object.entries(look.stations)) await save(s.reference, await shot(id, null));
  for (const [id, s] of Object.entries(look.setPieces)) await save(s.reference, await shot(id, s.studyMinute));
}

await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
