// The house-head's climb (T105), as pure functions of values, move and time. A plain script with
// no imports: lab.html loads it over file://, and node and build.py's climb() check against it.
//
// Frame: the surface's own. x is the character's left, y up the slope, z into the rock. The root
// stands at (0, 0, 0) and the rock is the plane z = offset, so one pose serves every slope.
// Metres, seconds and radians. Index 0 is the right limb (s = -1), index 1 the left (s = +1).
(function (root) {
  "use strict";

  // Rig points from art/house-head/spec.json, as build.py's bones() derives them.
  const RIG = { shoulder: [0.12, 0.4488, 0], arm: 0.26, hip: [0.076, 0.17, 0], leg: 0.122, mitten: 0.07, foot: 0.075, spread: 0.42 };
  const SIDE = [-1, 1];

  const STYLES = {
    scramble: {
      name: "Scramble", beats: 2, periodS: 0.44, speed: 4, offset: 0.13, lean: 0.36,
      handX: 0.2, handY: 0.45, reach: 0.1, footX: 0.13, footY: 0.06, step: 0.07,
      hold: 1, surge: 0, slide: 0.04, grow: 1, roll: 0.13, squash: 0.05, hopOff: 0, look: 0.1,
    },
    haul: {
      name: "Haul", beats: 2, periodS: 0.9, speed: 3, offset: 0.17, lean: 0.33,
      handX: 0.38, handY: 0.55, reach: 0.15, footX: 0.15, footY: 0.07, step: 0.09,
      hold: 0.45, surge: 0.7, slide: 0.12, grow: 1.4, roll: 0.2, squash: 0.1, hopOff: 0.02, look: 0.14,
    },
    hop: {
      name: "Frog hop", beats: 1, periodS: 0.6, speed: 3.5, offset: 0.18, lean: 0.36,
      handX: 0.4, handY: 0.57, reach: 0.15, footX: 0.19, footY: 0.07, step: 0.1,
      hold: 0.42, surge: 0.8, slide: 0.12, grow: 1.4, roll: 0, squash: 0.22, hopOff: 0.08, look: 0.14,
    },
  };
  // The same in every candidate unless the lab changes them.
  const SHARED = {
    ladder: { speed: 2.8, rung: 0.35, rungsPerBeat: 2, handX: 0.2, footX: 0.1, handCatch: 0.79, footCatch: 0.09 },
    grabS: 0.34, mantleS: 0.62, mantleRise: 0.72, mantleIn: 0.55, letGoS: 0.4, letGoCrouchS: 0.12, letGoUp: 8, letGoAway: 4.5,
    tired: { below: 0.25, speedFactor: 0.6, periodFactor: 1.35, tremble: 0.007, lid: 0.45, sag: 0.05 },
    slipS: 0.8, slipSlide: 0.7, slipAway: 2.2,
    blendS: 0.12, // cross-fade whenever one move hands over to the next
  };

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) };
  const span = (p, a, b) => smooth((p - a) / (b - a));
  const bump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));
  const lerp = (a, b, k) => a + (b - a) * k;
  const mod = (a, n) => ((a % n) + n) % n;

  // A frame is a pose before its limbs are solved: body channels, and per limb a point on the
  // rock (x, y, z), its weight w, and the free swing (fx, fz) it falls back to at w = 0.
  const BODY = ["px", "py", "pz", "rx", "ry", "rz", "sq", "hx", "hy", "hz", "lid"];
  const limb = (x, y, z, w = 1, fx = 0, fz = 0) => ({ x, y, z, w, fx, fz });
  function frame(body, hands, feet) {
    const f = { hands, feet };
    for (const k of BODY) f[k] = body[k] ?? (k === "sq" ? 1 : 0);
    return f;
  }
  function mix(a, b, k) {
    const m = (p, q) => Object.fromEntries(Object.keys(p).map((n) => [n, lerp(p[n], q[n], k)]));
    const body = Object.fromEntries(BODY.map((n) => [n, lerp(a[n], b[n], k)]));
    return frame(body, [0, 1].map((i) => m(a.hands[i], b.hands[i])), [0, 1].map((i) => m(a.feet[i], b.feet[i])));
  }

  const handZ = (v) => v.offset - RIG.mitten;
  const footZ = (v) => v.offset - RIG.foot;

  /** Hanging still, one hand a little higher, breathing. */
  function holdFrame(v, t) {
    const b = Math.sin(t * 2.1);
    return frame({ py: b * 0.006, rx: -v.lean, rz: b * 0.012, hx: -v.look, hz: -b * 0.02 },
      SIDE.map((s, i) => limb(s * v.handX, v.handY + (i ? -0.05 : 0.07) * (v.beats - 1), handZ(v))),
      SIDE.map((s, i) => limb(s * v.footX, v.footY + (i ? 0.05 : -0.02) * (v.beats - 1), footZ(v))));
  }

  /** What a cycle plays at: its period, speed and distance per beat, on rock or a ladder. */
  function rate(v, tired = 0, ladder = false) {
    const k = lerp(1, v.tired.speedFactor, tired);
    if (ladder) {
      // A beat always ends on a rung, so the period follows from the speed.
      const speed = v.ladder.speed * k, stride = v.ladder.rung * v.ladder.rungsPerBeat;
      return { speed, beats: 2, beatS: stride / speed, stride };
    }
    const beatS = (v.periodS * lerp(1, v.tired.periodFactor, tired)) / v.beats, speed = v.speed * k;
    return { speed, beats: v.beats, beatS, stride: speed * beatS };
  }

  /** One hand-over-hand (or two-handed) cycle, travelling along dir = [x, y] on the surface. */
  function cycleFrame(v, t, { dir = [0, 1], tired = 0, ladder = false } = {}) {
    const { beats, beatS, stride } = rate(v, tired, ladder), [dx, dy] = dir;
    const hold = ladder ? 0.5 : v.hold, surge = ladder ? 1 : v.surge;
    // Sideways and down reach less far, because the arms cross the body or push away from below.
    const A = v.reach * (dx ? 0.6 : dy < 0 ? 0.75 : 1) * lerp(1, 0.7, tired), S = v.step;
    const q = t / beatS, b = Math.floor(q), p = q - b;
    const pull = Math.min(1, (2 * A) / stride);
    const went = p < hold ? pull * smooth(p / hold) : pull + (1 - pull) * smooth((p - hold) / (1 - hold));
    const lag = (went - p) * stride * surge;
    const fly = hold < 1 ? bump(p, hold, 1) : 0, caught = bump(p, 0, Math.min(hold, 0.6));

    const place = (i, amp, home, z, lift, delay) => {
      const u = mod(q - delay - (beats === 2 ? i : 0), beats);
      const off = u < hold ? amp - 2 * amp * smooth(u / hold) : -amp + 2 * amp * smooth((u - hold) / (beats - hold));
      const up = u < hold ? 0 : Math.sin(((u - hold) / (beats - hold)) * Math.PI) * lift;
      return { ...limb(home[0] + dx * (off + lag), home[1] + dy * (off + lag), z - up), swinging: u >= hold };
    };
    const [handX, handY, footX, footY] = ladder ? [v.ladder.handX, v.ladder.handCatch - A, v.ladder.footX, v.ladder.footCatch - S] : [v.handX, v.handY, v.footX, v.footY];
    const hands = SIDE.map((s, i) => place(i, A, [s * handX, handY], handZ(v), 0.06, 0));
    // Feet work opposite the hands; a hop tucks both up just after the catch.
    const feet = SIDE.map((s, i) => place(1 - i, S, [s * footX, footY], footZ(v), 0.05, beats === 2 ? 0 : 0.12));

    const w = beats === 2 ? Math.cos(q * Math.PI) : 0, sq = v.squash * (dx ? 0.5 : 1);
    const shake = v.tired.tremble * tired, sag = tired * v.tired.sag;
    return frame({
      px: dx * lag + w * 0.02 + Math.sin(t * 47) * shake,
      py: dy * lag - sag + Math.sin(t * 39) * shake * 0.6,
      pz: -v.hopOff * fly,
      // Turning the house to look sideways or down swings a corner toward the rock, so it leans out further.
      rx: -v.lean - 0.05 * fly - 0.06 * tired - 0.08 * Math.abs(dx) - (dy < 0 ? 0.1 : 0),
      ry: 0,
      rz: -w * v.roll - dx * 0.12,
      sq: 1 + sq * fly - sq * 0.7 * caught,
      hx: -v.look - (dy > 0 ? 0.08 : 0) + (dy < 0 ? 0.06 : 0) + 0.05 * tired,
      hy: dx * 0.22 - (dy < 0 ? 0.2 : 0),
      hz: w * v.roll * 0.55 + dx * 0.05 + Math.sin(t * 2.4) * 0.09 * tired,
      lid: v.tired.lid * tired,
    }, hands, feet);
  }

  // Free poses the climb blends from and to: a walking step and the jump's air pose from build.py.
  const walkFrame = () => frame({ py: 0.04, rx: 0.08, rz: 0.05, hz: -0.03 }, SIDE.map((s) => limb(0, 0, 0, 0, s * 0.45, 0)), SIDE.map((s) => limb(0, 0, 0, 0, -s * 0.5, 0)));
  const airFrame = () => frame({ hx: -0.12, sq: 1.08 }, SIDE.map((s) => limb(0, 0, 0, 0, 0, s * 0.6)), SIDE.map(() => limb(0, 0, 0, 0, 0.6, 0)));
  /** Keeps a's rock points while its limbs let go, so a hand lifts off instead of flying to the origin. */
  const freed = (free, held) => frame(free, [0, 1].map((i) => ({ ...held.hands[i], w: 0, fx: free.hands[i].fx, fz: free.hands[i].fz })), [0, 1].map((i) => ({ ...held.feet[i], w: 0, fx: free.feet[i].fx, fz: free.feet[i].fz })));

  /** Hands shoot out first, the body follows, squashes on contact and settles. root 0 to 1 is the way onto the rock. */
  function grabFrame(v, t, from = "walk") {
    const p = clamp(t / v.grabS, 0, 1), end = holdFrame(v, t - v.grabS), start = freed(from === "jump" ? airFrame() : walkFrame(), end);
    const f = mix(start, end, span(p, 0.05, 0.6)), reach = span(p, 0, 0.35);
    f.hands.forEach((h) => { h.w = reach }); f.feet.forEach((h) => { h.w = span(p, 0.3, 0.65) });
    f.sq *= 1 + v.squash * 0.6 * bump(p, 0.1, 0.45) - (0.1 + v.squash * 0.6) * bump(p, 0.45, 0.95);
    f.rz += 0.06 * Math.sin((p - 0.5) * 12) * bump(p, 0.5, 1);
    return { frame: f, root: { onto: span(p, 0.05, 0.55) } };
  }

  /** Dip, press up on the lip, tip over it and land. The root climbs `up` and goes `in` from the last hold. */
  function mantleFrame(v, t) {
    const p = clamp(t / v.mantleS, 0, 1), start = holdFrame(v, 0), stand = freed(frame({}, SIDE.map(() => limb(0, 0, 0, 0)), SIDE.map(() => limb(0, 0, 0, 0))), start);
    const up = -0.05 * bump(p, 0, 0.22) + (v.mantleRise + 0.06) * span(p, 0.12, 0.6) - 0.06 * span(p, 0.68, 0.86);
    const inward = v.mantleIn * span(p, 0.46, 0.86);
    const f = mix(start, stand, span(p, 0.5, 0.85)), press = 1 - span(p, 0.5, 0.66), legs = 1 - span(p, 0.15, 0.4);
    f.hands.forEach((h, i) => Object.assign(h, { x: SIDE[i] * lerp(v.handX, 0.27, span(p, 0.1, 0.5)), y: v.mantleRise - up + 0.03, z: v.offset + 0.03 - inward, w: press, fx: 0.7 * bump(p, 0.5, 1), fz: SIDE[i] * 0.5 * bump(p, 0.5, 1) }));
    f.feet.forEach((h, i) => Object.assign(h, { y: v.footY - Math.max(0, up) * 0.4, w: legs, fx: -(i ? 0.6 : 1.3) * bump(p, 0.25, 0.92) }));
    f.rx = -v.lean * (1 - span(p, 0.15, 0.45)) + 0.32 * bump(p, 0.3, 0.88);
    f.rz = 0.1 * bump(p, 0.35, 0.85);
    f.sq = 1 - 0.12 * bump(p, 0, 0.22) + 0.12 * bump(p, 0.2, 0.6) - (0.1 + v.squash * 0.5) * bump(p, 0.8, 1);
    return { frame: f, root: { up, in: inward, upright: span(p, 0.4, 0.8) } };
  }

  /** Crouch into the rock, kick off, arms out into the jump's air pose. */
  function letGoFrame(v, t) {
    const c = v.letGoCrouchS, a = clamp((t - c) / (v.letGoS - c), 0, 1), start = holdFrame(v, 0);
    const f = mix(start, freed(airFrame(), start), smooth(a / 0.6)), crouch = bump(t, 0, c * 1.6);
    f.hands.forEach((h) => { h.w = 1 - smooth(a / 0.25) }); f.feet.forEach((h) => { h.w = 1 - smooth(a / 0.4) });
    f.sq *= 1 - 0.22 * crouch + 0.14 * bump(a, 0, 0.7); f.pz += 0.03 * crouch; f.rx -= 0.25 * bump(a, 0, 0.9);
    return { frame: f, root: { launched: t >= c, upright: smooth(a) } };
  }

  /** Mittens scrabble while the body slides, then peel off and windmill. root.slid is the slide in metres. */
  function slipFrame(v, t) {
    const p = clamp(t / v.slipS, 0, 1), start = holdFrame(v, 0), air = freed(airFrame(), start), off = span(p, 0.62, 0.8);
    const f = mix(start, air, off), scr = bump(p, 0.02, 0.72), wave = t * 34;
    f.hands.forEach((h, i) => { h.y += (0.1 * Math.sin(wave + i * Math.PI) + 0.08) * scr; h.z -= 0.03 * Math.max(0, Math.cos(wave + i * Math.PI)) * scr; h.w = 1 - off; h.fx = -2.2 + Math.sin(wave * 0.6 + i * Math.PI) * 0.9; h.fz = SIDE[i] * 0.5 });
    f.feet.forEach((h, i) => { h.y += 0.06 * Math.sin(wave + (1 - i) * Math.PI) * scr; h.w = 1 - off; h.fx = Math.sin(wave * 0.6 + i * Math.PI) * 0.7 });
    f.rz += Math.sin(wave * 0.5) * 0.07 * scr; f.hx -= 0.1 * off; f.rx -= 0.3 * off; f.sq *= 1 + 0.08 * off;
    return { frame: f, root: { slid: v.slipSlide * Math.min(1, p / 0.7) ** 2, released: p >= 0.7, upright: 0.6 * off } };
  }

  // ---- limbs ----
  // The arm is rigid. To plant a mitten the shoulder first slides toward the hold by up to `slide`,
  // then the whole arm grows by up to `grow`. Both port to the arm bone's location and scale.
  function unrotate([x, y, z], rx, ry, rz) {
    let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c + z * s, z * c - y * s];
    c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c - z * s, z * c + x * s];
    c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x * c + y * s, y * c - x * s];
    return [x, y, z];
  }
  function aim(f, h, pivot, len, slide, grow, rest) {
    const wide = 1 / Math.sqrt(f.sq), l = unrotate([h.x - f.px, h.y - f.py, h.z - f.pz], f.rx, f.ry, f.rz);
    const d = [l[0] / wide - pivot[0], l[1] / f.sq - pivot[1], l[2] / wide - pivot[2]];
    const n = Math.hypot(...d) || 1e-6, u = d.map((x) => x / n);
    const slid = clamp(n - len, -slide, slide), size = clamp((n - slid) / len, 1, grow);
    return {
      x: lerp(h.fx, Math.atan2(-u[2], -u[1]), h.w), z: lerp(h.fz, Math.asin(clamp(u[0], -1, 1)) - rest, h.w),
      at: u.map((x) => x * slid * h.w), size: lerp(1, size, h.w), miss: h.swinging ? 0 : h.w * Math.max(0, n - slid - len * size),
    };
  }
  /** The bone channels: hips, head, and per limb its angles, shoulder slide and size. */
  function solve(v, f) {
    const { hands, feet, ...body } = f;
    return {
      ...body,
      arms: hands.map((h, i) => aim(f, h, [SIDE[i] * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]], RIG.arm, v.slide, v.grow, SIDE[i] * RIG.spread)),
      legs: feet.map((h, i) => aim(f, h, [SIDE[i] * RIG.hip[0], RIG.hip[1], RIG.hip[2]], RIG.leg, 0.04, 1, 0)),
    };
  }

  /** move: hold, climb, grab, mantle, letgo or slip. Returns the bone channels and how the root should move. */
  function pose(v, move, t, o = {}) {
    const r = move === "climb" ? { frame: cycleFrame(v, t, o) } : move === "grab" ? grabFrame(v, t, o.from) : move === "mantle" ? mantleFrame(v, t)
      : move === "letgo" ? letGoFrame(v, t) : move === "slip" ? slipFrame(v, t) : { frame: holdFrame(v, t) };
    return { ...solve(v, r.frame), root: r.root ?? {} };
  }

  /** How far a mitten drags over the rock while it should be holding, in metres per hold. */
  function drag(v, o = {}) {
    const { speed, beatS } = rate(v, o.tired, o.ladder), hold = o.ladder ? 0.5 : v.hold, [dx, dy] = o.dir ?? [0, 1], N = 60;
    let least = Infinity, most = -Infinity;
    for (let k = 0; k < N; k++) {
      const t = (k / N) * hold * beatS, f = cycleFrame(v, t, o), along = speed * t + (f.hands[0].x * dx + f.hands[0].y * dy);
      least = Math.min(least, along); most = Math.max(most, along);
    }
    return most - least;
  }

  // Rigid arms only reach the rung level with the shoulder.
  STYLES.scramble.ladder = { ...SHARED.ladder, handCatch: 0.44 };
  const styles = Object.fromEntries(Object.entries(STYLES).map(([k, s]) => [k, { ...structuredClone(SHARED), ...s }]));
  root.Climb = { RIG, styles, rate, pose, drag };
})(globalThis);
