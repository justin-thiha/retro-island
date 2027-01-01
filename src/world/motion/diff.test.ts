import { expect, test } from 'vitest';
import motion from '../../../art/motion/motion.json';
import { project, type PlayerView } from '../../retro/project';
import { A, add, as, B, C, clustered, EVERYONE, F, goTo, play, room, testCtx, tick } from '../../retro/testkit';
import type { Actor, Ctx, PlayerId, PrevStatus, RetroEvent } from '../../retro/types';
import { DURATION_MS, MEANINGFUL, motionKey, motions, undone, type MotionKind } from './diff';

type State = ReturnType<typeof room>;
type Step = readonly [Actor, RetroEvent];

/** What `viewer` sees move when `steps` arrive as one change of view. */
const moved = (s: State, ctx: Ctx, viewer: PlayerId, ...steps: readonly Step[]) => motions(project(s, viewer), project(play(s, ctx, ...steps), viewer));
const keys = (...args: Parameters<typeof moved>) => moved(...args).map((m) => m.key);
const reveal: Step = [as(F), { type: 'cards/reveal', force: true }];

test('the first view starts nothing, whatever it holds, and an unchanged one starts nothing either', () => {
  const ctx = testCtx();
  const { s, t1 } = clustered(ctx);
  const voted = play(goTo(s, ctx, 'vote'), ctx, [as(A), { type: 'vote/cast', theme: t1 }]);
  for (const viewer of EVERYONE) {
    const view = project(voted, viewer);
    expect(motions(null, view)).toEqual([]);
    expect(motions(view, view)).toEqual([]);
  }
});

test('the writer sees their own card land at once, and the others only see blocks at the next count, all together', () => {
  const ctx = testCtx();
  let s = play(goTo(room(ctx), ctx, 'gather'), ctx, tick);
  const wrote = [add(A, 'one'), add(A, 'two'), add(C, 'three', 'improve')];
  const after = play(s, ctx, wrote[0]!);
  expect(motions(project(s, A), project(after, A))).toEqual([{ key: motionKey('land', after.drafts[0]!.id), kind: 'land', delayMs: 0 }]);
  expect(moved(s, ctx, B, ...wrote)).toEqual([]);

  s = play(s, ctx, ...wrote);
  ctx.now += 30_000;
  const landed = moved(s, ctx, B, tick);
  expect(landed.map((m) => m.key)).toEqual([motionKey('land', 'well', 0), motionKey('land', 'well', 1), motionKey('land', 'improve', 0)]);
  expect(new Set(landed.map((m) => m.delayMs))).toEqual(new Set([0]));
  expect(keys(s, ctx, A, tick)).toEqual([motionKey('land', 'improve', 0)]);
});

test('a reveal flips each new card once, column by column in the order the server sent, on the rhythm of motion.json', () => {
  const ctx = testCtx(3);
  const first = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'old'), reveal);
  const s = play(first, ctx, ...[1, 2, 3, 4].flatMap((n) => [add(A, `a${n}`, 'improve'), add(B, `b${n}`)]));
  const [prev, next] = [project(s, C), project(play(s, ctx, reveal), C)];
  const fresh = next.cards.filter((c) => c.text !== 'old');
  const flips = motions(prev, next).filter((m) => m.kind === 'flip');
  expect(flips.map((m) => m.key)).toEqual(['well', 'improve'].flatMap((column) => fresh.filter((c) => c.column === column).map((c) => motionKey('flip', c.id))));
  flips.forEach((m, i) => expect(m.delayMs).toBeCloseTo(i * motion.reveal.gapMs));
  expect(motions(prev, next)).toEqual(motions(prev, next));
});

test('a big batch has flipped by maxTotalMs', () => {
  const ctx = testCtx();
  const s = play(goTo(room(ctx), ctx, 'gather'), ctx, ...EVERYONE.flatMap((p) => Array.from({ length: 9 }, (_, n) => add(p, `${p}${n}`))));
  const last = moved(s, ctx, A, reveal).at(-1)!;
  expect(last.delayMs + motion.reveal.flipMs).toBeCloseTo(motion.reveal.maxTotalMs);
});

test('only your own pebble settles while voting is open, and the close is left alone', () => {
  const ctx = testCtx();
  const { s, t1 } = clustered(ctx);
  const vote = goTo(s, ctx, 'vote');
  const cast: Step = [as(A), { type: 'vote/cast', theme: t1 }];
  expect(moved(vote, ctx, A, cast)).toEqual([{ key: motionKey('settle', t1, 0), kind: 'settle', delayMs: 0 }]);
  expect(keys(play(vote, ctx, cast), ctx, A, cast)).toEqual([motionKey('settle', t1, 1)]);
  expect(moved(vote, ctx, B, cast), 'spent went up').toEqual([]);
  const voted = play(vote, ctx, cast);
  expect(moved(voted, ctx, A, [as(A), { type: 'vote/take', theme: t1 }])).toEqual([]);
  for (const viewer of [A, B]) expect(moved(voted, ctx, viewer, [as(F), { type: 'voting/close' }])).toEqual([]);
});

test('a card grows on the theme it joins, for everyone, and leaving one is no motion', () => {
  const ctx = testCtx();
  const { s, card, t2 } = clustered(ctx);
  const id = card('ana one');
  for (const viewer of EVERYONE) expect(moved(s, ctx, viewer, [as(A), { type: 'card/assign', card: id, theme: t2 }])).toEqual([{ key: motionKey('grow', id), kind: 'grow', delayMs: 0 }]);
  expect(moved(s, ctx, B, [as(A), { type: 'card/assign', card: id, theme: null }])).toEqual([]);
});

test('a flag unfurls when it is planted, not while it is a draft', () => {
  const ctx = testCtx();
  const s = goTo(room(ctx), ctx, 'actions');
  const draft: Step = [as(A), { type: 'action/draft', outcome: 'Try it' }];
  expect(moved(s, ctx, B, draft)).toEqual([]);
  const drafted = play(s, ctx, draft);
  const { id } = drafted.actions[0]!;
  expect(moved(drafted, ctx, B, [as(A), { type: 'action/plant', id }])).toEqual([{ key: motionKey('unfurl', id), kind: 'unfurl', delayMs: 0 }]);
});

test('a done post topples, a carried one is carried, and no other mark moves one', () => {
  const ctx = testCtx();
  const s = goTo(play(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'old', ownerHint: '', due: '' }] }]), ctx, 'review');
  const { id } = s.previous[0]!;
  const mark = (status: PrevStatus): Step => [as(A), { type: 'previous/mark', id, status }];
  const done = mark({ kind: 'done' });
  expect(keys(s, ctx, B, done)).toEqual([motionKey('topple', id)]);
  expect(keys(s, ctx, B, mark({ kind: 'carried' }))).toEqual([motionKey('carry', id)]);
  expect(keys(play(s, ctx, done), ctx, B, mark({ kind: 'open' }))).toEqual([]);
});

test('each new log catches, up to the ones the fire draws, and the close is quiet', () => {
  const ctx = testCtx();
  const s = room(ctx);
  expect(keys(s, ctx, B, [as(A), { type: 'mood/log', mood: 2 }])).toEqual([motionKey('catch', 0)]);
  const all = EVERYONE.map((p): Step => [as(p), { type: 'mood/log', mood: 1 }]);
  expect(moved(play(s, ctx, ...all), ctx, B, [as(F), { type: 'moods/close' }])).toEqual([]);
  const at = (logged: number): PlayerView => ({ ...project(s, A), mood: { kind: 'open', logged, mine: null } });
  expect(motions(at(22), at(30)).map((m) => m.key)).toEqual([motionKey('catch', 22), motionKey('catch', 23)]);
});

/** The motions `cause` starts for `viewer` that `after` then undoes. */
function cut(s: State, ctx: Ctx, viewer: PlayerId, cause: readonly Step[], ...after: readonly Step[]) {
  const mid = play(s, ctx, ...cause);
  const started = motions(project(s, viewer), project(mid, viewer));
  expect(started).not.toEqual([]);
  expect(started.filter((m) => undone(m.key, project(mid, viewer)))).toEqual([]);
  const end = project(play(mid, ctx, ...after), viewer);
  return started.map((m) => m.key).filter((key) => undone(key, end));
}

test('a post marked again is no longer what its motion says, an unmarked or a removed one neither', () => {
  const ctx = testCtx();
  const previous = (...items: string[]): Step => [as(F), { type: 'previous/set', items: items.map((text) => ({ text, ownerHint: '', due: '' })) }];
  const s = goTo(play(room(ctx), ctx, previous('old', 'older')), ctx, 'review');
  const [one, two] = s.previous.map((p) => p.id);
  const mark = (id: typeof one, kind: 'open' | 'done' | 'carried'): Step => [as(A), { type: 'previous/mark', id: id!, status: { kind } }];
  const { topple, carry } = { topple: motionKey('topple', one!), carry: motionKey('carry', one!) };
  for (const kind of ['open', 'carried'] as const) expect(cut(s, ctx, B, [mark(one, 'done')], mark(one, kind))).toEqual([topple]);
  for (const kind of ['open', 'done'] as const) expect(cut(s, ctx, B, [mark(one, 'carried')], mark(one, kind))).toEqual([carry]);
  expect(cut(s, ctx, B, [mark(one, 'done')], mark(two, 'done'))).toEqual([]);
  expect(undone(topple, { ...project(s, B), previous: [] })).toBe(true);
});

test('a pebble taken back is undone and the ones under it are not, and closing the vote undoes them all', () => {
  const ctx = testCtx();
  const { s, t1 } = clustered(ctx);
  const vote = goTo(s, ctx, 'vote');
  const cast: Step = [as(A), { type: 'vote/cast', theme: t1 }];
  expect(cut(vote, ctx, A, [cast, cast], [as(A), { type: 'vote/take', theme: t1 }])).toEqual([motionKey('settle', t1, 1)]);
  expect(cut(vote, ctx, A, [cast, cast], [as(F), { type: 'voting/close' }])).toEqual([motionKey('settle', t1, 0), motionKey('settle', t1, 1)]);
});

test('a flag removed is undone, and one edited is not', () => {
  const ctx = testCtx();
  const s = goTo(room(ctx), ctx, 'actions');
  const plant: Step = [as(A), { type: 'action/draft', outcome: 'Try it', plant: true }];
  const { id } = play(s, { ...ctx, ids: () => 'flag' }, plant).actions[0]!;
  const again = () => ({ ...ctx, ids: () => 'flag' });
  expect(cut(s, again(), B, [plant], [as(A), { type: 'action/remove', id }])).toEqual([motionKey('unfurl', id)]);
  expect(cut(s, again(), B, [plant], [as(A), { type: 'action/edit', id, patch: { outcome: 'Try it twice' } }])).toEqual([]);
});

test('a card taken off its theme is undone, and one that moves on is not', () => {
  const ctx = testCtx();
  const { s, card, t1, t2 } = clustered(ctx);
  const id = card('ana one');
  const put = (theme: typeof t1 | null): Step => [as(A), { type: 'card/assign', card: id, theme }];
  expect(cut(s, ctx, B, [put(t2)], put(null))).toEqual([motionKey('grow', id)]);
  expect(cut(s, ctx, B, [put(t2)], put(t1))).toEqual([]);

  const gather = play(goTo(room(ctx), ctx, 'gather'), ctx, tick);
  expect(cut(gather, ctx, A, [add(A, 'one')], reveal)).toEqual([]);
  expect(cut(play(gather, ctx, add(A, 'one')), ctx, B, [reveal], [as(F), { type: 'phase/advance' }])).toEqual([]);
  expect(cut(room(ctx), ctx, B, [[as(A), { type: 'mood/log', mood: 2 }]], [as(F), { type: 'moods/close' }])).toEqual([]);
});

test('every motion but the flip is over within 600 ms, and Low keeps the three that carry meaning', () => {
  for (const [kind, ms] of Object.entries(DURATION_MS)) if (kind !== 'flip') expect(ms, kind).toBeLessThan(600);
  expect(DURATION_MS.flip).toBe(820);
  expect([...MEANINGFUL].sort()).toEqual<MotionKind[]>(['flip', 'land', 'settle']);
});
