// Lever toggles read from the page URL (for example ?shadow=0&dpr=1), for a scratch build only:
// patch.mjs copies this into the scratch copy's src/. Never imported by the app.
const q = new URLSearchParams(window.location.search);
const on = (k: string) => q.get(k) !== '0';
export const PF = {
  dpr: q.has('dpr') ? Number(q.get('dpr')) : undefined,
  aa: on('aa'),
  shadow: on('shadow'),
  smap: q.has('smap') ? Number(q.get('smap')) : 2048,
  shadowEvery: q.has('shadowEvery') ? Number(q.get('shadowEvery')) : 1,
  ink: on('ink'),
  horizon: on('horizon'),
  sea: on('sea'),
  clouds: on('clouds'),
  scatter: on('scatter'),
  remote: on('remote'),
  stations: on('stations'),
  count: q.get('count') === '1',
  cull: q.get('cull') === '1',
  tags: on('tags'),
  smoke: on('smoke'),
  aim: on('aim'),
};
(window as any).__PF = PF;
