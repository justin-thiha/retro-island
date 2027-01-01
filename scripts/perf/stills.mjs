// Stills of one room on a frozen clock, to compare two builds pixel by pixel (issue 133).
// Run against the dev stack, once for each build, with the same room file:
//   node scripts/perf/stills.mjs <dir> <room.json>
// Plays a retro to Agree actions with authors revealed and saves the room to <room.json>, or
// comes back to the room saved there. Time stands still until the island has loaded, then moves in fixed
// ticks, and Math.random is seeded for each place that calls it (two builds need not call it in the same order), so one build gives the same picture every time.
//   node scripts/perf/stills.mjs --compare <dir> <dir>
// Prints, per still, how many pixels differ, by more than 8 levels, and the largest difference.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTE, PALETTE_NAMES } from './env.mjs';
import { bot, openRoom, playToSummit } from './retro.mjs';

const VIEWS = ['summit', 'summit-approach', 'ridge', 'stack', 'meadow', 'signs', 'fire', 'trail', 'island', 'horizon'];
/** Golden hour, when the summit is reached. */
const MINUTE = 55;
const TICKS = 120;

const launch = () => chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const args = process.argv.slice(2);
if (args[0] === '--compare') await compare(args[1], args[2]);
else await shoot(args[0], args[1]);
process.exit();

async function shoot(dir, roomFile) {
  mkdirSync(dir, { recursive: true });
  const browser = await launch();
  try {
    const viewport = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };
    if (!existsSync(roomFile)) {
      const ctx = await browser.newContext(viewport);
      const page = await ctx.newPage();
      const roomId = await openRoom(page);
      const colours = PALETTE.filter((c) => PALETTE_NAMES[c] !== 'coral');
      const bots = await Promise.all(Array.from({ length: 11 }, (_, i) => bot(roomId, i, colours[i])));
      await playToSummit(page, bots);
      await page.evaluate(() => window.__retro.dispatch({ type: 'authors/reveal' }));
      for (const b of bots) b.close();
      writeFileSync(roomFile, JSON.stringify({ url: page.url(), storage: await ctx.storageState() }));
      await ctx.close();
    }
    const { url, storage } = JSON.parse(readFileSync(roomFile, 'utf8'));
    for (const view of VIEWS) {
      const ctx = await browser.newContext({ ...viewport, storageState: storage });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        const seeds = new Map();
        Math.random = () => {
          const from = new Error().stack.split('\n')[2];
          const seed = ((seeds.get(from) ?? 1) * 16807) % 2147483647;
          seeds.set(from, seed);
          return seed / 2147483647;
        };
      });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
      const at = new URL(url);
      at.search = `?study=${view}&minute=${MINUTE}&quality=high`;
      await page.goto(at.toString(), { timeout: 60_000 });
      // The clock ticks only until the world mounts. The room's view and the models then arrive while it stands still, and
      // it ticks as often again for every build, so the clouds and the flames are where they were for the other one.
      const until = async (what, ready, between) => {
        for (const from = performance.now(); !(await page.evaluate(ready)); await between()) {
          if (performance.now() - from > 15_000) throw new Error(`${view}: no ${what}`);
        }
      };
      await until('world', () => Boolean(window.__world), async () => {
        await page.clock.runFor(16);
        await page.waitForTimeout(20);
      });
      await until('flags', () => window.__world().flags.length > 0, () => page.waitForTimeout(50));
      await page.waitForTimeout(1500);
      for (let i = 0; i < TICKS; i++) await page.clock.runFor(16);
      await page.addStyleTag({ content: 'body *:not(canvas) { visibility: hidden } canvas { visibility: visible }' });
      await page.screenshot({ path: join(dir, `${view}.png`) });
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}

async function compare(a, b) {
  const browser = await launch();
  const page = await browser.newPage();
  for (const name of readdirSync(a).filter((f) => f.endsWith('.png'))) {
    const [x, y] = [a, b].map((d) => `data:image/png;base64,${readFileSync(join(d, name)).toString('base64')}`);
    const { diff, ...row } = await page.evaluate(async ([x, y]) => {
      const pixels = async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        [c.width, c.height] = [img.width, img.height];
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { c, g, d: g.getImageData(0, 0, c.width, c.height) };
      };
      const [p, q] = [await pixels(x), await pixels(y)];
      let [differ, over8, most] = [0, 0, 0];
      for (let i = 0; i < p.d.data.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map((k) => Math.abs(p.d.data[i + k] - q.d.data[i + k])));
        if (d > 0) differ++;
        if (d > 8) over8++;
        most = Math.max(most, d);
        p.d.data.set(d > 8 ? [255, 0, 0, 255] : [...p.d.data.slice(i, i + 3)].map((v) => 160 + v * 0.3).concat(255), i);
      }
      p.g.putImageData(p.d, 0, 0);
      return { pixels: p.d.data.length / 4, differ, over8, most, diff: p.c.toDataURL('image/png') };
    }, [x, y]);
    mkdirSync(join(b, 'diff'), { recursive: true });
    writeFileSync(join(b, 'diff', name), Buffer.from(diff.split(',')[1], 'base64'));
    console.log(JSON.stringify({ still: name, ...row }));
  }
  await browser.close();
}
