import { describe, expect, test } from 'vitest';
import type { PlayerView } from '../../retro/project';
import type { ActionId, CardId, DraftId, PlayerId, PrevId } from '../../retro/types';
import type { Aim } from '../../world/aim';
import { nextShown, PREVIEW_LINGER_MS, previewOf, type CardPreview } from './preview';

const view = {
  you: { id: 'player-me' as PlayerId, isFacilitator: false, pebblesLeft: 3 },
  pending: { well: 0, improve: 2, ask: 0 },
  myCards: [
    { ref: { kind: 'draft', id: 'draft-1' as DraftId }, column: 'well', text: 'my secret draft' },
    { ref: { kind: 'revealed', id: 'card-mine' as CardId }, column: 'ask', text: 'my revealed card' },
  ],
  cards: [
    { id: 'card-mine' as CardId, column: 'ask', text: 'my revealed card', theme: null },
    { id: 'card-2' as CardId, column: 'improve', text: 'builds were slow', theme: null },
  ],
  players: [
    { id: 'player-me' as PlayerId, name: 'Ana', colour: '#FF7A5C', present: true },
    { id: 'player-ben' as PlayerId, name: 'Ben', colour: '#4AA8F0', present: true },
  ],
  actions: [
    { id: 'act-planted' as ActionId, stage: 'planted', outcome: 'Pair on flaky tests', owner: 'player-ben' as PlayerId, ownerHint: '', dueHint: '', due: '2026-10-20', link: 'https://example.com/flaky', progress: 'in progress', from: null },
    { id: 'act-bare' as ActionId, stage: 'planted', outcome: 'Book a demo slot', owner: 'player-me' as PlayerId, ownerHint: '', dueHint: '', due: '2026-10-27', link: '', progress: 'not started', from: null },
    { id: 'act-draft' as ActionId, stage: 'draft', outcome: 'Tidy the runbook', owner: null, ownerHint: 'Cyd', dueHint: '', due: null, link: '', from: 'prev-carried' as PrevId },
    { id: 'act-gone' as ActionId, stage: 'planted', outcome: 'Owner left', owner: 'player-gone' as PlayerId, ownerHint: '', dueHint: '', due: '2026-11-01', link: '', progress: 'not started', from: null },
  ],
  previous: [
    { id: 'prev-open' as PrevId, text: 'Write the onboarding guide', ownerHint: 'Ben', due: '2026-10-01', status: { kind: 'open' } },
    { id: 'prev-done' as PrevId, text: 'Retire the old dashboard', ownerHint: '', due: '', status: { kind: 'done' } },
    { id: 'prev-carried' as PrevId, text: 'Tidy the runbook', ownerHint: 'Cyd', due: 'soon', status: { kind: 'carried' } },
    { id: 'prev-rescoped' as PrevId, text: 'Rewrite the build', ownerHint: 'Ana', due: '2026-09-30', status: { kind: 'rescoped', outcome: 'Cache the slow build step', ownerHint: 'Cyd', due: '2026-11-03' } },
  ],
} as unknown as PlayerView;

const aim = (kind: Aim['kind'], id: string): Aim => ({ kind, id, distance: 2 });

describe('previewOf', () => {
  test('an own draft shows its text, marked only you', () => {
    expect(previewOf(view, aim('card', 'draft-1'))).toEqual({ kind: 'card', id: 'draft-1', column: 'well', text: 'my secret draft', onlyYou: true, author: null });
  });

  test('a revealed card shows its text, not marked only you, own or not', () => {
    expect(previewOf(view, aim('card', 'card-2'))).toEqual({ kind: 'card', id: 'card-2', column: 'improve', text: 'builds were slow', onlyYou: false, author: null });
    expect(previewOf(view, aim('card', 'card-mine'))).toMatchObject({ text: 'my revealed card', onlyYou: false });
  });

  test('a revealed card carries its author only once the view attributes it', () => {
    const author = { initials: 'JM', colour: '#A9D8F5' } as const;
    const attributed = { ...view, cards: view.cards.map((c) => (c.id === 'card-2' ? { ...c, author } : c)) } as PlayerView;
    expect((previewOf(attributed, aim('card', 'card-2')) as CardPreview).author).toEqual(author);
    expect((previewOf(attributed, aim('card', 'draft-1')) as CardPreview).author).toBeNull();
  });

  test('nothing outside the view, and nothing that is not a card, shows', () => {
    expect(previewOf(view, null)).toBeNull();
    expect(previewOf(view, aim('card', 'draft-of-someone-else'))).toBeNull();
    expect(previewOf(view, aim('card', 'card-unknown'))).toBeNull();
    expect(previewOf(view, aim('probe', 'card-2'))).toBeNull();
  });
});

describe('previewOf a flag', () => {
  test('a planted flag shows its outcome, owner by name, due, link and progress', () => {
    expect(previewOf(view, aim('flag', 'act-planted'))).toEqual({
      kind: 'flag',
      id: 'act-planted',
      stage: 'planted',
      outcome: 'Pair on flaky tests',
      owner: { name: 'Ben', hint: false },
      due: '2026-10-20',
      link: 'https://example.com/flaky',
      progress: 'in progress',
    });
  });

  test('an empty link is no link, and progress still shows', () => {
    expect(previewOf(view, aim('flag', 'act-bare'))).toMatchObject({ owner: { name: 'Ana', hint: false }, link: null, progress: 'not started' });
  });

  test('a draft shows its owner hint as a suggestion, with no due or progress', () => {
    expect(previewOf(view, aim('flag', 'act-draft'))).toEqual({
      kind: 'flag',
      id: 'act-draft',
      stage: 'draft',
      outcome: 'Tidy the runbook',
      owner: { name: 'Cyd', hint: true },
      due: null,
      link: null,
      progress: null,
    });
  });

  test('a carried draft whose due was not a date shows last retro\u2019s words as a suggestion', () => {
    const carried = { ...view, actions: view.actions.map((a) => (a.id === 'act-draft' ? { ...a, dueHint: 'next sprint' } : a)) };
    expect(previewOf(carried, aim('flag', 'act-draft'))).toMatchObject({ due: 'next sprint (suggested)' });
  });

  test('an owner who left the room is named as such, never by id', () => {
    expect(previewOf(view, aim('flag', 'act-gone'))).toMatchObject({ owner: { name: 'someone who left', hint: false } });
  });

  test('a flag id the view does not hold, or a flag id aimed as another kind, shows nothing', () => {
    expect(previewOf(view, aim('flag', 'act-unknown'))).toBeNull();
    expect(previewOf(view, aim('card', 'act-planted'))).toBeNull();
    expect(previewOf(view, aim('signpost', 'act-planted'))).toBeNull();
  });
});

describe('previewOf a signpost', () => {
  test('each status shows the action text, owner and due', () => {
    expect(previewOf(view, aim('signpost', 'prev-open'))).toEqual({ kind: 'signpost', id: 'prev-open', text: 'Write the onboarding guide', owner: 'Ben', due: '2026-10-01', status: { kind: 'open' } });
    expect(previewOf(view, aim('signpost', 'prev-done'))).toEqual({ kind: 'signpost', id: 'prev-done', text: 'Retire the old dashboard', owner: null, due: null, status: { kind: 'done' } });
    expect(previewOf(view, aim('signpost', 'prev-carried'))).toMatchObject({ text: 'Tidy the runbook', due: 'soon', status: { kind: 'carried' } });
  });

  test('a re-scoped signpost carries its new outcome, owner and due', () => {
    expect(previewOf(view, aim('signpost', 'prev-rescoped'))).toMatchObject({
      text: 'Rewrite the build',
      status: { kind: 'rescoped', outcome: 'Cache the slow build step', ownerHint: 'Cyd', due: '2026-11-03' },
    });
  });

  test('a signpost id the view does not hold shows nothing', () => {
    expect(previewOf(view, aim('signpost', 'prev-unknown'))).toBeNull();
    expect(previewOf(view, aim('flag', 'prev-open'))).toBeNull();
  });
});

describe('nextShown', () => {
  const a = previewOf(view, aim('card', 'draft-1')) as CardPreview;
  const b = previewOf(view, aim('card', 'card-2')) as CardPreview;

  test('a hit shows at once', () => {
    expect(nextShown(null, a, 0)?.preview).toBe(a);
  });

  test('a miss keeps the preview for the linger, counted from the miss, then hides', () => {
    const held = nextShown(nextShown(null, a, 0), null, 5_000);
    expect(held?.preview).toBe(a);
    expect(nextShown(held, null, 5_000 + PREVIEW_LINGER_MS - 1)?.preview).toBe(a);
    expect(nextShown(held, null, 5_000 + PREVIEW_LINGER_MS)).toBeNull();
  });

  test('a hit during the linger keeps it, and a later miss starts a fresh linger', () => {
    const held = nextShown(nextShown(null, a, 0), null, 100);
    const back = nextShown(held, a, 200);
    const missed = nextShown(back, null, 300);
    expect(nextShown(missed, null, 300 + PREVIEW_LINGER_MS - 1)?.preview).toBe(a);
  });

  test('aiming at a different card switches at once, even mid-linger', () => {
    expect(nextShown(nextShown(null, a, 0), b, 10)?.preview).toBe(b);
    expect(nextShown(nextShown(nextShown(null, a, 0), null, 10), b, 20)?.preview).toBe(b);
  });

  test('switching between kinds is immediate, and a miss lingers then hides whatever kind is shown', () => {
    const flag = previewOf(view, aim('flag', 'act-planted'))!;
    const sign = previewOf(view, aim('signpost', 'prev-open'))!;
    expect(nextShown(nextShown(null, a, 0), flag, 10)?.preview).toBe(flag);
    const held = nextShown(nextShown(null, sign, 0), null, 50);
    expect(held?.preview).toBe(sign);
    expect(nextShown(held, null, 50 + PREVIEW_LINGER_MS)).toBeNull();
  });

  test('a miss with nothing shown stays hidden', () => {
    expect(nextShown(null, null, 0)).toBeNull();
  });
});
