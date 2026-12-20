// Console errors from lifecycle's server restart. Kept apart from verify.mjs so restart-errors.test.mjs can drive it.

/** Reconnect noise the restart always causes, ignored wherever it appears. */
export const RESTART_NOISE = /WebSocket connection to|ERR_CONNECTION_REFUSED|Failed to load resource|\[vite\]/;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The one font the 3D text loads, as src/world/stations/CrystalStation.tsx imports it, served by the dev server. */
export const RESTART_FONT_PATH = '/node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff';

/**
 * On Metal the 3D text's font loader can fetch that font from the dev server while the restart has it down. Only
 * that file, from the app's own origin, matches.
 */
export const restartFont = (origin) => new RegExp(`^Failure loading font ${escape(origin + RESTART_FONT_PATH)} `);

/**
 * Splits each page's errors into real ones and ignored restart fonts. `windows[page]` is `[from, to)`, indexes into
 * that page's log between the restart and the facilitator's recovery; a font failure outside it stays real.
 */
export function splitRestartErrors(errors, windows, origin) {
  const font = restartFont(origin);
  const inWindow = (k, i) => windows?.[k] && i >= windows[k][0] && i < windows[k][1];
  const real = {};
  const fontsIgnored = [];
  for (const [k, e] of Object.entries(errors)) {
    real[k] = [];
    e.forEach((x, i) => {
      if (RESTART_NOISE.test(x)) return;
      if (font.test(x) && inWindow(k, i)) fontsIgnored.push({ page: k, index: i, window: windows[k] });
      else real[k].push(x);
    });
  }
  return { real, fontsIgnored };
}
