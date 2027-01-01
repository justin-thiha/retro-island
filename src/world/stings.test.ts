import { expect, test } from 'vitest';
import { STING_S, type Sting } from '../app/sound';
import { project } from '../retro/project';
import { A, add, as, B, C, clustered, F, goTo, play, room, testCtx } from '../retro/testkit';
import type { Actor, Ctx, PlayerId, RetroEvent } from '../retro/types';
import { fakeRoom } from './fakeRoom';
import { cues, followStings, stings } from './stings';

type State = ReturnType<typeof room>;
type Step = readonly [Actor, RetroEvent];

/** What `viewer` hears as `steps` are applied one after another, a view after each. */
function heard(s: State, ctx: Ctx, viewer: PlayerId, ...steps: readonly Step[]) {
  let at = s;
  return steps.flatMap((step) => {
    const next = play(at, ctx, step);
    const out = stings(project(at, viewer), project(next, viewer));
    at = next;
    return out;
  });
}

const advance: Step = [as(F), { type: 'phase/advance' }];
const back: Step = [as(F), { type: 'phase/back' }];
const reveal: Step = [as(F), { type: 'cards/reveal', force: true }];

test('each phase change has its sting: a cover for the start, vote and the finish, a banner for the rest', () => {
  const ctx = testCtx();
  const onEntering = (from: State, step: Step) => heard(from, ctx, A, step).map((b) => b.sting);
  const start = room(ctx);
  const at = (phase: Parameters<typeof goTo>[2]) => goTo(start, ctx, phase);

  expect(onEntering(at('context'), advance)).toEqual(['cover']);
  expect(onEntering(at('review'), advance)).toEqual(['banner']);
  expect(onEntering(at('gather'), advance)).toEqual(['banner']);
  expect(onEntering(at('cluster'), advance)).toEqual(['cover']);
  expect(onEntering(at('vote'), advance)).toEqual(['banner']);
  expect(onEntering(at('actions'), [as(F), { type: 'retro/finish', header: '' }])).toEqual(['cover', 'celebrate']);

  expect(onEntering(at('review'), back)).toEqual(['banner']);
  expect(onEntering(play(at('review'), ctx, back), advance)).toEqual(['banner']);
  expect(onEntering(at('actions'), back)).toEqual(['cover']);
  expect(onEntering(at('done'), back)).toEqual(['banner']);
});

test('a reveal flips once per card, rising from the first step again each batch, the same for author and non-author', () => {
  const ctx = testCtx();
  const s = goTo(room(ctx), ctx, 'gather');
  const steps = [add(A, 'one'), add(A, 'two'), add(B, 'three'), reveal, add(B, 'four'), add(B, 'five'), reveal];
  const expected = [0, 1, 2, 0, 1].map((step) => ({ sting: 'flip', step }));
  for (const viewer of [A, B, C, F]) expect(heard(s, ctx, viewer, ...steps), viewer).toEqual(expected);
});

test('closing the mood check or the vote celebrates', () => {
  const ctx = testCtx();
  expect(heard(room(ctx), ctx, A, [as(F), { type: 'moods/close' }])).toEqual([{ sting: 'celebrate' }]);
  expect(heard(goTo(room(ctx), ctx, 'vote'), ctx, A, [as(F), { type: 'voting/close' }])).toEqual([{ sting: 'celebrate' }]);
});

test('the first view is silent, whatever it holds', () => {
  const ctx = testCtx();
  const { s } = clustered(ctx);
  expect(stings(null, project(s, A))).toEqual([]);
  expect(stings(null, project(goTo(s, ctx, 'done'), A))).toEqual([]);
});

test('no one player can be heard: writing, pending counts, logging a mood and casting a vote are silent', () => {
  const ctx = testCtx();
  const gather = goTo(room(ctx), ctx, 'gather');
  const { s, t1 } = clustered(ctx);
  const vote = goTo(s, ctx, 'vote');
  for (const viewer of [A, B]) {
    expect(heard(gather, ctx, viewer, add(A, 'mine')), 'a card').toEqual([]);
    expect(heard(room(ctx), ctx, viewer, [as(A), { type: 'mood/log', mood: 2 }]), 'a mood').toEqual([]);
    const cast: Step = [as(A), { type: 'vote/cast', theme: t1 }];
    expect(heard(vote, ctx, viewer, cast, cast, cast), 'the last pebble').toEqual([]);
  }
  const view = project(gather, B);
  expect(stings(view, { ...view, pending: { ...view.pending, well: 4 }, pendingAt: 9_000 }), 'a pending refresh').toEqual([]);
});

const flips = (n: number) => Array.from({ length: n }, (_, step) => ({ sting: 'flip' as const, step }));

test('cues of one view follow each other without overlapping', () => {
  expect(cues([])).toEqual([]);
  expect(cues([{ sting: 'cover' }, { sting: 'celebrate' }])).toEqual([
    { sting: 'cover', delayS: 0 },
    { sting: 'celebrate', delayS: STING_S.cover },
  ]);
  const mixed = cues([{ sting: 'banner' }, ...flips(2)]);
  expect(mixed.map((c) => c.sting)).toEqual(['banner', 'flip', 'flip']);
  expect(mixed[1]!.delayS).toBeCloseTo(STING_S.banner);
});

// motion.json `reveal`: a card every 110 ms, 420 ms a flip, the whole batch within 2 s.
test('flips keep the reveal rhythm, closing up evenly so a big batch ends with the cards', () => {
  const three = cues(flips(3)).map((c) => c.delayS);
  expect(three[0]).toBe(0);
  expect(three[1]).toBeCloseTo(0.11);
  expect(three[2]).toBeCloseTo(0.22);

  const forty = cues(flips(40)).map((c) => c.delayS);
  expect(forty.at(-1)! + 0.42).toBeCloseTo(2);
  expect(forty[20]! - forty[19]!).toBeCloseTo(forty[1]! - forty[0]!);
});

test('joining and reconnecting are silent, and every view between them is heard', () => {
  const ctx = testCtx();
  const start = room(ctx);
  const at = (phase: Parameters<typeof goTo>[2]) => project(goTo(start, ctx, phase), A);
  const server = fakeRoom();
  const played: Sting[] = [];
  const stop = followStings(server.client, (sting) => played.push(sting) > 0);

  server.welcome();
  server.receive(at('review'));
  expect(played, 'on joining').toEqual([]);

  server.receive(at('gather'));
  server.rosterChange();
  server.receive(at('cluster'));
  server.receive(at('vote'));
  expect(played).toEqual(['banner', 'banner', 'cover']);

  server.welcome();
  server.receive(at('actions'));
  expect(played, 'on reconnecting').toHaveLength(3);
  server.receive(at('done'));
  expect(played.slice(3)).toEqual(['cover', 'celebrate']);

  stop();
  server.receive(at('context'));
  expect(played).toHaveLength(5);
});

test('a room already joined is followed from the view it holds', () => {
  const ctx = testCtx();
  const start = room(ctx);
  const server = fakeRoom();
  server.welcome();
  server.receive(project(goTo(start, ctx, 'vote'), A));
  const played: Sting[] = [];
  followStings(server.client, (sting) => played.push(sting) > 0);
  expect(played).toEqual([]);
  server.receive(project(goTo(start, ctx, 'actions'), A));
  expect(played).toEqual(['banner']);
});
