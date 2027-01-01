// Pure verdicts for timing-sensitive checks, kept apart from verify.mjs so verdicts.test.mjs can drive them.

// Mirrors SEND_INTERVAL_MS in src/net/room.ts.
const SEND_INTERVAL_MS = 100;

/** The longest time in `from` to `to` with none of `times` in it, the two ends included. */
export function longestGap(times, from, to) {
  const edges = [from, ...times.filter((t) => t >= from && t <= to), to];
  return Math.round(Math.max(...edges.slice(1).map((t, i) => t - edges[i])));
}

/**
 * A walk's pose log (window.__room.startPoseLog/stopPoseLog: every sendPose call, one per drawn frame, on the app's
 * clock), cut to the walk's keydown and keyup times on the same clock. `heldBack` lists the poses the app should have
 * sent and did not: skipped for any reason but the throttle, or throttled 100 ms or more after the last send. It is
 * judged from the times, so an app that throttles too hard cannot excuse itself. `ticks` are the times of the page's
 * own animation frames: `silentFrames` counts those the app drew without calling sendPose at all. `longestGapMs` is
 * the longest time the walk went without a pose, its two ends included. Start the log over 100 ms before the keydown,
 * or the send that throttles the first poses may be missing from it.
 */
export function walkSends(log, { from, to } = {}, ticks = []) {
  if (!(from <= to)) return null;
  const poses = log.filter((a) => a.at >= from && a.at <= to);
  const walkTicks = ticks.filter((t) => t >= from && t <= to);
  const heldBack = [];
  let lastSent = -Infinity;
  for (const a of log) {
    if (a.outcome === 'sent') lastSent = a.at;
    else if (a.at >= from && a.at <= to && (a.outcome !== 'throttle' || a.at - lastSent >= SEND_INTERVAL_MS)) {
      heldBack.push(`${a.outcome} ${Number.isFinite(lastSent) ? `${Math.round(a.at - lastSent)} ms after a send` : 'before any send'}`);
    }
  }
  return {
    ms: Math.round(to - from),
    frames: poses.length,
    sends: poses.filter((a) => a.outcome === 'sent').length,
    heldBack,
    silentFrames: walkTicks.slice(1).filter((t, i) => !poses.some((a) => a.at >= walkTicks[i] && a.at < t)).length,
    longestGapMs: longestGap(poses.map((a) => a.at), from, to),
  };
}

/**
 * Why a walk's position stream is broken, or null. Slow frames alone never break it: the walk lasts until `min` sends
 * are out, and each frame owes a send only when the throttle allows one. A page that stops for over `maxGapMs` does.
 */
export function walkFault(walk, min, maxGapMs) {
  if (!walk) return "A never saw the walk's KeyW go down and up";
  const seen = `${walk.sends} pos from ${walk.frames} frames in ${walk.ms} ms`;
  if (walk.heldBack.length) return `A held back ${walk.heldBack.length} poses the throttle allowed (${walk.heldBack.slice(0, 5).join(', ')}): ${seen}`;
  // One is allowed: the page may run its two frame callbacks in either order.
  if (walk.silentFrames > 1) return `A drew ${walk.silentFrames} frames without offering a pose: ${seen}`;
  if (walk.longestGapMs > maxGapMs) return `A stalled for ${walk.longestGapMs} ms while walking, limit ${maxGapMs}: ${seen}`;
  if (walk.sends < min) return `A sent too few positions, expected at least ${min}: ${seen}`;
  return null;
}

/**
 * Histogram arrivals, in ms from the close, per page (missing when it never came). Returns null when every page got
 * it within `limitMs`, else a message. Only a late B with every other page on time reads "the histogram in B
 * arrived", the campfire doc's explained text; a page that never got it, or any other late page, reads differently.
 */
export function histogramLateness(arrivedMs, pages, limitMs) {
  const missing = pages.filter((k) => !(k in arrivedMs));
  const at = JSON.stringify(arrivedMs);
  if (missing.length) return `the histogram never arrived in ${missing.map((k) => k.toUpperCase()).join(', ')} (arrivals in ms from the close: ${at})`;
  const late = pages.filter((k) => arrivedMs[k] > limitMs);
  if (!late.length) return null;
  if (late.length === 1 && late[0] === 'b') return `the histogram in B arrived ${arrivedMs.b} ms after the close, limit ${limitMs}; every other check passed (arrivals: ${at})`;
  return `the histogram came late in ${late.map((k) => k.toUpperCase()).join(', ')}, limit ${limitMs} ms (arrivals in ms from the close: ${at})`;
}

/**
 * Why the room server would still refuse a grab of `id` at `now`, or null when it would not. Its own client reports
 * busy until 3 s after a landing, and the server holds a release for `graceMs`. `received` are any player's frames
 * from the server, `sent` are the player's own.
 */
export function liftBlock(received, sent, id, now, graceMs) {
  if (sent.findLast((f) => f.msg?.type === 'busy')?.msg.busy !== false) return 'busy';
  const toys = received.filter((f) => f.msg?.type === 'toys');
  const rode = toys.findLastIndex((f) => f.msg.riders?.some((r) => r.rider === id));
  if (rode === -1) return null;
  const released = toys[rode + 1];
  if (!released) return 'riding';
  return now - released.at <= graceMs ? 'just released' : null;
}

// How much the lab's lights dim a preset's own colour on the faces they hit, in the reference render and the lab alike.
const LIT = 0.945;
const TONE_REACH = 6;

/** Pixels in a decoded PNG that show `colour` (#rrggbb) as the lab lights it. */
function litPixels({ data }, colour) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) * LIT);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b) <= TONE_REACH) n++;
  return n;
}

/**
 * The house-heads a lineup shot does not paint like the reference render: each preset must show at least half the
 * reference's pixels in its own lit colour, scaled to the shot's height (the camera's field of view is vertical).
 */
export function unpainted(shot, reference, presets) {
  const scale = (shot.height / reference.height) ** 2;
  return presets
    .map(({ name, colour }) => ({ name, painted: litPixels(shot, colour), expected: Math.round(litPixels(reference, colour) * scale) }))
    .filter(({ painted, expected }) => !expected || painted < expected / 2);
}
