// Rebuilds the reference renders from lab.html: node art/report/render.mjs [output folder]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(import.meta.dirname, '../..');
const out = process.argv[2] ?? import.meta.dirname;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium' });
const problems = [];
try {
  for (const [name, width, query] of [['report', 1200, ''], ['report-board', 760, ''], ['report-phone', 390, ''], ['report-empty', 1200, '?empty']]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/art/report/lab.html${query}`);
    await page.waitForSelector('[data-report]');
    await page.evaluate(() => document.fonts.ready);
    const spill = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (spill > 0) problems.push(`${name}: ${spill}px wider than the window`);
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
    if (name === 'report' && process.argv[2]) await page.pdf({ path: join(out, 'report.pdf'), format: 'A4', printBackground: true });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (problems.length) throw new Error(problems.join('\n'));
