// Patches a scratch copy (argv[2]) with URL-param lever toggles (perfFlags.ts) and forces the dev
// read hooks on in a production build. Never the working tree: stack.sh makes the copy.
import { copyFileSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO } from './env.mjs';
const root = process.argv[2] && resolve(process.argv[2]);
if (!root || root === REPO) throw new Error('usage: node scripts/perf/patch.mjs <scratch copy>, never the working tree');
const edit = (rel, pairs) => {
  const p = join(root, rel);
  let s = readFileSync(p, 'utf8');
  for (const [a, b] of pairs) {
    if (!s.includes(a)) throw new Error(`${rel}: missing ${a}`);
    s = s.replace(a, b);
  }
  writeFileSync(p, s);
};
copyFileSync(new URL('perfFlags.ts', import.meta.url), join(root, 'src/perfFlags.ts'));
edit('src/app/App.tsx', [
  ["import { Canvas } from '@react-three/fiber';", "import { Canvas } from '@react-three/fiber';\nimport { PF } from '../perfFlags';"],
  ['shadows="percentage"', "shadows={PF.shadow ? 'percentage' : false}\n        dpr={PF.dpr ?? [1, 2]}\n        gl={{ antialias: PF.aa }}"],
  ['gl.domElement.tabIndex = 0;', 'gl.domElement.tabIndex = 0;\n          (window as any).__gl = gl;'],
]);
edit('src/world/look/SkyAndLight.tsx', [
  ["import { noInk } from './InkHull';", "import { noInk } from './InkHull';\nimport { PF } from '../../perfFlags';"],
  ['        castShadow\n        shadow-mapSize={[2048, 2048]}', '        castShadow={PF.shadow}\n        shadow-mapSize={[PF.smap, PF.smap]}'],
]);
edit('src/world/look/InkHull.tsx', [
  ["import ", "import { PF } from '../../perfFlags';\nimport "],
  ['    gl.info.reset();\n    camera.layers.enable(NO_INK);', "    gl.info.reset();\n    frameNo.n++;\n    if (PF.shadowEvery > 1) { gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = frameNo.n % PF.shadowEvery === 0; }\n    camera.layers.enable(NO_INK);"],
  ['    if (import.meta.env.DEV) {\n      let meshes', '    if (PF.count) {\n      let meshes'],
  ['    scene.traverseVisible((o) => {\n      const mesh = o as Mesh;', '    if (PF.ink) scene.traverseVisible((o) => {\n      const mesh = o as Mesh;'],
  ['    gl.render(scene, camera);\n    for (const [mesh, m]', '    if (PF.ink) gl.render(scene, camera);\n    for (const [mesh, m]'],
  ['  const swapped = useMemo(() => [] as [Mesh, Material][], []);', '  const swapped = useMemo(() => [] as [Mesh, Material][], []);\n  const frameNo = useMemo(() => ({ n: 0 }), []);'],
]);
edit('src/world/ground/Terrain.tsx', [
  ["import { KitInstances, place } from '../look/KitInstances';", "import { KitInstances, place } from '../look/KitInstances';\nimport { PF } from '../../perfFlags';"],
  ['      <mesh name="horizon-islands"', '      {PF.horizon && <mesh name="horizon-islands"'],
  ['receiveShadow onUpdate={noInk} />\n      <mesh geometry={horizon.ink} onUpdate={inkOnly} />', 'receiveShadow onUpdate={noInk} />}\n      {PF.horizon && <mesh geometry={horizon.ink} onUpdate={inkOnly} />}'],
  ['      <mesh rotation-x={-Math.PI / 2} geometry={sea}', '      {PF.sea && <mesh rotation-x={-Math.PI / 2} geometry={sea}'],
  ["opacity: LOOK.sea.opacity })} receiveShadow onUpdate={noInk} />", "opacity: LOOK.sea.opacity })} receiveShadow onUpdate={noInk} />}"],
  ['        <Scatter island={island} />', '        {PF.scatter && <Scatter island={island} />}'],
  ['      <Clouds clouds={island.clouds} />', '      {PF.clouds && <Clouds clouds={island.clouds} />}'],
]);
edit('src/world/World.tsx', [
  ["import { InkHull } from './look/InkHull';", "import { InkHull } from './look/InkHull';\nimport { PF } from '../perfFlags';"],
  ['      <RemotePlayers room={room} ground={ground} />', '      {PF.remote && <RemotePlayers room={room} ground={ground} />}'],
  ['      {view && (\n        <>\n          {STATIONS', '      {view && PF.stations && (\n        <>\n          {STATIONS'],
]);
// Every remaining DEV gate is an effect-installed read hook; force them on for a production build.
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let n = 0;
for (const p of walk(join(root, 'src')).filter((p) => /\.tsx?$/.test(p) && !p.includes('.test.'))) {
  const s = readFileSync(p, 'utf8');
  if (s.includes('import.meta.env.DEV')) { writeFileSync(p, s.replaceAll('import.meta.env.DEV', 'true')); n++; }
}
console.log('patched; DEV gates forced in', n, 'files');
