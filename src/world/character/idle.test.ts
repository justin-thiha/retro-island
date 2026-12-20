import { describe, expect, it } from 'vitest';
import { ACTS, MOVING, seededRng, stepIdle, type IdleEvent, type IdleState } from './idle';
import { IDLE } from './preset';

const DT = 1 / 60;

/** Runs a schedule for `seconds` and returns each event with the time it fired. */
function run(seed: number, seconds: number, standing: (t: number) => boolean = () => true) {
  const rng = seededRng(seed);
  let state: IdleState = MOVING;
  const out: { t: number; e: IdleEvent }[] = [];
  for (let i = 1; i <= Math.round(seconds / DT); i++) {
    const t = i * DT;
    const r = stepIdle(state, DT, rng, standing(t));
    state = r.state;
    for (const e of r.events) out.push({ t, e });
  }
  return out;
}

const acts = (events: ReturnType<typeof run>) => events.filter((x) => x.e.kind === 'act') as { t: number; e: Extract<IdleEvent, { kind: 'act' }> }[];
const blinks = (events: ReturnType<typeof run>) => events.filter((x) => x.e.kind === 'blink').map((x) => x.t);

describe('idle scheduler', () => {
  it('plays the first act between 1 and 4 seconds after standing', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const first = acts(run(seed, 6))[0]!;
      expect(first.t).toBeGreaterThanOrEqual(1);
      expect(first.t).toBeLessThanOrEqual(4 + 2 * DT);
    }
  });

  it('waits actGap x uniform(0.6, 1.4) after an act ends before the next', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const list = acts(run(seed, 120));
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]!;
        const gap = list[i]!.t - prev.t - IDLE.acts[prev.e.name].seconds;
        expect(gap).toBeGreaterThanOrEqual(4 * 0.6 - 2 * DT);
        expect(gap).toBeLessThanOrEqual(4 * 1.4 + 2 * DT);
      }
    }
  });

  it('picks acts by weight and sides at random', () => {
    const counts = new Map<string, number>();
    let mirrored = 0;
    let sided = 0;
    for (let seed = 1; seed <= 300; seed++) {
      for (const { e } of acts(run(seed, 200))) {
        counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
        if (IDLE.acts[e.name].sided) {
          sided++;
          if (e.mirror) mirrored++;
        } else expect(e.mirror).toBe(false);
      }
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const weights = ACTS.reduce((s, a) => s + IDLE.acts[a].weight, 0);
    for (const a of ACTS) expect((counts.get(a) ?? 0) / total).toBeCloseTo(IDLE.acts[a].weight / weights, 1);
    expect(mirrored / sided).toBeCloseTo(0.5, 1);
  });

  it('blinks on its own interval with occasional doubles', () => {
    const gaps: number[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      const list = blinks(run(seed, 60));
      for (let i = 1; i < list.length; i++) gaps.push(list[i]! - list[i - 1]!);
    }
    const doubles = gaps.filter((g) => Math.abs(g - IDLE.blink.doubleBlinkGapSeconds) < 2 * DT).length;
    expect(gaps.every((g) => Math.abs(g - 0.28) < 2 * DT || g >= 2.2 - 2 * DT)).toBe(true);
    expect(doubles / gaps.length).toBeGreaterThan(0.12);
    expect(doubles / gaps.length).toBeLessThan(0.3);
  });

  it('never blinks while a daydream has the blinds down', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const events = run(seed, 60);
      const dreams = acts(events).filter((a) => a.e.name === 'daydream');
      for (const b of blinks(events)) {
        for (const d of dreams) expect(b > d.t && b < d.t + IDLE.acts.daydream.seconds - DT).toBe(false);
      }
    }
  });

  it('emits nothing while not standing, and restarts the schedule on stopping', () => {
    const events = run(7, 30, (t) => t > 20);
    expect(events.filter((x) => x.t <= 20)).toEqual([]);
    const first = acts(events)[0]!;
    expect(first.t - 20).toBeGreaterThanOrEqual(1);
    expect(first.t - 20).toBeLessThanOrEqual(4 + 2 * DT);
  });

  it('gives independently seeded characters different schedules', () => {
    const a = acts(run(1, 60)).map((x) => x.t);
    const b = acts(run(2, 60)).map((x) => x.t);
    expect(a).not.toEqual(b);
    expect(a[0]).not.toBeCloseTo(b[0]!, 1);
  });
});
