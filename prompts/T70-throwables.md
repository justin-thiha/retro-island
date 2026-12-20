/poteto-mode Build ticket T70 (Throwables: beach ball and paper planes) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Two new toy kinds in the existing carry table; the shape is below.
Branch: `t70-throwables` off `main`, after T67 and both halves of T55.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T70, T67 and T39, `docs/open-decisions.md` D11 and D18, `prompts/T39-grab-throw.md`, then `src/toys/model.ts`, `src/toys/arc.ts`, `server/toys.ts`, `src/net/protocol.ts` (toy refs, lines 113 to 121 and 401 to 436), `src/world/toys/Holdables.tsx` and `src/world/toys/intent.ts`.

Context. Two toys for the walk between stops, on T39's grab and throw: one beach ball anyone can bat around, and a paper plane each player can fold at the campfire and throw. They sit behind T67's `throwables` extra. They are early in the cut order.

Data shape.

```ts
// src/toys/model.ts: ToyRef gains two kinds beside 'card'
| { readonly kind: 'ball'; readonly id: 'ball' }
| { readonly kind: 'plane'; readonly id: PlaneId }        // PlaneId = 'p0' to 'p15', one per LIMITS.players
KINDS.ball  = { lingerMs: ... };   // stays on the ground until grabbed again
KINDS.plane = { lingerMs: ... };   // lands, lies a moment, then goes home
```

- `SERVER_KINDS` (`server/toys.ts` lines 75 to 85) gains `ball` and `plane`, each carriable whenever `throwables` is on and never socketed. Grabs, carries and throws reuse the card path (`grab` case from line 140, throws through `arc.ts`), so the server checks every throw as it does for cards.
- A toy's home is where it rests when nothing carries it. Planes rest in a pile at the campfire stop (`STOPS.fire`, `src/world/ground/stops.ts`); grabbing one from the pile is folding it. The ticket gives the ball no stop: rest it at the current phase's stop (`PHASE_STOP[view.phase]`), and record the choice in the build log.
- A landing in the sea (`Landing.wet`, `src/toys/arc.ts` line 19) already counts as gone in `spotAt` (`src/toys/model.ts` line 44); gone means home, which is the respawn.
- Drawing: one `InstancedMesh` per kind, the way `Holdables.tsx` draws carried and lying cards (lines 155 to 158). Shapes come from the island's look: add each to `art/island/look.json` and its lab before building it in code.
- `throwables` off sends every ball and plane home, as `grab` off does for cards (T67).

Files. `src/toys/model.ts` and test; `server/toys.ts` and `server/toys.test.ts`; `src/net/protocol.ts` (`toyRef`) and test; `src/world/toys/Holdables.tsx` or a sibling `Throwables.tsx`; `src/world/toys/intent.ts` if aiming needs the new kinds; `art/island/look.json` and `art/island/lab.html` for the two shapes; the verify feature below.

Out of scope. Any toy that hits, knocks back or targets a player (D18). Text, drawing or colour choice on a plane. Physics beyond the existing arc.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Server tests: a ball and a plane can be grabbed, carried and thrown; a throw faster than `THROW_SPEED_MAX` is refused as for cards; a wet landing sends the toy home; `throwables` off refuses grabs and sends both kinds home; no plane message has a text field.
- A verify feature, `throwables`, with its doc: two players, A grabs a plane at the campfire and throws it, B sees the same arc and landing, A throws the ball into the sea, both see it back at its stop, and `__renderInfo()` shows one draw per kind with several of each in flight.

      node .claude/skills/verify/scripts/verify.mjs throwables
      node .claude/skills/verify/scripts/verify.mjs throwables --gpu
      node .claude/skills/verify/scripts/verify.mjs grab

  The playbook's frame capture applies: no toy frame carries text or an author.

Traps.

- `toyRef` (`src/net/protocol.ts` line 401) rejects an unknown kind, and line 436 skips an entry this client cannot read. That keeps old clients safe while the Worker deploys before the site, so do not change the skip into a failure.
- A card's carry state names its holder, never its writer (line 113). A plane is not anyone's: the pile hands out the next free `PlaneId`, so an ID never maps to a player across sessions.
- The look.json change redeploys the Worker on merge (`.github/workflows/worker.yml` lists `art/island/look.json`). Merge outside a retro.
