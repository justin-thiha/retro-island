import { describe, expect, test } from 'vitest';
import { project } from '../../../retro/project';
import { A, B, F, add, as, goTo, play, room, testCtx, tick } from '../../../retro/testkit';
import type { PlayerView } from '../../../retro/project';
import { gatherColumns } from './columns';

function drafted() {
  const ctx = testCtx(7);
  const s = play(
    goTo(room(ctx), ctx, 'gather'),
    ctx,
    add(A, 'ana well'),
    add(A, 'ana ask', 'ask'),
    add(B, 'ben well'),
    add(B, 'ben improve', 'improve'),
    add(B, 'ben well two'),
    tick,
  );
  return { ctx, s };
}

const byId = (view: PlayerView) => {
  const [well, improve, ask] = gatherColumns(view);
  return { well: well!, improve: improve!, ask: ask! };
};
const texts = (cards: readonly { card: { text: string } }[]) => cards.map((c) => c.card.text);

describe('gatherColumns', () => {
  test('before a reveal a viewer holds their own drafts and only counts of everyone else', () => {
    const { s } = drafted();
    const ana = byId(project(s, A));
    expect(ana.well).toMatchObject({ revealed: [], drafts: [expect.objectContaining({ text: 'ana well' })], faceDown: 2 });
    expect(ana.improve).toMatchObject({ revealed: [], drafts: [], faceDown: 1 });
    expect(ana.ask.drafts.map((d) => d.text)).toEqual(['ana ask']);
    expect(ana.ask.faceDown).toBe(0);
    expect(JSON.stringify(ana)).not.toContain('ben');
  });

  test('the columns are the room format\'s, in its order', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'format/set', format: 'starfish' }]);
    expect(gatherColumns(project(s, A)).map((c) => [c.spec.label, c.faceDown])).toEqual([['Keep', 0], ['More of', 0], ['Less of', 0], ['Stop', 0], ['Start', 0]]);
  });

  test.each([['sailboat', 4], ['starfish', 5]] as const)('%s: cards sit in its %i columns, face down and then revealed', (format, count) => {
    const ctx = testCtx();
    const picked = play(room(ctx), ctx, [as(F), { type: 'format/set', format }]);
    const ids = picked.format.columns.map((c) => c.id);
    let s = play(goTo(picked, ctx, 'gather'), ctx, ...ids.map((id) => add(A, `ana ${id}`, id)), ...ids.map((id) => add(B, `ben ${id}`, id)), tick);
    const before = gatherColumns(project(s, A));
    expect(before).toHaveLength(count);
    expect(before.map((c) => [c.drafts.map((d) => d.text), c.faceDown])).toEqual(ids.map((id) => [[`ana ${id}`], 1]));
    s = play(s, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    const after = gatherColumns(project(s, A));
    expect(after.map((c) => [texts(c.revealed).sort(), c.drafts.length, c.faceDown])).toEqual(ids.map((id) => [[`ana ${id}`, `ben ${id}`], 0, 0]));
  });

  test('after a reveal every card sits in its column in view order, own to nobody until authors are revealed', () => {
    const { ctx, s: d } = drafted();
    let s = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }], add(A, 'ana late', 'improve'));
    ctx.now += 30_000;
    s = play(s, ctx, tick);
    const view = project(s, A);
    const ana = byId(view);
    expect(texts(ana.well.revealed)).toEqual(view.cards.filter((c) => c.column === 'well').map((c) => c.text));
    expect(texts(ana.well.revealed).sort()).toEqual(['ana well', 'ben well', 'ben well two']);
    const all = (c: ReturnType<typeof byId>) => [...c.well.revealed, ...c.improve.revealed, ...c.ask.revealed];
    expect(all(ana).every((r) => r.own === null)).toBe(true);
    expect(ana.improve.drafts.map((x) => x.text)).toEqual(['ana late']);
    expect(ana.improve.revealed.every((r) => r.card.text !== 'ana late')).toBe(true);

    const ben = byId(project(s, B));
    expect(ben.improve.faceDown).toBe(1);
    expect(ben.improve.drafts).toEqual([]);
    expect(all(ben).every((r) => r.own === null)).toBe(true);

    const latched = byId(project(play(s, ctx, [as(F), { type: 'authors/reveal' }]), A));
    for (const { card, own } of all(latched)) {
      expect(own, card.text).toEqual(card.text.startsWith('ana') ? { kind: 'revealed', id: card.id } : null);
    }
  });
});
