// Lever toggles read from the page URL (for example ?smap=512&sea=0), for a scratch build only. The levers
// a tier uses (dpr, aa, shadow, ink, smoke, tags, hz) are the app's own: perfOverrides in src/app/quality.ts.
// patch.mjs copies this into the scratch copy's src/. Never imported by the app.
import { Material } from 'three';

const q = new URLSearchParams(window.location.search);
const on = (k: string) => q.get(k) !== '0';
export const PF = {
  smap: q.has('smap') ? Number(q.get('smap')) : 2048,
  shadowEvery: q.has('shadowEvery') ? Number(q.get('shadowEvery')) : 1,
  horizon: on('horizon'),
  sea: on('sea'),
  clouds: on('clouds'),
  scatter: on('scatter'),
  remote: on('remote'),
  stations: on('stations'),
  count: q.get('count') === '1',
  aim: on('aim'),
};
(window as any).__PF = PF;

// three.js asks a material for its cache key once each time it re-resolves that material's program, which is
// the main-thread cost of sharing one material between mesh types. measure.mjs reads the count.
const cacheKey = Material.prototype.customProgramCacheKey;
Material.prototype.customProgramCacheKey = function () {
  const w = (window as any).__fw;
  if (w) w.resolves++;
  return cacheKey.call(this);
};
