/poteto-mode Build ticket T67 (One set of extras per room) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One frame field and one facilitator message replace one of each; the shape is below.
Branch: `t67-room-extras` off `main`, after both halves of T55, T64 and T72 are on `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T67, T68 to T71 and T55, `docs/open-decisions.md` D11 and D18, then `server/toys.ts`, `server/record.ts`, `server/core.ts`, `src/net/protocol.ts`, `src/net/toys.ts`, `src/net/retroRoom.ts` and `src/app/store.ts`.

Context. D18: the room carries one set of extras the facilitator switches in setup and mid-retro, replacing the separate grabbing and egg flags. T55 removed the egg flag; this ticket turns the grabbing flag into one extra among six, so T68 to T71 each add a behaviour behind an existing switch instead of a new flag. T63 also changes `src/retro/` or `src/net/protocol.ts`: merge one at a time and rebase the other.

Data shape.

```ts
// src/toys/extras.ts, shared by the client and both hosts
export const EXTRAS = ['emotes', 'raiseHand', 'throwables', 'celebrations', 'grab', 'throwPlayers'] as const;
export type Extra = (typeof EXTRAS)[number];
export type Extras = Readonly<Record<Extra, boolean>>;
export const DEFAULT_EXTRAS: Extras; // throwPlayers false, every other extra true
```

- The toys frame (`src/net/protocol.ts` lines 217 to 225, `ToysFrame` in `server/toys.ts` lines 23 to 29, built by `frame()` at line 319) carries `extras: Extras` in place of `on`.
- One facilitator message, `{ type: 'extras'; id: EventId; extras: Partial<Extras> }`, replaces `grabbing` (`protocol.ts` line 169, its parse at line 374, `TOY_REQUEST_TYPES` in `server/toys.ts` line 21, the `grabbing` case at lines 120 to 130, `setGrabbing` in `src/net/retroRoom.ts` line 96, `grabbing` and `setGrabbing` in `src/app/store.ts` lines 13 to 14, 35 to 38 and 52, and `on` in `src/net/toys.ts` lines 6 to 18).
- `ToyAuthority`'s single `on` flag (constructor at `server/toys.ts` line 104) gates card grabs (line 142), player grabs (line 225) and climbs (line 253). Split it: `grab` gates card grab, carry and throw; `throwPlayers` gates player grabs, throws and climbs.
- `RoomRecord` (`server/record.ts` lines 11 to 18) stores `extras` only where it differs from `DEFAULT_EXTRAS`. A record with the old `grabbing: 'off'` decodes as `grab` false and `throwPlayers` false: the old flag covered player grabs as well (`protocol.ts` line 170). `decodeRecord` (lines 32 to 50) does the mapping; `save` in `server/core.ts` lines 384 to 397 writes the new field.
- Switching an extra off drops everything of its kind: `grab` off sends every held or flying card home, as `grabbing` off does today (lines 124 to 127); `throwPlayers` off dismounts every stack with a set-down launch, as `dismountAll` does before a gather (`server/core.ts` line 208).

The behaviours behind `emotes`, `raiseHand`, `throwables` and `celebrations` are T68 to T71; here they are switches with nothing behind them yet. The switches sit behind More in T64's command bar and in T63's setup.

Raise hand is retro state (D18), but the extras set lives in the toys layer. T69 gates its reducer events in `server/core.ts` by checking the room's extras before `retro.submit`, the way toy requests check the flag. Leave a one-line accessor on `ToyAuthority` for it.

Files. `src/toys/extras.ts` and test; `src/net/protocol.ts` and test; `server/toys.ts`, `server/record.ts`, `server/core.ts` and tests (`server/toys.test.ts`, `server/record.test.ts`); `src/net/toys.ts`, `src/net/retroRoom.ts`, `src/app/store.ts`; T64's More drawer and T63's setup step; the verify features below.

Out of scope. Emotes, the hand queue, throwables and celebrations themselves (T68 to T71).

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite against both hosts. Record tests: a record with `grabbing: 'off'` loads with `grab` and `throwPlayers` off; a record with neither field loads with `DEFAULT_EXTRAS`; a save of defaults writes no `extras` key.
- Verify, with the playbook's frame capture:

      node .claude/skills/verify/scripts/verify.mjs grab
      node .claude/skills/verify/scripts/verify.mjs throw-players
      node .claude/skills/verify/scripts/verify.mjs command-bar
      node .claude/skills/verify/scripts/verify.mjs lifecycle

  `grab` and `throw-players` drive `[data-dock-action="grabbing"]` today before T64, and its replacement after; they switch the matching extra instead, and `throw-players` first turns `throwPlayers` on, since it now defaults off.

Traps.

- Deploy order. Merging redeploys the room server at once (`.github/workflows/worker.yml`), while the site deploys by hand. A client built before this ticket parses the toys frame with the old decoder and drops a frame that lacks `on`, which would stop every toy on that client. Either ship this in two PRs as T55 did (the client accepts both frame shapes first), or keep `on` in the frame, equal to `extras.grab`, until the site is deployed. Record the choice.
- `throwPlayers` now defaults off, which changes what a fresh room allows. Any verify feature that throws a player turns it on first.
- An extra never targets, knocks back or harms another player, and never carries card text (D18). The switch message carries booleans only.
