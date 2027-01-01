// node --test .claude/skills/verify/scripts/verdicts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { walkSends, walkFault, histogramLateness, liftBlock, longestGap, unpainted } from './verdicts.mjs';

const EXPLAINED_HISTOGRAM = 'the histogram in B arrived';
const WALK = { from: 0, to: 1000 };
const log = (...pairs) => pairs.map(([at, outcome]) => ({ at, outcome }));

const every = (gap, n, outcome) => Array.from({ length: n }, (_, i) => ({ at: i * gap, outcome: outcome(i) }));
const fault = (entries, walk = WALK) => walkFault(walkSends(entries, walk), 5, 1500);

test('60 fps with a send every sixth or seventh frame passes', () => {
  assert.equal(fault(every(17, 60, (i) => (i % 6 === 0 ? 'sent' : 'throttle'))), null);
});

test('slow uneven frames that send whenever the throttle allows pass', () => {
  const at = [0, 61, 247, 309, 494, 555, 745, 808, 1100];
  const sent = new Set([0, 247, 494, 745, 1100]);
  assert.equal(fault(at.map((t) => ({ at: t, outcome: sent.has(t) ? 'sent' : 'throttle' })), { from: 0, to: 1150 }), null);
});

test('three frames a second pass when every frame sends', () => {
  assert.equal(fault(every(333, 6, () => 'sent'), { from: 0, to: 1700 }), null);
});

test('an app that throttles harder than 100 ms fails at any frame rate, even with enough sends', () => {
  assert.match(fault(every(17, 120, (i) => (i % 12 === 0 ? 'sent' : 'throttle')), { from: 0, to: 2040 }), /held back .*throttle 102 ms after a send/);
  assert.match(fault(every(250, 12, (i) => (i % 2 === 0 ? 'sent' : 'throttle')), { from: 0, to: 2800 }), /held back 6 poses/);
});

test('a frame 99.9 ms after a send may be throttled, one at 100 ms may not', () => {
  assert.deepEqual(walkSends(log([0, 'sent'], [99.9, 'throttle']), WALK).heldBack, []);
  assert.equal(walkSends(log([0, 'sent'], [100, 'throttle']), WALK).heldBack.length, 1);
});

test('the throttle is judged against a send from before the keydown', () => {
  assert.deepEqual(walkSends(log([-60, 'sent'], [20, 'throttle'], [60, 'sent']), WALK).heldBack, []);
});

test('a pose skipped as unchanged or on a closed socket fails', () => {
  assert.match(fault(log([0, 'sent'], [200, 'unchanged'], [400, 'sent'])), /held back .*unchanged/);
  assert.match(fault(log([0, 'sent'], [200, 'closed'])), /held back .*closed/);
});

test('frames the app draws without offering a pose fail, though every offered pose was sent', () => {
  const ticks = Array.from({ length: 90 }, (_, i) => i * 17);
  const walk = { from: 0, to: 1500 };
  const poses = (each) => ticks.filter((_, i) => i % each === 0).map((t) => ({ at: t + 1, outcome: 'sent' }));
  assert.match(walkFault(walkSends(poses(18), walk, ticks), 5, 1500), /frames without offering a pose/);
  const all = ticks.map((t, i) => ({ at: t + 1, outcome: i % 6 === 0 ? 'sent' : 'throttle' }));
  assert.equal(walkFault(walkSends(all, walk, ticks), 5, 1500), null);
});

test('a stall fails wherever it falls in the walk, even with enough sends', () => {
  const steady = [0, 100, 200, 300, 400].map((t) => [t, 'sent']);
  assert.match(fault(log(...steady, [2000, 'sent']), { from: 0, to: 2050 }), /stalled for 1600 ms/);
  assert.match(fault(log(...steady), { from: 0, to: 2000 }), /stalled for 1600 ms/);
  assert.match(fault(log(...steady.map(([t, o]) => [t + 1700, o])), { from: 0, to: 2150 }), /stalled for 1700 ms/);
});

test('the longest gap counts both ends and ignores times outside the span', () => {
  assert.equal(longestGap([-10, 100, 250, 5000], 0, 300), 150);
  assert.equal(longestGap([100], 0, 900), 800);
  assert.equal(longestGap([], 0, 1000), 1000);
});

test('a walk that offered no poses fails', () => {
  assert.match(fault([]), /too few positions/);
  assert.match(fault([], { from: 0, to: 10_000 }), /stalled/);
});

test('sends before keydown or after keyup are not counted', () => {
  const s = walkSends(log([-50, 'sent'], [0, 'sent'], [100, 'sent'], [200, 'sent'], [300, 'sent'], [1001, 'sent']), WALK);
  assert.equal(s.sends, 4);
  assert.match(walkFault(s, 5, 1500), /too few positions/);
});

test('a walk with no key events fails', () => {
  assert.match(fault(log([0, 'sent']), {}), /KeyW/);
});

test('every page on time passes', () => {
  assert.equal(histogramLateness({ a: 10, b: 4999, c: 64 }, ['a', 'b', 'c'], 5000), null);
});

test('only B late is explained', () => {
  assert.match(histogramLateness({ a: 10, b: 25688, c: 64 }, ['a', 'b', 'c'], 5000), new RegExp(EXPLAINED_HISTOGRAM));
});

test('late B with C missing is not explained', () => {
  assert.doesNotMatch(histogramLateness({ a: 10, b: 25688 }, ['a', 'b', 'c'], 5000), new RegExp(EXPLAINED_HISTOGRAM));
});

test('late B with late C is not explained', () => {
  assert.doesNotMatch(histogramLateness({ a: 10, b: 25688, c: 6000 }, ['a', 'b', 'c'], 5000), new RegExp(EXPLAINED_HISTOGRAM));
});

test('B missing is not explained', () => {
  assert.doesNotMatch(histogramLateness({ a: 10, c: 64 }, ['a', 'b', 'c'], 5000), new RegExp(EXPLAINED_HISTOGRAM));
});

const toys = (at, ...riders) => ({ at, msg: { type: 'toys', ...(riders.length ? { riders: riders.map((rider) => ({ rider, mount: 'a' })) } : {}) } });
const busy = (at, value) => ({ at, msg: { type: 'busy', busy: value } });

test('a player set down by the extras switch cannot be lifted until its grace and its landing have both passed', () => {
  const received = [toys(0, 'b'), toys(50)];
  const landing = [busy(0, false), busy(76, true)];
  assert.equal(liftBlock(received, landing, 'b', 2717, 3000), 'busy');
  assert.equal(liftBlock(received, [...landing, busy(3526, false)], 'b', 3600, 3000), null);
});

test('a player gathered off a mount never goes busy, so the grace alone holds the lift', () => {
  const received = [toys(0, 'b'), toys(50), toys(900)];
  assert.equal(liftBlock(received, [busy(0, false)], 'b', 3050, 3000), 'just released');
  assert.equal(liftBlock(received, [busy(0, false)], 'b', 3051, 3000), null);
});

test('a player who never rode is held only by its own busy report', () => {
  assert.equal(liftBlock([toys(0, 'c')], [], 'b', 10, 3000), 'busy');
  assert.equal(liftBlock([toys(0, 'c')], [busy(0, false)], 'b', 10, 3000), null);
});

test('a player still on a head cannot be lifted', () => {
  assert.equal(liftBlock([toys(0, 'b')], [busy(0, false)], 'b', 9000, 3000), 'riding');
});

const HOUSE_HEAD = new URL('../../../../art/house-head/', import.meta.url);
const LINEUP = PNG.sync.read(readFileSync(new URL('reference/lineup-game.png', HOUSE_HEAD)));
const { presets: PRESETS } = JSON.parse(readFileSync(new URL('spec.json', HOUSE_HEAD), 'utf8'));

/** The reference lineup with every pixel `pick` chooses drawn in ink. */
function inked(pick) {
  const data = Buffer.from(LINEUP.data);
  for (let i = 0; i < data.length; i += 4) if (pick(data[i], data[i + 1], data[i + 2])) data.set([30, 36, 48], i);
  return { width: LINEUP.width, height: LINEUP.height, data };
}

test('the reference lineup paints all sixteen house-heads', () => {
  assert.equal(PRESETS.length, 16);
  assert.deepEqual(unpainted(LINEUP, LINEUP, PRESETS), []);
});

test('a lineup of ink silhouettes paints none of them', () => {
  assert.deepEqual(unpainted(inked(() => true), LINEUP, PRESETS).map((p) => p.name), PRESETS.map((p) => p.name));
});

test('one house-head left in ink is named', () => {
  const coral = (r, g, b) => Math.hypot(r - 230, g - 158, b - 155) < 12;
  assert.deepEqual(unpainted(inked(coral), LINEUP, PRESETS).map((p) => p.name), ['coral']);
});
