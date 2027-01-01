// Island v2 layout (T104): the heightfield, the six stops, the winding trail, the river and
// the set pieces. Plain script with no imports, so lab.html loads it over file:// and
// check.mjs runs it in node. T106 ports this to src/world/ground/. Metres, x east, z south.
(function (root) {
  "use strict";

  const STOP_ORDER = ["fire", "signs", "meadow", "stack", "ridge", "summit"];
  const STOPS = {
    fire: { x: -170, z: 150, r: 12 },
    signs: { x: -118, z: 92, r: 10 },
    meadow: { x: -42, z: 66, r: 24 },
    stack: { x: 48, z: 62, r: 13 },
    ridge: { x: 96, z: -50, r: 13 },
    summit: { x: 140, z: -118, r: 9 },
  };

  // The trail's control points. A `stop` key pins the point to that stop's flattened ground;
  // `kind` marks the span that starts at that point: "bridge" or "tunnel" (not carved into
  // the terrain, straight in height between its ends). Switchbacks are drawn by hand.
  const TRAIL_POINTS = [
    { x: -170, z: 150, stop: "fire" },
    { x: -156, z: 160 },
    { x: -140, z: 150 },
    { x: -146, z: 128 },
    { x: -134, z: 108 },
    { x: -118, z: 92, stop: "signs" },
    { x: -98, z: 98 },
    { x: -92, z: 78 },
    { x: -108, z: 62 },
    { x: -92, z: 46 },
    { x: -70, z: 52 },
    { x: -62, z: 72 },
    { x: -42, z: 66, stop: "meadow" },
    { x: -24, z: 80 },
    { x: -10, z: 70, kind: "bridge" },
    { x: 22, z: 64 },
    { x: 34, z: 76 },
    { x: 48, z: 62, stop: "stack" },
    { x: 66, z: 70 },
    { x: 80, z: 54 },
    { x: 72, z: 30, kind: "tunnel" },
    { x: 75, z: -5 },
    { x: 58, z: -24 },
    { x: 46, z: -42 },
    { x: 66, z: -36 },
    { x: 84, z: -28 },
    { x: 104, z: -34 },
    { x: 124, z: -40 },
    { x: 128, z: -58 },
    { x: 112, z: -62 },
    { x: 96, z: -50, stop: "ridge" },
    { x: 84, z: -64 },
    { x: 100, z: -80, arch: true },
    { x: 118, z: -86 },
    { x: 116, z: -104 },
    { x: 104, z: -116 },
    { x: 112, z: -134 },
    { x: 132, z: -142 },
    { x: 154, z: -136 },
    { x: 162, z: -116 },
    { x: 156, z: -98 },
    { x: 138, z: -96 },
    { x: 122, z: -100 },
    { x: 124, z: -116 },
    { x: 146, z: -128 },
    { x: 152, z: -112 },
    { x: 134, z: -108 },
    { x: 140, z: -118, stop: "summit" },
  ];

  // The river runs off the massif, drops over the falls and cuts the gorge the rope bridge spans.
  // `bed` is the river bed height at that point; the falls are the step between two points.
  // Above the falls the bed is cut below the lower bank, so the hillside holds the water.
  const RIVER = [
    { x: 30, z: -46, bed: 27.4 },
    { x: 28, z: -20, bed: 26 },
    { x: 22, z: 6, bed: 21.8 },
    { x: 18, z: 14, bed: 9, falls: true },
    { x: 8, z: 40, bed: 5 },
    { x: 6, z: 66, bed: 2.6 },
    { x: 2, z: 104, bed: 1.2 },
    { x: -8, z: 160, bed: 0.4 },
    { x: -20, z: 250, bed: -2 },
  ];

  const LIGHTHOUSE = { x: -214, z: 46, r: 5, height: 26, ground: 3 };
  const LIGHTHOUSE_SPUR = [{ x: -134, z: 108 }, { x: -160, z: 96 }, { x: -186, z: 70 }, { x: -206, z: 52 }];

  // ---------- small helpers ----------
  function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function mulberry32(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function gauss(x, z, cx, cz, s) { return Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s)); }
  // Distance from p to segment ab, and the parameter along it.
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
    return { d: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t };
  }
  // Centripetal Catmull-Rom through points, sampled every `step` metres along its length.
  function spline(points, step) {
    const P = [points[0], ...points, points[points.length - 1]];
    const dense = [];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const n = 24;
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        dense.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z), seg: i - 1 });
      }
    }
    const last = points[points.length - 1];
    dense.push({ x: last.x, z: last.z, seg: points.length - 2 });
    // Resample evenly by arc length.
    const out = [{ ...dense[0], s: 0 }];
    let acc = 0, want = step;
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1], b = dense[i], d = Math.hypot(b.x - a.x, b.z - a.z);
      while (acc + d >= want) {
        const t = (want - acc) / d;
        out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, seg: a.seg, s: want });
        want += step;
      }
      acc += d;
    }
    out.push({ x: last.x, z: last.z, seg: points.length - 2, s: acc });
    return out;
  }

  // ---------- the raw land ----------
  function coastRadius(x, z) {
    const a = Math.atan2(z, x);
    return 222 + Math.sin(a * 3 + 0.7) * 14 + Math.sin(a * 7 - 1.1) * 7 + Math.sin(a * 13 + 2) * 3;
  }
  function landHeight(x, z) {
    const r = Math.hypot(x, z), R = coastRadius(x, z);
    const island = 1 - smoothstep(R - 34, R + 12, r);
    const noise = Math.sin(x * 0.036 + 1.3) * Math.cos(z * 0.032) * 3.2 + Math.sin(x * 0.084 + z * 0.068) * 1.2 + Math.sin(x * 0.2 - z * 0.17) * 0.35;
    const hills = 16 * gauss(x, z, -60, 40, 55) + 10 * gauss(x, z, -130, 20, 40) + 14 * gauss(x, z, 52, 62, 26) + 9 * gauss(x, z, 6, 62, 26);
    const massif = 62 * gauss(x, z, 100, -70, 60) + 10 * gauss(x, z, 150, -40, 30);
    const spire = 84 * gauss(x, z, 140, -118, 17) + 16 * gauss(x, z, 152, -128, 8);
    // The wall the tunnel goes through: a long ridge across the way from the stack to the massif.
    const along = smoothstep(30, 52, x) * (1 - smoothstep(150, 180, x));
    // Its crest is broken into crags, so it reads as rock rather than one smooth hump.
    const crag = 1 + 0.28 * Math.sin(x * 0.21) + 0.16 * Math.sin(x * 0.53 + 1.7);
    const wall = 32 * crag * Math.exp(-((z - 12 - Math.sin(x * 0.07) * 3) ** 2) / (2 * 10 * 10)) * along;
    // The lighthouse headland.
    const head = 9 * gauss(x, z, -212, 46, 16);
    // The NE flank drops to the sea in cliffs.
    return island * (4 + noise + hills + massif + spire + wall + head) - 2.4 + (1 - island) * -6;
  }

  // ---------- stops, trail profile, carve ----------
  const STOP_H = {};
  for (const id of STOP_ORDER) STOP_H[id] = landHeight(STOPS[id].x, STOPS[id].z);
  STOP_H.fire = Math.max(STOP_H.fire, 1.4);
  function stopFlatten(x, z, h) {
    for (const id of STOP_ORDER) {
      const s = STOPS[id], w = 1 - smoothstep(s.r * 0.7, s.r * 1.6, Math.hypot(x - s.x, z - s.z));
      if (w > 0) h += (STOP_H[id] - h) * w;
    }
    return h;
  }

  const TRAIL_STEP = 1;
  const trail = spline(TRAIL_POINTS, TRAIL_STEP);
  // Each sample's kind: the kind of the control span it lies in.
  for (const p of trail) p.kind = TRAIL_POINTS[p.seg].kind || "path";
  const MAX_GRADE = 0.24;

  // Height profile along the trail: the land smoothed, pinned at stops, held under MAX_GRADE.
  {
    const raw = trail.map((p) => stopFlatten(p.x, p.z, landHeight(p.x, p.z)));
    const win = 14;
    let h = raw.map((_, i) => { let a = 0, n = 0; for (let k = -win; k <= win; k++) { const j = i + k; if (j >= 0 && j < raw.length) { a += raw[j]; n++; } } return a / n; });
    // Pins: stops, and a gentle floor above the sea.
    const pin = new Map();
    TRAIL_POINTS.forEach((cp, ci) => {
      if (!cp.stop) return;
      let best = 0, bd = 1e9; trail.forEach((p, i) => { const d = Math.hypot(p.x - cp.x, p.z - cp.z); if (d < bd) { bd = d; best = i; } });
      pin.set(best, STOP_H[cp.stop]);
    });
    // Bridge and tunnel spans: straight between their ends.
    const spans = [];
    let i0 = -1;
    trail.forEach((p, i) => { const sp = p.kind !== "path"; if (sp && i0 < 0) i0 = i; if ((!sp || i === trail.length - 1) && i0 >= 0) { spans.push([Math.max(0, i0 - 1), i]); i0 = -1; } });
    // Every pin bounds the whole profile: no sample can be further from a pin's height than
    // MAX_GRADE times its distance along the trail. Clamping into that band keeps the pins
    // reachable; the grade passes then never move a pinned sample.
    const g = MAX_GRADE * 0.96;
    for (let i = 0; i < h.length; i++) {
      let lo = 1.2, hi = Infinity;
      for (const [j, v] of pin) { const d = Math.abs(i - j) * TRAIL_STEP; lo = Math.max(lo, v - g * d); hi = Math.min(hi, v + g * d); }
      h[i] = Math.min(Math.max(h[i], lo), hi);
    }
    for (let it = 0; it < 40; it++) {
      for (const [a, b] of spans) for (let i = a + 1; i < b; i++) h[i] = h[a] + (h[b] - h[a]) * ((i - a) / (b - a));
      for (let i = 1; i < h.length; i++) if (!pin.has(i)) h[i] = Math.min(Math.max(h[i], h[i - 1] - g), h[i - 1] + g);
      for (let i = h.length - 2; i >= 0; i--) if (!pin.has(i)) h[i] = Math.min(Math.max(h[i], h[i + 1] - g), h[i + 1] + g);
    }
    trail.forEach((p, i) => { p.y = h[i]; });
  }

  // Spatial hash of trail samples for nearest lookups.
  const CELL = 12;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  trail.forEach((p, i) => { const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  function nearestTrail(x, z, reach = 1) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = -1, bd = Infinity;
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
      const list = grid.get(key(cx + dx, cz + dz)); if (!list) continue;
      for (const i of list) { const p = trail[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    return best < 0 ? null : { i: best, d: Math.sqrt(bd), p: trail[best] };
  }

  const river = spline(RIVER.map((p) => ({ x: p.x, z: p.z })), 1);
  {
    // Bed height by arc length, linear between control points except across the falls.
    const cs = [0]; for (let i = 1; i < RIVER.length; i++) cs.push(cs[i - 1] + Math.hypot(RIVER[i].x - RIVER[i - 1].x, RIVER[i].z - RIVER[i - 1].z));
    const total = river[river.length - 1].s, scale = total / cs[cs.length - 1];
    for (const p of river) {
      const s = p.s / scale; let i = 1; while (i < cs.length - 1 && cs[i] < s) i++;
      const t = Math.min(1, Math.max(0, (s - cs[i - 1]) / (cs[i] - cs[i - 1])));
      const k = RIVER[i].falls ? smoothstep(0.42, 0.58, t) : t;
      p.bed = RIVER[i - 1].bed + (RIVER[i].bed - RIVER[i - 1].bed) * k;
      p.width = 3.2 + 4 * smoothstep(60, 280, p.s);
    }
  }
  // The nearest point on the river's line itself, not its nearest sample: measuring to samples
  // scallops the gorge walls and the waterline.
  function nearestRiver(x, z) {
    let at = 0, bd = Infinity;
    for (let i = 0; i < river.length; i += 2) { const p = river[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; at = i; } }
    let best = { d: Infinity };
    for (let i = Math.max(1, at - 1); i <= Math.min(river.length - 1, at + 2); i++) {
      const a = river[i - 1], b = river[i], { d, t } = segDist(x, z, a.x, a.z, b.x, b.z);
      if (d < best.d) best = { d, p: { bed: a.bed + (b.bed - a.bed) * t, width: a.width + (b.width - a.width) * t } };
    }
    return best;
  }

  const CHANNEL_DEPTH = 3.6;
  const TRAIL_HALF = 2.6, TRAIL_BLEND = 9;
  const STOP_PAD = 5;
  // Trail height the ground is carved to: every nearby stretch of trail pulls on it, the closest by far
  // the hardest. So a face climbs from one bench to the next, instead of jumping where the nearest leg
  // changes, which drew one flat vertical sheet.
  function carveHeight(x, z, n) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    // Buttresses and gullies: along its length the face leans toward its upper or its lower bench.
    const lean = (Math.sin(x * 0.62 + z * 0.35) + Math.sin(z * 0.71 - x * 0.27 + 1.9)) * 0.05;
    let sum = 0, total = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of grid.get(key(cx + dx, cz + dz)) || []) {
      const p = trail[j]; if (p.kind !== "path") continue;
      const w = Math.exp(lean * (p.y - n.p.y)) / ((p.x - x) ** 2 + (p.z - z) ** 2 + 0.1) ** 3;
      sum += p.y * w; total += w;
    }
    let h = sum / total;
    // A stop's own ground stays flat where a face would start inside it.
    const beside = smoothstep(TRAIL_HALF, TRAIL_HALF + 2, n.d);
    for (const id of STOP_ORDER) {
      const pad = 1 - smoothstep(STOP_PAD, STOP_PAD + 3, Math.hypot(x - STOPS[id].x, z - STOPS[id].z));
      if (pad > 0) h += (STOP_H[id] - h) * pad * beside;
    }
    return h;
  }
  function heightAt(x, z) {
    let h = stopFlatten(x, z, landHeight(x, z));
    // The river cuts its channel and gorge walls, whatever the trail does above it.
    const rv = nearestRiver(x, z);
    if (rv.d < 60) {
      // The bank runs on under the water at the same slope, so the waterline is not where it bends.
      const wall = Math.max(rv.p.bed - CHANNEL_DEPTH, rv.p.bed - 1.2 + (rv.d - rv.p.width) * 2.6) + Math.max(0, rv.d - rv.p.width - 8) * 1.2;
      if (wall < h) h = wall;
    }
    // The lighthouse spur is a level shelf onto the headland, under the trail's own carve.
    for (let i = 1; i < LIGHTHOUSE_SPUR.length; i++) {
      const a = LIGHTHOUSE_SPUR[i - 1], b = LIGHTHOUSE_SPUR[i], sd = segDist(x, z, a.x, a.z, b.x, b.z);
      if (sd.d < 7) { const w = 1 - smoothstep(2, 7, sd.d); const target = landHeight(a.x + (b.x - a.x) * sd.t, a.z + (b.z - a.z) * sd.t); h += (Math.max(target, 2) - h) * w * 0.7; }
    }
    // Level ground on the headland for the lighthouse to stand on, clear of the sea.
    const pad = 1 - smoothstep(LIGHTHOUSE.r + 1.5, LIGHTHOUSE.r + 8, Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z));
    if (pad > 0) h += (LIGHTHOUSE.ground - h) * pad;
    const n = nearestTrail(x, z);
    if (n && n.p.kind === "path") {
      const w = 1 - smoothstep(TRAIL_HALF, TRAIL_BLEND, n.d);
      if (w > 0) h += (carveHeight(x, z, n) - h) * w;
    }
    return h;
  }
  const isWater = (x, z) => heightAt(x, z) < 0;
  function waterAt(x, z) {
    const rv = nearestRiver(x, z);
    return rv.d < rv.p.width + 0.5 ? rv.p.bed + 0.4 : null;
  }

  // Set pieces positioned from the trail itself.
  function spanEnds(kind) {
    const idx = trail.map((p, i) => (p.kind === kind ? i : -1)).filter((i) => i >= 0);
    const a = trail[Math.max(0, idx[0] - 1)], b = trail[idx[idx.length - 1] + 1] || trail[idx[idx.length - 1]];
    return { a, b, from: idx[0] - 1, to: idx[idx.length - 1] + 1 };
  }
  const archCp = TRAIL_POINTS.find((p) => p.arch);
  const archAt = nearestTrail(archCp.x, archCp.z, 2).p;
  const SET_PIECES = {
    switchbacks: { name: "Switchbacks to the spire", focus: { x: 134, z: -120 } },
    bridge: { name: "Rope bridge and falls", ...spanEnds("bridge") },
    tunnel: { name: "Cave tunnel and arch", ...spanEnds("tunnel"), arch: archAt },
    lighthouse: { name: "Lighthouse", ...LIGHTHOUSE },
  };
  const falls = river.find((p, i) => i > 0 && river[i - 1].bed - p.bed > 0.4);

  root.IslandV2 = {
    STOP_ORDER, STOPS, STOP_H, TRAIL_POINTS, RIVER, LIGHTHOUSE, LIGHTHOUSE_SPUR, SET_PIECES, MAX_GRADE,
    trail, river, falls, heightAt, landHeight, waterAt, isWater, nearestTrail, nearestRiver, mulberry32, smoothstep, coastRadius,
  };
})(typeof window !== "undefined" ? window : globalThis);
