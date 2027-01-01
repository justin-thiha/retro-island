import { afterEach, beforeEach, expect, test, vi } from 'vitest';

/** An audio param that lands on its last ramp at once. */
class Param {
  value = 0;
  setValueAtTime(v: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}

/** Stands in for every node: its outputs, params and start time are all the tests look at. */
class Node {
  readonly outputs: unknown[] = [];
  readonly gain = new Param();
  readonly frequency = new Param();
  readonly detune = new Param();
  readonly Q = new Param();
  constructor(private readonly ctx: FakeContext) {}
  connect<T>(to: T): T {
    this.outputs.push(to);
    return to;
  }
  start() {
    this.ctx.started++;
  }
  stop() {}
}

let contexts: FakeContext[] = [];

class FakeContext {
  currentTime = 0;
  state = 'suspended';
  readonly sampleRate = 100;
  readonly destination = {};
  readonly gains: Node[] = [];
  started = 0;
  constructor() {
    contexts.push(this);
  }
  /** Settles at once, so a test need not wait. */
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  createGain() {
    const node = new Node(this);
    this.gains.push(node);
    return node;
  }
  createBiquadFilter = () => new Node(this);
  createOscillator = () => new Node(this);
  createBufferSource = () => new Node(this);
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  /** What everything heard passes through. */
  get level(): number {
    return this.gains.find((g) => g.outputs.includes(this.destination))!.gain.value;
  }
}

/** A fresh mixer, as on a new page load. */
async function load() {
  vi.resetModules();
  return import('./sound');
}

beforeEach(() => {
  contexts = [];
  vi.stubGlobal('window', {});
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test('nothing plays, and no audio context exists, before the first gesture', async () => {
  const { play, primeAudio } = await load();
  expect(play('cover')).toBe(false);
  expect(contexts).toHaveLength(0);

  primeAudio();
  expect(play('cover')).toBe(true);
  primeAudio();
  expect(contexts).toHaveLength(1);
  expect(contexts[0]!.started).toBeGreaterThan(0);
});

test('a browser that will not start audio, or has none, stays silent without an error', async () => {
  vi.stubGlobal(
    'AudioContext',
    class extends FakeContext {
      override resume = () => Promise.reject(new Error('NotAllowedError'));
    },
  );
  const refused = await load();
  refused.primeAudio();
  expect(refused.play('horn')).toBe(false);
  expect(contexts[0]!.started).toBe(0);

  vi.stubGlobal('AudioContext', undefined);
  const none = await load();
  expect(() => none.primeAudio()).not.toThrow();
  expect(none.play('horn')).toBe(false);
});

test('muted before the first gesture, nothing plays, the horn included, until the sound is back on', async () => {
  const { play, primeAudio, setMuted } = await load();
  setMuted(true);
  primeAudio();
  expect(play('banner')).toBe(false);
  expect(play('horn')).toBe(false);
  expect(contexts[0]!.started).toBe(0);
  expect(contexts[0]!.level).toBe(0);

  setMuted(false);
  expect(contexts[0]!.level).toBe(0.25);
  expect(play('banner')).toBe(true);
});

test('muting also silences what is already playing', async () => {
  const { play, primeAudio, setMuted } = await load();
  primeAudio();
  play('horn');
  expect(contexts[0]!.level).toBe(0.25);
  setMuted(true);
  expect(contexts[0]!.level).toBe(0);
});

test('a sting that would start over another is skipped, and one that starts as it ends plays', async () => {
  const { play, primeAudio, STING_S } = await load();
  primeAudio();
  const ctx = contexts[0]!;
  expect(play('cover')).toBe(true);
  const { started } = ctx;
  expect(play('celebrate')).toBe(false);
  expect(play('flip', { step: 0 })).toBe(false);
  expect(ctx.started).toBe(started);
  expect(play('celebrate', { delayS: STING_S.cover })).toBe(true);

  ctx.currentTime = STING_S.cover + STING_S.celebrate;
  expect(play('banner')).toBe(true);
});

test('flips ring over each other but hold off the other stings', async () => {
  const { play, primeAudio } = await load();
  primeAudio();
  expect(play('flip', { step: 0 })).toBe(true);
  expect(play('flip', { step: 1, delayS: 0.1 })).toBe(true);
  expect(play('banner', { delayS: 0.2 })).toBe(false);
});

test('the horn plays over anything, itself included, and holds off stings until it ends', async () => {
  const { play, primeAudio, STING_S } = await load();
  primeAudio();
  const ctx = contexts[0]!;
  play('cover');
  expect(play('horn')).toBe(true);
  expect(play('horn')).toBe(true);
  ctx.currentTime = STING_S.horn - 0.01;
  expect(play('banner')).toBe(false);
  expect(play('flip', { step: 0 })).toBe(false);
  ctx.currentTime = STING_S.horn;
  expect(play('banner')).toBe(true);
});

test('every sting but the horn is under 600 ms', async () => {
  const { STING_S } = await load();
  const { horn: _, ...soft } = STING_S;
  for (const [sting, seconds] of Object.entries(soft)) expect(seconds, sting).toBeLessThan(0.6);
});

test('the dev log holds each sting that played, with its start on the audio clock', async () => {
  const { play, primeAudio } = await load();
  play('cover');
  primeAudio();
  contexts[0]!.currentTime = 5;
  play('flip', { step: 3, delayS: 0.5 });
  play('banner');
  expect(window.__stings).toEqual([{ sting: 'flip', step: 3, at: 5.5 }]);
});
