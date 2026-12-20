import { describe, expect, it } from 'vitest';
import { project } from '../retro/project';
import { LIMITS } from '../retro/rules';
import { A, B, F, ROOM, add, as, goTo, play, room, testCtx, tick } from '../retro/testkit';
import type { RetroState } from '../retro/types';
import { feedEvents } from './feed';

const view = (s: RetroState) => project(s, F);

describe('feedEvents', () => {
  it('names joins and leaves, and nothing for a view that did not change them', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const away = play(s, ctx, [ROOM, { type: 'player/presence', player: A, present: false }]);
    expect(feedEvents(view(s), view(s))).toEqual([]);
    expect(feedEvents(view(s), view(away))).toEqual([{ kind: 'left', name: 'Ana' }]);
    expect(feedEvents(view(away), view(s))).toEqual([{ kind: 'joined', name: 'Ana' }]);
  });

  it('counts moods as a room total while the check is open', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const logged = play(s, ctx, [as(A), { type: 'mood/log', mood: 2 }]);
    expect(feedEvents(view(s), view(logged))).toEqual([{ kind: 'moods', logged: 1, everyone: 4 }]);
  });

  it('keeps players who left in the mood total, as the run sheet does', () => {
    const ctx = testCtx();
    const away = play(room(ctx), ctx, [as(A), { type: 'mood/log', mood: 2 }], [ROOM, { type: 'player/presence', player: A, present: false }]);
    const logged = play(away, ctx, [as(B), { type: 'mood/log', mood: 2 }]);
    expect(feedEvents(view(away), view(logged))).toEqual([{ kind: 'moods', logged: 2, everyone: 4 }]);
  });

  it('adds a cards line only when the stepped count moves, never for a card as it is written', () => {
    const ctx = testCtx();
    const gather = goTo(room(ctx), ctx, 'gather');
    const written = play(gather, ctx, add(A, 'one'), add(B, 'two'), add(B, 'three'));
    // Other players' cards reach the facilitator only at the room's next step (D5).
    expect(feedEvents(view(gather), view(written))).toEqual([]);
    ctx.now += LIMITS.pendingStepMs;
    const stepped = play(written, ctx, tick);
    expect(feedEvents(view(written), view(stepped))).toEqual([{ kind: 'cards', written: 3 }]);
    // The reveal turns them over: the face-down count drops, and that is not a card count.
    const revealed = play(stepped, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    expect(feedEvents(view(stepped), view(revealed))).toEqual([]);
  });

  it('holds no player id and no card text', () => {
    const ctx = testCtx();
    const gather = goTo(room(ctx), ctx, 'gather');
    const written = play(gather, ctx, add(A, 'secret words'), add(B, 'more secret words'), add(B, 'third secret'));
    ctx.now += LIMITS.pendingStepMs;
    const stepped = play(written, ctx, tick, [ROOM, { type: 'player/presence', player: B, present: false }]);
    const json = JSON.stringify(feedEvents(view(written), view(stepped)));
    expect(json).not.toMatch(/player-|secret/);
  });
});
