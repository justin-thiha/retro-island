/poteto-mode Build ticket T69 (Raise hand) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Two reducer events and one state field in the shared module.
Branch: `t69-raise-hand` off `main`.
Read first: `CLAUDE.md` (the retro state machine is the product), `tickets.md` sections T69, T67, T64 and T78, `docs/open-decisions.md` D8 and D18, T62's `src/retro/runsheet.ts`, T64's `src/facilitator/`, and T67's extras accessor on `ToyAuthority`.

Context. During discussion anyone can raise a hand; the facilitator sees the speaking order and lowers hands. D18 puts it in the retro state, because the retro depends on it, so the board and the island both show it (D8). It sits behind T67's `raiseHand` extra.

Data shape.

```ts
// src/retro/types.ts
RetroState.hands: readonly PlayerId[];        // speaking order, oldest first, no duplicates
'hand/raise': {};                             // anyone, for themselves
'hand/lower': { readonly player: PlayerId };  // yourself, or anyone when you are the facilitator
// PlayerView.hands: readonly PlayerId[]       // public: a queue names its people by design
```

- `hand/raise` is accepted in the vote phase (the discussion); a second raise from the same player changes nothing.
- `hand/lower` from a player other than the facilitator is accepted only for themselves.
- Leaving lowers the hand: the `player/presence` rule (`src/retro/rules.ts` line 849) drops the player from `hands` when `present` is false, as does `player/remove` (line 789).
- The extras gate: `server/core.ts` refuses `hand/raise` while `raiseHand` is off, before `retro.submit` (line 242), using T67's accessor. Switching the extra off clears the queue on the next event.
- `runSheet(view)` (T62) gains the queue while a topic runs, so the command bar and the console show the same list.
- Old records: `decodeRecord` (`server/record.ts` lines 32 to 50) fills `hands` from `initialState()`.

Files. `src/retro/types.ts`, `rules.ts`, `initial.ts`, `project.ts`, `runsheet.ts` and their tests; `server/core.ts` and its tests; `src/net/protocol.ts` only if event decoding needs an entry; a raise button on the board; the queue in T64's More drawer and, if T78 has merged, its room column; an icon over the head in the world (the name tag's position, `src/world/character/HouseHead.tsx` line 191, or T58's tag overlay).

Out of scope. Speaking timers per person. Any per-person card or mood signal.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Reducer tests: order kept, a repeat raise is a no-op, self-lower, facilitator lowers anyone, a non-facilitator cannot lower someone else, leaving and removal lower, out-of-phase raise is refused with `wrong-phase`.
- A verify feature, `raise-hand`, with its doc: three players in a running topic, B then C raise, the facilitator's bar shows B then C, B lowers their own, the facilitator lowers C, C's page shows the hand over B's head and back.

      node .claude/skills/verify/scripts/verify.mjs raise-hand
      node .claude/skills/verify/scripts/verify.mjs raise-hand --gpu
      node .claude/skills/verify/scripts/verify.mjs voting

  The playbook's frame capture applies, because the view gains `hands`.

Traps.

- A queue is per person by design. It must never sit next to card text or a pebble count, so no reader can match a hand to a card.
- `hand/raise` names no player in its payload; the actor is the sender. Do not accept a `player` field on raise.
- The vote phase's topic ends when the phase changes (until T66 changes that). Decide whether the queue clears with the topic, write it in the rule, and test it.
