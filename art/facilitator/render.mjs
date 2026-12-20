// Re-renders the facilitator references from lab.html.
// Usage, from the repo root: node art/facilitator/render.mjs
// The lab loads its fonts from Google Fonts, so this needs network access for the final type.
//
// Before rendering it checks that spec.json and the SPEC block inlined in lab.html are
// deep-equal, and that no string in spec.json holds a long or medium dash. It then fails on
// any page or console error, on a command bar wider than 1180 px, and on a panel whose
// content is clipped.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, 'reference');
const BUDGET = 15 * 1024 * 1024;
const BAR_MAX = 1180;

function fail(msg) { console.error(msg); process.exit(1); }

function diff(a, b, at, acc) {
  const obj = x => x !== null && typeof x === 'object';
  if (obj(a) && obj(b) && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], `${at}.${k}`, acc);
  } else if (!Object.is(a, b)) acc.push(at);
  return acc;
}
function strings(x, at, acc) {
  if (typeof x === 'string') acc.push([at, x]);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) strings(v, `${at}.${k}`, acc);
  return acc;
}

const spec = JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8'));
const html = fs.readFileSync(path.join(dir, 'lab.html'), 'utf8');
const block = html.match(/\/\* SPEC:BEGIN \*\/\s*const SPEC = ([\s\S]*?);\s*\/\* SPEC:END \*\//);
if (!block) fail('lab.html has no SPEC:BEGIN / SPEC:END block holding `const SPEC = {...};`');
let inLab;
try { inLab = JSON.parse(block[1]); } catch (e) { fail(`the SPEC block in lab.html is not JSON: ${e.message}`); }
const drift = diff(spec, inLab, 'spec', []);
if (drift.length) fail(`spec.json and the SPEC block in lab.html differ at:\n  ${drift.join('\n  ')}`);
const dashed = strings(spec, 'spec', []).filter(([, s]) => /[\u2013\u2014]/.test(s));
if (dashed.length) fail(`spec.json has a long or medium dash at:\n  ${dashed.map(([k]) => k).join('\n  ')}`);

// Single frames are the 1280x800 stage; the pair adds both tabs side by side with captions.
const RENDER_CSS = `
  body { background: #e9e4d6 }
  .top, .bar, .notes { display: none !important }
  .frames { margin: 0 !important; padding: 16px; display: inline-grid !important; gap: 16px }
  .frames.two { grid-template-columns: 1280px 1280px !important }
  .frame { width: 1280px !important; height: 800px !important; aspect-ratio: auto !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important }
  .btn { transition: none !important }`;

const slug = (t) => t.toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function openLab(scale) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2700, height: 1000 }, deviceScaleFactor: scale, colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console error: ${m.text()}`); });
  await page.goto(pathToFileURL(path.join(dir, 'lab.html')).href);
  await page.waitForFunction(() => window.__lab, null, { timeout: 30000 });
  await page.evaluate(() => window.__lab.ready);
  await page.addStyleTag({ content: RENDER_CSS });
  return { browser, page, errors };
}

// Every image the hand-off holds, read from the lab's own lists so a new phase, state or confirm is picked up.
async function listJobs() {
  const { browser, page, errors } = await openLab(1);
  const lab = await page.evaluate(() => ({ phases: window.__lab.phases, states: window.__lab.states, confirms: window.__lab.confirms, setupSteps: window.__lab.setupSteps }));
  await browser.close();
  if (errors.length) fail(errors.join('\n'));
  const jobs = [];
  for (const phase of lab.phases.filter((p) => p !== 'setup')) {
    for (const st of lab.states[phase]) {
      const base = { phase, state: st, confirm: null };
      jobs.push({ group: 'bar', file: `bar/${phase}-${st}.png`, state: { ...base, view: 'B', drawer: false } });
      jobs.push({ group: 'drawer', file: `drawer/${phase}-${st}.png`, state: { ...base, view: 'B', drawer: true } });
      jobs.push({ group: 'console', file: `console/${phase}-${st}.png`, state: { ...base, view: 'C', drawer: false } });
      jobs.push({ group: 'together', file: `together/${phase}-${st}.png`, state: { ...base, view: 'BC', drawer: false } });
    }
  }
  for (const [name, at] of Object.entries(lab.confirms)) {
    jobs.push({ group: 'confirm', file: `confirm/${name}.png`, state: { view: 'B', phase: at.phase, state: at.state, drawer: false, confirm: name } });
  }
  for (const [i, title] of lab.setupSteps.entries()) {
    jobs.push({ group: 'setup', file: `setup/${i + 1}-${slug(title)}.png`, state: { view: 'B', phase: 'setup', setupStep: i, confirm: null } });
  }
  return jobs;
}

// Renders jobs at one device scale; returns bytes written per job.
async function render(jobs, scale) {
  const { browser, page, errors } = await openLab(scale);
  for (const job of jobs) {
    await page.evaluate((s) => window.__lab.set(s), job.state);
    const problems = await page.evaluate((max) => {
      const p = [];
      const cmd = document.querySelector('#stage1 .cmd');
      if (cmd && cmd.offsetWidth > max) p.push(`command bar is ${cmd.offsetWidth} px wide, over ${max}`);
      for (const el of document.querySelectorAll('.stage .cpane, .stage .drawer, .stage .rail .now, .stage .confirm, .stage .cmd')) {
        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) p.push(`${el.className} is clipped`);
      }
      for (const el of document.querySelectorAll('.stage .dock')) if (el.offsetTop < 120) p.push('the dock reaches into the HUD');
      return p;
    }, BAR_MAX);
    if (problems.length) errors.push(`${job.file}: ${problems.join('; ')}`);
    const target = job.state.view === 'BC' && job.state.phase !== 'setup' ? '#frames' : '#frame1';
    const dest = path.join(out, job.file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    await (await page.$(target)).screenshot({ path: dest });
    job.bytes = fs.statSync(dest).size;
  }
  await browser.close();
  if (errors.length) fail(errors.join('\n'));
}
const total = (jobs) => jobs.reduce((n, j) => n + j.bytes, 0);
const mb = (b) => `${(b / 2 ** 20).toFixed(1)} MB`;

// Single frames render at full size so the 12 px irreversible lines stay readable. Over budget,
// the side-by-side pairs shrink first (their halves exist at full size in bar/ and console/),
// and only then everything.
fs.rmSync(out, { recursive: true, force: true });
const jobs = await listJobs();
const pairs = jobs.filter((j) => j.group === 'together'), singles = jobs.filter((j) => j.group !== 'together');
const scales = { singles: 1, pairs: 1 };
await render(jobs, 1);
if (total(jobs) > BUDGET) {
  const room = BUDGET * 0.95 - total(singles);
  if (room > 0) {
    scales.pairs = Math.max(0.5, Math.floor(Math.sqrt(room / total(pairs)) * 100) / 100);
    await render(pairs, scales.pairs);
  }
  for (let tries = 0; total(jobs) > BUDGET && tries < 4; tries++) {
    const k = Math.sqrt((BUDGET * 0.9) / total(jobs));
    scales.singles = Math.floor(scales.singles * k * 100) / 100;
    scales.pairs = Math.floor(scales.pairs * k * 100) / 100;
    await render(singles, scales.singles);
    await render(pairs, scales.pairs);
  }
  if (total(jobs) > BUDGET) fail(`still ${mb(total(jobs))} after scaling down`);
}
console.log(`rendered ${jobs.length} images, ${mb(total(jobs))}; single frames at scale ${scales.singles}, pairs at scale ${scales.pairs}`);
