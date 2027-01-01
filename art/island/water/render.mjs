// Renders the water lab's comparison shots into renders/. From the repo root: node art/island/water/render.mjs
// It serves the repo on a free local port (the lab fetches look.json and scene.json) and loads three.js from jsDelivr.
import { createServer } from 'node:http';
import { mkdirSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = fileURLToPath(new URL('./renders/', import.meta.url));
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.json': 'application/json', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = createServer((req, res) => {
  const file = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  readFile(file, (err, body) => (err ? res.writeHead(404).end() : res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const { port } = server.address();

const gpu = process.argv.includes('--gpu');
const browser = await chromium.launch({ args: gpu ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`http://127.0.0.1:${port}/art/island/water/lab.html`);
await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '.hud{display:none!important}' });
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, [id, v]);
async function shoot(file) { await page.waitForTimeout(1800); await (await page.$('.stage')).screenshot({ path: join(out, file) }); console.log(file); }

const views = ['beach', 'island', 'summit', 'swimFirst', 'swimOrbit', 'whirlpool', 'horizon'];
await click('#layout [data-v="options"]');
for (const v of views) { await page.evaluate((v) => window.__lab.setView(v), v); await shoot(`options-${v}.png`); }
await click('#layout [data-v="minutes"]');
for (const [i, s] of ['rim', 'wave', 'lace'].entries()) {
  await click(`#styles [data-i="${i + 1}"]`);
  for (const v of ['beach', 'summit']) { await page.evaluate((v) => window.__lab.setView(v), v); await shoot(`minutes-${s}-${v}.png`); }
}
await click('#layout [data-v="single"]');
await click('#styles [data-i="1"]');
for (const shadows of [true, false]) {
  await set('shadows', shadows);
  for (const mode of ['off', 'disc', 'vertex']) {
    await click(`#shade [data-v="${mode}"]`);
    for (const v of ['meadow', 'beach']) { await page.evaluate((v) => window.__lab.setView(v), v); await shoot(`shade-${mode}-${shadows ? 'shadows' : 'noshadows'}-${v}.png`); }
  }
}
await click('#shade [data-v="off"]');
await set('shadows', true);
await set('beam', true);
await set('minute', 60);
for (const v of ['summit', 'beach', 'island']) { await page.evaluate((v) => window.__lab.setView(v), v); await shoot(`beam-${v}.png`); }
console.log(await page.textContent('#stats'));
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
