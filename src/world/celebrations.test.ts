import { expect, test } from 'vitest';
import { RemoteRoom, type Room } from '../net/retroRoom';
import type { RoomView } from '../net/room';
import { project, type PlayerView } from '../retro/project';
import { A, add, as, B, clustered, EVERYONE, F, goTo, play, room, testCtx } from '../retro/testkit';
import type { Actor, Ctx, PlayerId, RetroEvent } from '../retro/types';
import { beats, followBeats, type Beat } from './celebrations';

type State = ReturnType<typeof room>;
type Step = readonly [Actor, RetroEvent];

/** The beats `viewer` sees as `steps` are applied one after another, a view after each. */
function seen(s: State, ctx: Ctx, viewer: PlayerId, ...steps: readonly Step[]): Beat[] {
  let at = s;
  return steps.flatMap((step) => {
    const next = play(at, ctx, step);
    const out = beats(project(at, viewer), project(next, viewer));
    at = next;
    return [...out];
  });
}

const advance: Step = [as(F), { type: 'phase/advance' }];
const back: Step = [as(F), { type: 'phase/back' }];
const reveal: Step = [as(F), { type: 'cards/reveal', force: true }];
const finish: Step = [as(F), { type: 'retro/finish', header: '' }];

test('each beat comes once, to everyone', () => {
  const ctx = testCtx();
  for (const viewer of EVERYONE) {
    expect(seen(goTo(room(ctx), ctx, 'gather'), ctx, viewer, add(A, 'one'), reveal, add(B, 'two'), reveal)).toEqual(['reveal', 'reveal']);
    expect(seen(room(ctx), ctx, viewer, [as(F), { type: 'moods/close' }], advance)).toEqual(['moods']);
    expect(seen(goTo(room(ctx), ctx, 'vote'), ctx, viewer, [as(F), { type: 'voting/close' }], advance)).toEqual(['votes']);
    expect(seen(goTo(room(ctx), ctx, 'actions'), ctx, viewer, finish)).toEqual(['finish']);
  }
});

test('a finish after a reopen counts again', () => {
  const ctx = testCtx();
  expect(seen(goTo(room(ctx), ctx, 'actions'), ctx, A, finish, back, finish)).toEqual(['finish', 'finish']);
});

test('a mood check the move to the next stop closes has no beat, and leaving the vote open has none', () => {
  const ctx = testCtx();
  const open = room(ctx);
  expect(project(play(open, ctx, advance), A).mood.kind).toBe('closed');
  expect(seen(open, ctx, A, advance)).toEqual([]);
  expect(seen(goTo(open, ctx, 'vote'), ctx, A, advance)).toEqual([]);
});

test('the first view has none, whatever it holds', () => {
  const ctx = testCtx();
  const { s } = clustered(ctx);
  for (const at of [s, goTo(s, ctx, 'done')]) expect(beats(null, project(at, A))).toEqual([]);
});

test('nothing one player does is a beat, on their own screen or anyone else\'s', () => {
  const ctx = testCtx();
  const { s, t1 } = clustered(ctx);
  for (const viewer of [A, B]) {
    expect(seen(goTo(room(ctx), ctx, 'gather'), ctx, viewer, add(A, 'mine'))).toEqual([]);
    expect(seen(room(ctx), ctx, viewer, [as(A), { type: 'mood/log', mood: 2 }])).toEqual([]);
    expect(seen(goTo(s, ctx, 'vote'), ctx, viewer, [as(A), { type: 'vote/cast', theme: t1 }])).toEqual([]);
  }
  const view = project(goTo(room(ctx), ctx, 'gather'), B);
  expect(beats(view, { ...view, pending: { ...view.pending, well: 4 }, pendingAt: 9_000 })).toEqual([]);
});

test('a welcome starts over: what happened while the connection was down is not played, and the next beat is', () => {
  const ctx = testCtx();
  const start = goTo(room(ctx), ctx, 'vote');
  const closed = play(start, ctx, [as(F), { type: 'voting/close' }]);
  const listeners = new Set<() => void>();
  let view: Pick<RoomView, 'spawn' | 'retro'> = { spawn: { x: 0, z: 0 }, retro: null };
  const update = (next: Partial<typeof view>) => {
    view = { ...view, ...next };
    for (const l of listeners) l();
  };
  const heard: Beat[] = [];
  const stop = followBeats({ getView: () => view as RoomView, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)) }, (beat) => heard.push(beat));
  const remote = new RemoteRoom(() => 'sent', project(start, A));
  const receive = (next: PlayerView) => remote.receive({ type: 'view', version: 1, view: next });

  update({ retro: remote as Room });
  update({ spawn: { x: 0, z: 0 } });
  receive(project(closed, A));
  expect(heard).toEqual([]);
  receive(project(goTo(closed, ctx, 'done'), A));
  expect(heard).toEqual(['finish']);
  stop();
  receive(project(start, A));
  receive(project(closed, A));
  expect(heard).toEqual(['finish']);
});
