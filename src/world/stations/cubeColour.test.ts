import { describe, expect, test } from 'vitest';
import type { PlayerView } from '../../retro/project';
import type { Author, CardId, DraftId, HexColour, Initials, PlayerId } from '../../retro/types';
import { CARD_BODY, cubePainter } from './cubeColour';

const ME = 'player-me' as PlayerId;
const SKY = '#A9D8F5';
const MINT = '#A8E6C4';

function view(over: Partial<Pick<PlayerView, 'players' | 'myCards'>> = {}): Pick<PlayerView, 'you' | 'players' | 'myCards'> {
  return {
    you: { id: ME, isFacilitator: false, pebblesLeft: 3 },
    players: [
      { id: ME, name: 'Me', colour: SKY, present: true },
      { id: 'player-other' as PlayerId, name: 'Other', colour: MINT, present: true },
    ],
    myCards: [
      { ref: { kind: 'draft', id: 'draft-mine' as DraftId }, column: 'well', text: 'a draft' },
      { ref: { kind: 'revealed', id: 'card-mine' as CardId }, column: 'ask', text: 'revealed' },
    ],
    ...over,
  };
}

const author = (colour: string): Author => ({ initials: 'OT' as Initials, colour: colour as HexColour });

describe('cubePainter', () => {
  test("every id the projection lists as the viewer's own takes the viewer's colour", () => {
    const paint = cubePainter(view());
    expect(paint({ id: 'draft-mine' })).toBe(SKY);
    expect(paint({ id: 'card-mine' })).toBe(SKY);
  });

  test("another player's revealed card stays the card paint until the view attributes it", () => {
    const paint = cubePainter(view());
    expect(paint({ id: 'card-other' })).toBe(CARD_BODY);
  });

  test("once the view attributes a card, its cube takes the author's colour", () => {
    const paint = cubePainter(view());
    expect(paint({ id: 'card-other', author: author(MINT) })).toBe(MINT);
    expect(paint({ id: 'card-mine', author: author(SKY) })).toBe(SKY);
  });

  test('the colour is the house-head preset colour, so a colour no preset has falls back to the card paint', () => {
    const paint = cubePainter(view());
    expect(paint({ id: 'card-other', author: author('#123456') })).toBe(CARD_BODY);
    const stranger = cubePainter(view({ players: [{ id: ME, name: 'Me', colour: '#123456', present: true }] }));
    expect(stranger({ id: 'draft-mine' })).toBe(CARD_BODY);
  });

  test('an id the viewer does not own takes no colour from the viewer', () => {
    const paint = cubePainter(view({ myCards: [] }));
    expect(paint({ id: 'card-mine' })).toBe(CARD_BODY);
  });
});
