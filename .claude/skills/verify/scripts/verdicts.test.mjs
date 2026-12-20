// node --test .claude/skills/verify/scripts/verdicts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkSends, walkShortfall, histogramLateness } from './verdicts.mjs';

const EXPLAINED_WALK = 'the frames, not the app, set the count';
const EXPLAINED_HISTOGRAM = 'the histogram in B arrived';
const WALK = { from: 0, to: 1000 };
const log = (...pairs) => pairs.map(([at, outcome]) => ({ at, outcome }));

test('frames 99 ms after a send are throttled by the app, so a short count is frame-limited', () => {
  const s = walkSends(log([0, 'sent'], [99, 'throttle'], [250, 'sent'], [349.9, 'throttle'], [500, 'sent']), WALK);
  assert.equal(s.sends, 3);
  assert.equal(s.framelimited, true);
  assert.match(walkShortfall(s, 5), new RegExp(EXPLAINED_WALK));
});

test('a pose the app held back for another reason is not explained', () => {
  const s = walkSends(log([0, 'sent'], [200, 'unchanged'], [400, 'sent']), WALK);
  assert.equal(s.framelimited, false);
  assert.doesNotMatch(walkShortfall(s, 5), new RegExp(EXPLAINED_WALK));
});

test('a closed socket during the walk is not explained', () => {
  assert.doesNotMatch(walkShortfall(walkSends(log([0, 'sent'], [200, 'closed']), WALK), 5), new RegExp(EXPLAINED_WALK));
});

test('an empty log is not explained', () => {
  assert.doesNotMatch(walkShortfall(walkSends([], WALK), 5), new RegExp(EXPLAINED_WALK));
});

test('enough sends is no shortfall', () => {
  assert.equal(walkShortfall(walkSends(log(...[0, 100, 200, 300, 400].map((t) => [t, 'sent'])), WALK), 5), null);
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

test('sends before keydown or after keyup are not counted', () => {
  const s = walkSends(log([-50, 'sent'], [0, 'sent'], [100, 'sent'], [200, 'sent'], [300, 'sent'], [1001, 'sent']), WALK);
  assert.equal(s.sends, 4);
  assert.match(walkShortfall(s, 5), /sent only 4/);
});

test('a walk with no key events is not explained', () => {
  assert.doesNotMatch(walkShortfall(walkSends(log([0, 'sent']), {}), 5), new RegExp(EXPLAINED_WALK));
});
