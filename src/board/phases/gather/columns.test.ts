import { describe, expect, test } from 'vitest';
import { project } from '../../../retro/project';
import { A, B, F, add, as, goTo, play, room, testCtx, tick } from '../../../retro/testkit';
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

const texts = (cards: readonly { card: { text: string } }[]) => cards.map((c) => c.card.text);

describe('gatherColumns', () => {
  test('before a reveal a viewer holds their own drafts and only counts of everyone else', () => {
    const { s } = drafted();
    const ana = gatherColumns(project(s, A));
    expect(ana.well).toEqual({ revealed: [], drafts: [expect.objectContaining({ text: 'ana well' })], faceDown: 2 });
    expect(ana.improve).toEqual({ revealed: [], drafts: [], faceDown: 1 });
    expect(ana.ask.drafts.map((d) => d.text)).toEqual(['ana ask']);
    expect(ana.ask.faceDown).toBe(0);
    expect(JSON.stringify(ana)).not.toContain('ben');
  });

  test('after a reveal every card sits in its column in view order, own to nobody until authors are revealed', () => {
    const { ctx, s: d } = drafted();
    let s = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }], add(A, 'ana late', 'improve'));
    ctx.now += 30_000;
    s = play(s, ctx, tick);
    const view = project(s, A);
    const ana = gatherColumns(view);
    expect(texts(ana.well.revealed)).toEqual(view.cards.filter((c) => c.column === 'well').map((c) => c.text));
    expect(texts(ana.well.revealed).sort()).toEqual(['ana well', 'ben well', 'ben well two']);
    const all = (c: ReturnType<typeof gatherColumns>) => [...c.well.revealed, ...c.improve.revealed, ...c.ask.revealed];
    expect(all(ana).every((r) => r.own === null)).toBe(true);
    expect(ana.improve.drafts.map((x) => x.text)).toEqual(['ana late']);
    expect(ana.improve.revealed.every((r) => r.card.text !== 'ana late')).toBe(true);

    const ben = gatherColumns(project(s, B));
    expect(ben.improve.faceDown).toBe(1);
    expect(ben.improve.drafts).toEqual([]);
    expect(all(ben).every((r) => r.own === null)).toBe(true);

    const latched = gatherColumns(project(play(s, ctx, [as(F), { type: 'authors/reveal' }]), A));
    for (const { card, own } of all(latched)) {
      expect(own, card.text).toEqual(card.text.startsWith('ana') ? { kind: 'revealed', id: card.id } : null);
    }
  });
});
