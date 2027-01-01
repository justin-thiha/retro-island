import { describe, expect, test } from 'vitest';
import { formatCarry, parseCarry } from './carry';
import { buildNotes, formatNotes } from './notes';
import { formatPrevious, parsePrevious, samePrevious } from './previous';
import { project } from './project';
import { A, as, attempt, B, dueOn, F, goTo, outcome, ownedBy, play, room, testCtx } from './testkit';
import { TODO_KINDS, type Action, type ActionDue, type ActionOwner, type PreviousInput, type PrevStatus, type RetroState } from './types';

type Ctx = ReturnType<typeof testCtx>;

const previousSet = (...items: PreviousInput[]) => [as(F), { type: 'previous/set', items }] as const;
/** A room in review with these signposts up. */
function review(...items: PreviousInput[]) {
  const ctx = testCtx();
  return { ctx, s: goTo(play(room(ctx), ctx, previousSet(...items)), ctx, 'review') };
}
const mark = (s: RetroState, ctx: Ctx, i: number, status: PrevStatus) => play(s, ctx, [as(A), { type: 'previous/mark', id: s.previous[i]!.id, status }]);
const exported = (s: RetroState, ctx: Ctx) => formatNotes(project(goTo(s, ctx, 'done'), F), 'Team page', '2026-12-18');
const carryBlock = (notes: string) => notes.slice(notes.indexOf('Carry forward:\n')).split('\n').filter((l) => l !== '').slice(1);
/** The export pasted into a new room, as the facilitator does. */
function nextRetro(notes: string) {
  const read = parsePrevious(notes);
  if (!read.ok) throw new Error(JSON.stringify(read.error));
  return review(...read.value);
}
const said = ({ outcome, kind, owner, due }: Action) => ({ outcome, kind, owner, due });

test('a carry line reads back as it was written', () => {
  for (const text of ['Pair on triage', 'Ship smaller | faster', 'a \\| b \\', '| leading', 'x'.repeat(280)])
    for (const ownerHint of ['the team', 'Sam', 'Sam | Kit', '-'])
      for (const due of ['next retro', '2026-12-20', '-'])
        for (const kind of TODO_KINDS)
          for (const waited of [0, 1, 999]) {
            const item = { text, ownerHint, due, kind, waited };
            expect(parseCarry(formatCarry(item))).toEqual(item);
          }
});

test('every owner, due and kind an action can have comes back through the export, the paste and Still relevant', () => {
  const owners: readonly ActionOwner[] = [{ kind: 'team' }, ownedBy(B), { kind: 'outside', name: 'Sam | infra' }, { kind: 'none' }];
  const dues: readonly ActionDue[] = [{ kind: 'next-retro' }, dueOn('2026-12-20'), { kind: 'none' }];
  // Twelve at a time: the most signposts a room takes.
  for (const kind of TODO_KINDS) {
    const ctx = testCtx();
    const drafts = owners.flatMap((owner) => dues.map((due) => ({ type: 'action/draft', outcome: `${owner.kind} ${due.kind}`, kind, owner, due }) as const));
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, ...drafts.map((d) => [as(A), d] as const));
    const next = nextRetro(exported(s, ctx));
    const kept = next.s.previous.reduce((state, _, i) => mark(state, next.ctx, i, { kind: 'carried' }), next.s);
    expect(kept.actions.map(said)).toEqual(s.actions.map(said));
  }
});

describe('the Carry forward lines', () => {
  test('list open actions and experiments, and leave out insights, done and dropped items', () => {
    const { ctx, s } = review(
      { text: 'Finished', ownerHint: '', due: '' },
      { text: 'Stopped', ownerHint: '', due: '', kind: 'experiment' },
      { text: 'Kept', ownerHint: 'Sam', due: '-', kind: 'experiment', waited: 1 },
      { text: 'Nobody marked it', ownerHint: 'Ana', due: 'next sprint', waited: 4 },
    );
    let marked = mark(mark(mark(s, ctx, 0, { kind: 'done' }), ctx, 1, { kind: 'done', dropped: true }), ctx, 2, { kind: 'carried' });
    marked = play(goTo(marked, ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'New one' }], [as(A), { type: 'action/draft', outcome: 'Learned', kind: 'insight' }], [as(A), { type: 'action/draft', outcome: '' }]);
    const notes = exported(marked, ctx);
    expect(carryBlock(notes)).toEqual([
      'Nobody marked it | Ana | next retro | action | retros waited: 5',
      'Kept | Sam | - | experiment | retros waited: 2',
      'New one | the team | next retro | action | retros waited: 0',
    ]);
    expect(notes).toContain('- Stopped: dropped');
  });

  test('keep an outcome that looks like a heading, and stop at a real one', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, ...['## Fix the build', 'After it'].map((outcome) => [as(A), { type: 'action/draft', outcome }] as const));
    const read = parsePrevious(`${exported(s, ctx)}\n## Our own section\nSomething else`);
    expect(read.ok && read.value.map((p) => p.text)).toEqual(['## Fix the build', 'After it']);
  });

  test('put the longest wait first, whatever order the items came in', () => {
    const { ctx, s } = review({ text: 'young', ownerHint: 'Sam', due: '' }, { text: 'old', ownerHint: 'Kit', due: '', waited: 3 });
    const kept = mark(mark(s, ctx, 0, { kind: 'carried' }), ctx, 1, { kind: 'carried' });
    expect(buildNotes(project(kept, F), '', '').open.map((i) => [i.outcome, i.waited])).toEqual([['old', 4], ['young', 1]]);
  });

  test('leave out an item whose draft the team took off the summit', () => {
    const { ctx, s } = review({ text: 'Not after all', ownerHint: '', due: '' });
    const kept = goTo(mark(s, ctx, 0, { kind: 'carried' }), ctx, 'actions');
    expect(exported(play(kept, ctx, [as(A), { type: 'action/remove', id: kept.actions[0]!.id }]), ctx)).not.toContain('Carry forward');
  });

  test('are left out when nothing is open', () => {
    const { ctx, s } = review({ text: 'Finished', ownerHint: '', due: '' });
    expect(exported(mark(s, ctx, 0, { kind: 'done' }), ctx)).not.toContain('Carry forward');
  });

  test('age by one each retro an item is kept, re-scoped included', () => {
    const ctx = testCtx();
    let next = nextRetro(exported(play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Slow one' }]), ctx));
    for (const [age, status] of [[0, { kind: 'carried' }], [1, { kind: 'rescoped', outcome: 'Slower one', ownerHint: '', due: null }], [2, { kind: 'carried' }]] as const) {
      expect(next.s.previous[0]).toMatchObject({ waited: age });
      next = nextRetro(exported(mark(next.s, next.ctx, 0, status), next.ctx));
    }
    expect(next.s.previous[0]).toMatchObject({ text: 'Slower one', waited: 3 });
  });

  test('paste alone, with lines typed above them, and hand-edited to the short form', () => {
    const line = 'Pair on triage | the team | next retro | experiment | retros waited: 1';
    const item = { text: 'Pair on triage', ownerHint: 'the team', due: 'next retro', kind: 'experiment', waited: 1 };
    expect(parsePrevious(line)).toEqual({ ok: true, value: [item] });
    expect(parsePrevious(`Typed first | Ana\n\ncarry forward:\n${line}\nTyped after`)).toEqual({
      ok: true,
      value: [{ text: 'Typed first', ownerHint: 'Ana', due: '' }, item, { text: 'Typed after', ownerHint: '', due: '' }],
    });
  });

  test('an outcome that reads like the old export\u2019s last line is kept, with everything above it', () => {
    const outcomes = ['Ship | faster', 'Write docs', 'Next facilitator: agree a rota'];
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, ...outcomes.map((outcome) => [as(A), { type: 'action/draft', outcome }] as const));
    expect(nextRetro(exported(s, ctx)).s.previous.map((p) => p.text)).toEqual(outcomes);
  });

  test('a copy cut off at the heading falls back to the tables, and a purpose that reads like the heading changes nothing', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'room/purpose', text: 'Carry forward:' }]);
    const notes = exported(play(goTo(s, ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Write docs' }]), ctx);
    const cut = notes.slice(0, notes.lastIndexOf('Carry forward:') + 'Carry forward:'.length);
    for (const paste of [notes, cut]) {
      const read = parsePrevious(paste);
      expect(read.ok && read.value.map((p) => p.text)).toEqual(['Write docs']);
    }
  });

  test('a carry line mistyped by hand is an error, never a quiet loss of its kind and age', () => {
    for (const end of ['experiment | retro waited: 3', 'experiment | retros waited 3', 'experiments | retros waited: 3', 'experiment | retros waited: 1000']) {
      expect(parsePrevious(`A | Ana | next retro | ${end}`)).toEqual({ ok: false, error: [{ kind: 'broken-carry', line: 1 }] });
    }
  });

  test('an outcome longer than a typed line may be still pastes, and one past the room\u2019s limit does not', () => {
    const line = (n: number) => formatCarry({ text: 'x'.repeat(n), ownerHint: '-', due: '-', kind: 'action', waited: 0 });
    expect(parsePrevious(line(280)).ok).toBe(true);
    expect(parsePrevious(line(281))).toEqual({ ok: false, error: [{ kind: 'part-too-long', line: 1 }] });
  });
});

describe('Still relevant', () => {
  test('gives an item back to the player in the room it names, and to someone outside otherwise', () => {
    const { ctx, s } = review({ text: 'a', ownerHint: 'ana', due: '' }, { text: 'b', ownerHint: 'Sam', due: '' });
    const kept = mark(mark(s, ctx, 0, { kind: 'carried' }), ctx, 1, { kind: 'carried' });
    expect(kept.actions.map((a) => a.owner)).toEqual([ownedBy(A), { kind: 'outside', name: 'Sam' }]);
    expect(buildNotes(project(kept, F), '', '').open.filter((i) => i.outside).map((i) => i.owner)).toEqual(['Sam']);
  });

  test('a removed player\u2019s name is someone outside', () => {
    const { ctx, s } = review({ text: 'a', ownerHint: 'Ana', due: '' });
    const gone = play(s, ctx, [as(F), { type: 'player/remove', player: A }], [as(B), { type: 'previous/mark', id: s.previous[0]!.id, status: { kind: 'carried' } }]);
    expect(gone.actions[0]!.owner).toEqual({ kind: 'outside', name: 'Ana' });
  });

  test('on an experiment whose draft became an insight brings back an experiment', () => {
    const { ctx, s } = review({ text: 'Trial', ownerHint: '', due: '', kind: 'experiment' });
    const kept = goTo(mark(s, ctx, 0, { kind: 'carried' }), ctx, 'actions');
    const learned = play(kept, ctx, [as(A), { type: 'action/edit', id: kept.actions[0]!.id, patch: { kind: 'insight' } }]);
    expect(mark(goTo(learned, ctx, 'review'), ctx, 0, { kind: 'carried' }).actions).toMatchObject([{ kind: 'experiment', stage: 'draft' }]);
  });
});

test('dropping an experiment takes its draft away', () => {
  const { ctx, s } = review({ text: 'Trial', ownerHint: '', due: '', kind: 'experiment' });
  const dropped = mark(mark(s, ctx, 0, { kind: 'carried' }), ctx, 0, { kind: 'done', dropped: true });
  expect(dropped.actions).toEqual([]);
  expect(dropped.previous[0]!.status).toEqual({ kind: 'done', dropped: true });
});

test('an age no carry line can hold is refused', () => {
  const ctx = testCtx();
  const s = room(ctx);
  for (const [waited, want] of [[0, 'ok'], [999, 'ok'], [1000, 'invalid-text'], [-1, 'invalid-text'], [1.5, 'invalid-text']] as const) {
    expect(outcome(attempt(s, ctx, as(F), { type: 'previous/set', items: [{ text: 'a', ownerHint: '', due: '', waited }] }))).toBe(want);
  }
});

test('setup shows the signposts that are up as lines that change nothing', () => {
  const items: readonly PreviousInput[] = [
    { text: 'Plain', ownerHint: 'Ana', due: '' },
    { text: 'Smaller | faster', ownerHint: '', due: '' },
    { text: 'Trial', ownerHint: '', due: 'next sprint', kind: 'experiment' },
    { text: 'Waited', ownerHint: '-', due: '-', kind: 'action', waited: 3 },
    { text: 'x'.repeat(280), ownerHint: '', due: '' },
  ];
  const shown = formatPrevious(items);
  expect(shown.split('\n').slice(0, 2)).toEqual(['Plain | Ana', 'Smaller \\| faster | the team | next retro | action | retros waited: 0']);
  const read = parsePrevious(shown);
  expect(read.ok && samePrevious(read.value, items)).toBe(true);
  expect(samePrevious(items, [{ ...items[0]!, waited: 1 }, ...items.slice(1)])).toBe(false);
});
