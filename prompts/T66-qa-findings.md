/poteto-mode Build ticket T66 (QA findings from the Release 2 audit) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`. Use the Bug fix discipline inside it: trace each finding to the first place the state goes wrong and fix it there.
Architect: no. One small server addition (the pre-join room check below) is named here; everything else is in the reducer or the client.
Branch: `t66-qa-findings` off `main`, after T64 and T72.
Read first: `CLAUDE.md`, `tickets.md` sections T66, T64 and T65, `docs/open-decisions.md` D3, D5 and D10, and `docs/audits/release-2-qa.md` in full. Each fix names its finding number from that audit.

Context. The audit ran one full retro as a first-time facilitator. T64 and T65 remove some findings by replacing the dock and the link flow; this ticket fixes the rest, each with its repro as a verify check or a test.

Where each checkbox lives.

- Back and return keeps the topic and the clock (findings 5 and 7). `phase/back` and `phase/advance` (`src/retro/rules.ts` lines 446 to 470) both call `endTopic` (lines 172 to 175), which marks the topic discussed, and `idleFor` (line 166), which resets the clock. Keep each open phase's timer in state, for example `timers: Partial<Record<OpenPhase, Timer>>`, and restore it on return; a topic stays running while the facilitator steps back and resumes on return. `retro/finish` still ends it.
- Overtime and running timers (finding 7). `Timer.tsx` (`src/board/Timer.tsx` lines 23 to 47) shows `0:00` with no state at expiry; every viewer sees an overtime state. Advance starts the next phase's timer running instead of idle. `timer/set` (`rules.ts` lines 472 to 479) replaces a running timer with an idle one; Set keeps a running timer running.
- Name tags (finding 8). Tags are drei `Html` in `src/world/character/HouseHead.tsx` lines 373 to 378, or T58's single overlay if it has merged. They must sit under the board and the command bar and never take pointer events.
- Initials in cluster (finding 10). `src/board/phases/cluster/ClusterPanel.tsx` has no `AuthorPlate`; gather shows one (`src/board/phases/gather/GatherPanel.tsx` line 65). Show it in every phase that lists cards.
- Nudges (finding 13). `src/app/store.ts` lines 46 to 51 drop a nudge only when its card is deleted. Drop them when the phase changes.
- Reveal count (finding 12). `PlayerView` has no time for the stepped counts; the snapshot's `at` (`src/retro/types.ts` lines 74 to 79) is never projected. Project it as `pendingAt`, public to every player like `batches`, and show "as of" next to the count in T64's reveal control. Reveal anyway shows only when the pending batch is below `LIMITS.revealMinCards`.
- Closed rooms (finding 15). The closed screen (`src/app/App.tsx` lines 195 to 204) tells the facilitator to ask the facilitator; tell them to open the app with no room link to start a new retro. A late joiner learns the room is closed only after filling the form, because the room answers only a `join`. Add one pre-join check to the room: a `GET` on the room path answering `{ open: boolean, taken: Colour[] }` from `RoomCore`, routed by both hosts (`server/index.ts` lines 90 to 94 allow only `POST` today; T72's Node host). The join screen calls it before showing the form.
- Taken colours, facilitator marker, Escape (findings 17 and player friction). The same check marks taken swatches before Join. The facilitator's name tag carries a marker. Escape while typing on the board: `Board.tsx` line 83 handles Escape only in `board` mode, and typing on the board is `{ mode: 'typing', from: 'board' }` (`src/app/inputMode.ts` line 5); one press leaves the board.
- Phone layout (finding 20). `src/board/PhaseStrip.tsx` and `src/board/board.css`: the strip wraps at 390 px and the board keeps at least 60% of the screen height.
- Everything else (the last checkbox). Make a table in the build log with one row per finding in the audit: fixed here (with the check that proves it), fixed by another ticket (named), or won't fix (with a reason). The cosmetic findings (19) may be fixed or recorded.

Files. `src/retro/rules.ts`, `types.ts`, `project.ts` and tests; `src/board/Timer.tsx`, `ClusterPanel.tsx`, `PhaseStrip.tsx`, `board.css`, `Board.tsx`; `src/app/store.ts`, `App.tsx`, `JoinScreen.tsx`; `src/world/character/HouseHead.tsx` or T58's tag overlay; `server/core.ts`, `server/index.ts`, `server/node/` and the contract suite for the pre-join check.

Out of scope. The command bar's layout and confirms (T64), link recovery (T65), the paste format (T63).

Verify.

- `npm test`, `npm run typecheck`, the contract suite against both hosts. Reducer tests for the timer and topic rules.
- Each repro as a verify check, in the feature that owns the screen or rule it covers (`voting` for back and return, `board-shell` for Escape and the phone layout, `lifecycle` for the closed room and taken colours, `reveal-authors` for cluster initials, `cluster` for nudges):

      node .claude/skills/verify/scripts/verify.mjs voting
      node .claude/skills/verify/scripts/verify.mjs board-shell
      node .claude/skills/verify/scripts/verify.mjs lifecycle
      node .claude/skills/verify/scripts/verify.mjs reveal-authors
      node .claude/skills/verify/scripts/verify.mjs cluster
      node .claude/skills/verify/scripts/verify.mjs command-bar

  plus `--gpu` runs, compared with T74's baseline. The playbook's frame capture applies, because the view gains `pendingAt`.

Traps.

- `pendingAt` must be the snapshot's time, never the time of the latest draft. A time that moves when someone writes would tell the room who is writing (D5).
- The pre-join check answers for anyone holding the room ID, the same people who can join. It returns no names and no counts beyond the taken colours.
- T58 and this ticket both touch name tags. If T58 is on `main`, fix its overlay; if not, fix the drei tags and expect a rebase.
- Advance starting the next timer changes what `voting`, `campfire` and `finish` see on arrival. Update their expected timer states deliberately.
