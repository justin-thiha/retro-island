// Pure verdicts for timing-sensitive checks, kept apart from verify.mjs so verdicts.test.mjs can drive them.

/**
 * A walk's pose log (window.__room.startPoseLog/stopPoseLog: every sendPose call, on the app's clock), cut to the
 * walk's keydown and keyup times on the same clock, read as: how
 * many poses went out, and whether every unsent one was held back by the 100 ms throttle alone. When it was, the
 * page's frames set the send count; any other skip means the app sent fewer than its frames allowed.
 */
export function walkSends(log, { from, to } = {}) {
  if (!(from <= to)) return { frames: 0, frameGapsMs: [], sends: 0, skips: { 'no key events': 1 }, framelimited: false };
  const attempts = log.filter((a) => a.at >= from && a.at <= to);
  const times = attempts.map((a) => Math.round(a.at));
  const skips = {};
  for (const a of attempts) if (a.outcome !== 'sent') skips[a.outcome] = (skips[a.outcome] ?? 0) + 1;
  return {
    frames: attempts.length,
    frameGapsMs: times.slice(1).map((t, i) => t - times[i]),
    sends: attempts.filter((a) => a.outcome === 'sent').length,
    skips,
    framelimited: attempts.length > 0 && Object.keys(skips).every((k) => k === 'throttle'),
  };
}

/** The message for a walk that sent fewer than `min` poses, or null. Says whether the frames or the app set the count. */
export function walkShortfall(stats, min) {
  if (stats.sends >= min) return null;
  const skipped = Object.entries(stats.skips).map(([k, n]) => `${n} ${k}`).join(', ') || 'none';
  return (
    `A sent only ${stats.sends} pos while walking for 1 s (A offered ${stats.frames} poses, ${stats.frameGapsMs.join('/')} ms apart; skipped: ${skipped}` +
    `${stats.framelimited ? '; the frames, not the app, set the count' : '; the app held back poses the throttle allowed'})`
  );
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
