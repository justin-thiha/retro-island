import { chromium } from 'playwright';
const variants = {
  swiftshader: { headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  metalHeadless: { headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] },
  metalHeaded: { headless: false, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] },
};
for (const [k, v] of Object.entries(variants)) {
  const b = await chromium.launch({ channel: 'chromium', ...v });
  const p = await b.newPage();
  await p.goto('about:blank');
  const r = await p.evaluate(() => {
    const c = document.createElement('canvas'); const gl = c.getContext('webgl2');
    if (!gl) return null;
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: gl.getParameter(d.UNMASKED_RENDERER_WEBGL), timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'), dpr: devicePixelRatio };
  });
  const fps = await p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
  console.log(k, JSON.stringify(r), 'rAF/s', fps);
  await b.close();
}
