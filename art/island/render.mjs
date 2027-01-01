// Re-renders the island references from lab.html with the look in look.json.
// Usage, from the repo root: node art/island/render.mjs, or with `outcomes` for only the summit's flags, drafts and lanterns (T90, T93).
// The lab loads three.js r169 from jsDelivr, so this needs network access.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const look = JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8'));
fs.mkdirSync(path.join(dir, 'stations'), { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1960, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL(path.join(dir, 'lab.html')).href);
await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
await page.evaluate((L) => window.__lab.setLook(L), {
  version: look.version, name: look.name, palette: look.palette, shading: look.shading, outline: look.outline, sky: look.sky,
});
await page.addStyleTag({ content: '.hud{display:none!important}' });

async function shoot(view, minute, file) {
  await page.evaluate(([v, m]) => { window.__lab.setView(v); if (m != null) window.__lab.setMinute(m); }, [view, minute]);
  await page.waitForTimeout(2500);
  await (await page.$('#view')).screenshot({ path: path.join(dir, file) });
}
const wider = Object.entries(look.stations.meadow.references);
const only = process.argv[2] === 'outcomes';
if (!only) {
  await shoot('island', null, look.references.island);
  await shoot('trail', 15, look.references.trail);
  await shoot('throwables', null, look.references.throwables);
  for (const [id, s] of Object.entries(look.stations)) await shoot(id, null, s.reference);
  for (const [count, file] of wider) {
    await page.evaluate((n) => window.__lab.setColumns(n), Number(count));
    await shoot('meadow', null, file);
  }
  await page.evaluate(() => window.__lab.setColumns(3));
  for (const [i, m] of [0, 30, 60].entries()) await shoot('trail', m, look.references.sky[i]);
}
// The summit with a usual number of outcomes, then with the most a retro is designed for.
const outcomes = look.stations.summit.references;
for (const [file, pick] of [[outcomes.outcomes, { flags: 5, insights: 3 }], [outcomes.full, { flags: 16, insights: 24 }], [outcomes.drafts, { flags: 6, drafts: 3, insights: 2 }]]) {
  await page.evaluate((p) => window.__lab.setOutcomes({ drafts: 0, ...p }), pick);
  await shoot('outcomes', null, file);
}

await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('rendered', 3 + (only ? 0 : 6 + Object.keys(look.stations).length + wider.length), 'images');
