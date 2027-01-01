# Critical review: is Retro Island an immersive, engaging and productive retro?

Run on 31 December 2026 against branch `gather-yank-sfx` at `a772e70`. The goal under review: a genuinely immersive, engaging and productive experience for an engineering team running its retrospective, facilitated by someone who did not build the tool.

Four reviewers. One Claude pass drove the live app (`npm run dev:all`, Chromium on an M4 at 1536 by 960 CSS pixels, DPR 2) and read the code. A council of three other models read the same repository from the brief in `BRIEF.md` and wrote independent reviews: Codex gpt-6.2-sol (reproduced four findings in temporary RoomCore tests), Gemini 4 Neon and Kimi K3 (code reading, build and test runs). Their full texts are in the session scratchpad; this document merges them, keeps only findings at least one reviewer backed with a file, a number or a reproduction, and marks each with the backlog ticket that already covers it or `new` when nothing does.

Labels: **measured** (a run or a count produced it), **code** (read in source), **council** (a council reviewer's finding that Claude checked against the source).

**Follow-up, 31 December 2026.** This review was made against commit a772e70 of the development branch, which turned out to be 418 commits (109 touching product code) behind `main`. Rechecked on `main` the same day: findings 1, 3, 4, 5, 7, 8, 9 and 13 were already delivered there (T58 to T66, T80 to T93, T112), and the reveal flip, phase stings and reduced motion are covered by D22 and T94, T96 and T100. The scores above describe the old checkout, not `main`. What survived the recheck was grilled and became tickets T121 to T128 in `tickets.md`, with decision D25 and amendments to D3, D5 and D12 in `docs/open-decisions.md`: the facilitator claim (finding 2), 24 seats (11), fonts and one visual system (12), the board as a side sheet, the So far recap and the done signal (6 and 10), undo and confirms (Q findings), and written clarifications (10). Fold-ins went to T71 (spin wheel) and T74 (reveal benchmark). F13 (a deploy gate) was dropped: room state survives a Worker deploy in Durable Object storage and T112 handles the skew. U1 (in-world writes) was rejected in D25 in favour of the side sheet.

## Scores

| Criterion | Claude | Codex | Gemini | Kimi | Consensus |
|---|---|---|---|---|---|
| Flow | 5 | 4 | 4 | 7 | **5** |
| Quality of life | 4 | 4 | 4 | 6 | **4.5** |
| User experience | 5 | 5 | 5 | 7 | **5.5** |
| Performance | 6 | 3 | 3 | 7 | **5** |
| Aesthetic consistency | 6 | 7 | 6 | 8 | **7** |

Kimi scored highest everywhere because it weighted the engineering (state machine, anonymity model, test suite) over the hour a team spends in it. Codex and Gemini scored lowest because they followed the facilitator through the meeting and Codex reproduced the failures. The spread is itself a finding: the foundations are excellent and the product on top of them is not yet usable by a stranger.

## What was measured live

| Measurement | Value |
|---|---|
| Unit tests | 1,059 pass in 81 files, 12 s |
| Typecheck and build | exit 0 |
| Production JavaScript | one chunk, 1,621 KB (485 KB gzip), plus 28 KB CSS |
| Models | 454 KB, of which `house-head.glb` is 433 KB uncompressed and eight kit pieces are 33 KB together |
| Canvas backbuffer | 3,072 by 1,920 (no device pixel ratio cap) |
| Frame rate, alone and with one remote player | 60 fps, p95 frame 17.3 ms |
| Draw calls, alone and with one remote player | 71 and 98 (27 per remote body, the audit measured 31) |
| Shader program switches per frame | 41 and 55 |
| Join click to canvas (dev server, warm cache) | 105 ms |
| Facilitator dock content on phase 1 | 1,290 px tall in a 672 px scroll box: 9 sections, 19 controls |
| Media queries in app CSS | 1, and it is `@media print` |
| Touch or pointer handlers in `src/` | 0 |
| Reads of `art/motion/motion.json` from `src/` | 0 |
| Audio cues in the whole app | 1 (the gather yank and horn) |
| Web fonts loaded for the HUD, board and dock | none: `board.css` asks for Fredoka and Figtree, Fredoka is loaded only under the alias `Report Fredoka` and for 3D text, Figtree is not in `package.json` |

## The verdict

The reducer, the projection and the anonymity model are the best part of this codebase and every reviewer said so. One rules table drives the server, the board and the dock, so the two views cannot drift, and the server never lets a card be traced to its author by id, order or timing.

The product wrapped around that core does not yet let a team run a retro without the author in the room, which is Release 2's own bar (D15). The facilitator gets a 1,290 pixel column of every control in every phase and nothing that says what to do next. The primary button can skip the team's writing. A reconnect can take the facilitator role away from the person who was just handed it. The island is a lobby: every write (card, cluster, vote, flag) happens on the 2D board, so the 3D world earns its cost only as spectacle and as a shared sense of where the group is. On a Retina laptop the world renders four times the pixels it needs and none of the quality levers the December audit ranked are shipped. The art direction is strong where it was applied (island, board, report) and absent where the team first arrives (join screen) and where the facilitator spends the hour (dock, overlays).

The backlog already names most of this. The release gates in `tickets.md` and decisions D16, D17 and D21 describe the right fixes. The problem is that none of the 48 Release 2 tickets is done, and the four findings below marked `new` are not in it at all.

## Top failures, ranked by impact on a real team's hour

1. **Advance can strand the team's reflections.** The facilitator presses Advance from Gather to Cluster to Vote; every card that was never revealed stays a private draft, Vote opens with nothing to vote on, and the finished notes say "No cards were revealed." Codex reproduced it against RoomCore; the QA audit saw it in a browser (finding 3). A quiet teammate spends the writing block typing and their contribution is gone. Evidence: `src/retro/rules.ts:451` (advance has no readiness check), `src/retro/rules.ts:319` (reveal is a separate facilitator event), `src/retro/notes.ts:139`. Fix: a room-total readiness line beside Advance (unrevealed cards, ungrouped cards, open topic) and one confirm that names what is not done, computed in the run sheet module. Backlog: T62, T64 (D16). Effort M.

2. **A routine reconnect undoes a facilitator handover.** The client sends the facilitator claim on every socket open (`src/net/room.ts:90`, `:220`), and the claim rule sets `facilitator` to the claimant whenever they are a member (`src/retro/rules.ts`, `facilitator/claim`). So: the creator hands over to a teammate, drops Wi-Fi for ten seconds, reconnects, and silently takes the dock back; the new facilitator's buttons go dead mid-sentence. Codex reproduced it. Fix: a claim restores the role only when nobody else holds it, or asks; reconnect must be separated from reclaim. Backlog: `new` (T65 covers duplicate players on reclaim, not this). Effort S.

3. **The facilitator link is shown once and nothing recovers it.** `src/app/JoinScreen.tsx:135` renders it only on the load that created the room (`src/app/boot.ts:53`), and the README promotes this to the first of "three things to know". A closed tab before the copy, or a crash, leaves the room without a dock for the hour: no advance, no reveal, no finish. At 1,280 by 720 the link sits below the fold under Join (QA finding 6). Fix: the creator's browser keeps the token (it already does, in storage) and the room menu offers "Show my facilitator link" to that browser; a signed reclaim path for a second device. Backlog: T65. Effort M.

4. **The dock is a control panel, not a facilitator.** Measured: 19 controls across 9 sections on phase 1, 1,290 px tall, 36 px buttons, 13 px notes. Two vocabularies at once (phase strip says "Set the context", dock says "Campfire"). Finish retro has no confirm while Close room and both reveals do; Back has no confirm and from Vote it ends the running topic and marks it discussed; on Agree actions the Phase section shows a disabled "Last phase" and Finish is further down. Nothing says what to say or what to do next. Every reviewer put this in their top five. Evidence: `src/dock/sections.tsx:507` (Finish), `:177` (Close), `src/retro/rules.ts:467` (Back ends the topic), `docs/audits/release-2-qa.md` findings 4, 5, 16. Fix: D16's run sheet and command bar: one primary action per phase, the line to say, room-total checks, confirms on irreversible moves, a More drawer for the rest. Backlog: T61 to T64. Effort L.

5. **Typed dock state is wiped by Tab.** `src/board/Board.tsx` mounts `<Dock>` in two branches (closed: line 92, open: line 131), so every local field (signposts paste, purpose, icebreaker, export header, minutes) resets when the board opens or closes, and saved purpose and icebreaker are never shown back in the field. Fix: one mounted dock, fields initialised from the view. Backlog: T64 (QA finding 1). Effort S.

6. **The island is a place to watch, not to do.** Every write is on the board: card text, clustering, theme names, flags, re-scoping. In the world, E opens the board at the stop (`src/app/StationPrompt.tsx:37`), and the only in-world retro verbs are the mood log, the pebble drop (`E` and `Q` on a tower) and placing a card on the crystal. The walk is 20 seconds per stop and the facilitator is taught to press Gather after every Advance because people are still at the last stop (`README.md:117`). The metaphor pays off as state display (tower height, sky as clock, brazier burning down) and as a shared sense of place, not as interaction. Fix, pick one: (a) make the two most frequent writes in-world (type a card at the monolith with the same field, drag a cube onto a tower on the stacking ground), or (b) accept the board as primary and turn the island into a lobby plus discussion stage with the board docked beside it instead of over it. Backlog: partly T86 (follow the facilitator), otherwise `new`. Effort L.

7. **No quality tier ships, and the flat board still loads the whole world.** `src/app/App.tsx` hard-codes `shadows="percentage"` with no `dpr` cap and MSAA on; the canvas is 3,072 by 1,920 on this laptop. The December audit measured pixel ratio 1 at +114% frame rate and MSAA off at +88%, and with 12 players draw calls at 430 to 456 against a 150 budget, a third of main-thread time in program switches. None of it is built: `scripts/perf/levers.patch` is the only place the levers exist. The board cannot be used without first downloading and warming the 3D world (one 1.6 MB chunk, `Canvas` and `World` imported eagerly, frame loop kept running behind the open board). Fix: cap DPR at 1.5 now (one prop), then D17's tiers, split the world into a lazy chunk behind Join, offer Board only on the join screen. Backlog: T58, T59, T60, T74. Effort M.

8. **The export cannot be pasted into the next retro.** Copy export writes five pipe fields plus header and next-facilitator lines; Signposts accepts at most three fields and 160 characters per line and reads every line as an action. Codex reproduced the round-trip failure; QA finding 2 saw it live. This breaks the one loop that makes a retro tool worth repeating. Fix: one parser for both formats, a "Copy open items" button that emits exactly what the paste reads, and the 280 versus 160 character limits reconciled. Backlog: T80, T91 (D21). Effort M.

9. **Settling actions costs the end of the meeting.** Plant demands outcome, owner present and date (`src/retro/rules.ts:668`, `:700`); Finish is blocked by any draft; editing a planted flag fails if its owner went offline; the download appears only after Finish. D21's own review attributed 15 of 24 clicks in the wrap-up to this gate. Fix: text on Enter plants, owner defaults to the team, due defaults to next retro, one disposition confirm at Finish, downloads before Finish, reopen after. Backlog: T88 to T93. Effort M.

10. **Nothing tells a participant what the room needs from them.** The first thing a joiner sees is "Click to explore" and a four-key controls lesson; the first useful action (log a mood, write a card) is never offered as a button. A late joiner at the ridge gets the phase strip and a one-line goal, no recap of moods, signposts or themes. The clarify ping reaches only a live connection and its copy is "Mention it when the group gets to it", so the only answer path is speaking. The "N of M players have spent all their pebbles" pulse counts away players and treats three pebbles as readiness. No raise hand, no reaction, no "I'm done" signal. Evidence: `src/app/ExploreOverlay.tsx:30`, `src/board/Nudges.tsx`, `server/core.ts:290`, `src/dock/sections.tsx:609`, `src/retro/project.ts:239`. Fix: a first-action prompt on join, a read-only "so far" recap for anyone joining after phase 1, a done signal and a raise hand in retro state, present-only counts in the pulse. Backlog: T69, T76; the recap and the done signal are `new`. Effort M.

11. **Sixteen seats are really sixteen lifetime colours.** The palette has 16 entries and the cap is 16 active players, but a removed player's colour stays reserved for the room's life (`src/retro/rules.ts`, `player/join`: "every row, removed included"), and away players still count as active. Codex reproduced: 16 join, one is removed, the room shows 15, the substitute still cannot get in because no colour is free. The dock also hides away players from its removal list, so the facilitator cannot release the seat. Fix: separate the live seat from the avatar palette (a removed author keeps their plate styling by id, not by palette lock), show away players in the dock with a release action, and admit people beyond the cap as board-only spectators. Backlog: `new`. Effort M.

12. **The interface's own typeface never loads.** `src/board/board.css:7` sets `--display: 'Fredoka'` and `--body: 'Figtree'` and every HUD, board and dock heading uses them, but no stylesheet or import loads Fredoka for the app shell (only `finished.css` and `reportFile.ts` load it, under the alias `Report Fredoka`, and `CrystalStation.tsx` loads the raw woff for 3D text) and Figtree is not installed. Everything a team reads during the hour renders in Trebuchet MS or the system font, which is what the checked-in screenshots show. Gemini found it; verified by grep. Fix: import `@fontsource/fredoka/600.css` at the root and either install Figtree or declare the system stack on purpose. Backlog: `new`. Effort S.

13. **Two irreversible leaks the backlog already knows about.** Before authors are revealed, the writer's own revealed cards keep Edit and Delete, so a facilitator sharing their screen points at their own cards (T81, gate R1). After reveal-authors, cluster cards lose their initials (QA 10). Name tags are drei `Html` elements that draw over the board and catch clicks (QA 8, visible in `docs/screenshots/board-gather.jpg`). Backlog: T81, T66. Effort S.

## Full suggestions list

Effort: S under half a day, M one to two days, L a week or more. `new` means no ticket covers it.

### Flow

| # | Problem | Evidence | Fix | Effort | Backlog |
|---|---|---|---|---|---|
| F1 | Advance has no readiness and no confirm; it can skip unrevealed cards and end a running topic | `rules.ts:451`, `:467`; QA 3, 5 | Run sheet readiness beside Advance and Back, one confirm naming what is not done | M | T62, T64 |
| F2 | Facilitator sets up live: purpose, icebreaker, signposts, minutes all typed mid-retro in a 300 px dock | `sections.tsx:292` to `:412` | A setup screen before the room opens, every step optional, invitation preview | M | T63 |
| F3 | Two actions per transition: Advance, then Gather, because bodies stay at the old stop | `README.md:117`, `server/core.ts:330` | Advance offers "bring everyone", participants get "Go to the current stop", a beacon on the next stop | S | T86 |
| F4 | Timer never auto-starts, has no time's up state, Set stops a running timer, and the facilitator has two timers (HUD chip and dock section) | `rules.ts:451` (idleFor), `:482`; `Timer.tsx:23`; QA 7 | Start the phase timer on Advance by default (setup can turn it off), explicit Ready, Paused, Time's up states, a sound at zero | S | T66 |
| F5 | Finish has no confirm and is irreversible; downloads only after Finish | `sections.tsx:507`; `rules.ts:771` | Confirm like Close; downloads in Agree actions; reopen from done | S | T64, T89 |
| F6 | Close room can delete everything before any download | `sections.tsx:177` | "Save report and close" as the primary, plain Close as the secondary | S | new |
| F7 | Handover undone by a reconnect claim | `room.ts:220`, `rules.ts` facilitator/claim | Claim only restores an unheld role; reclaim is a separate, confirmed action | S | new |
| F8 | Facilitator link shown once, below the fold at 720 px tall | `JoinScreen.tsx:135`, `boot.ts:53`; QA 6 | Show-my-link from the creator's browser; reclaim path; hoist the link above Join | M | T65 |
| F9 | Hard-coded 60 minute agenda and vote rules (3 pebbles, top 3, 6 minute topics) | `src/retro/initial.ts`, `agenda.ts` | Agenda in retro state, set in setup, shown on the strip | M | T63 |
| F10 | Nothing records what was decided per topic | `notes.ts:92` lists topics by name only | One text field per topic while it runs, in notes and report | S | T85 |
| F11 | Any theme should be startable as a topic, not only the ranked ones | `agenda.ts:40` | Facilitator starts any theme | S | T92 |
| F12 | Export cannot be pasted back as signposts | `export.ts:29`, `previous.ts:15` | One parser, a Copy open items button, matched limits | M | T80, T91 |
| F13 | Deploy restarts every live room; the only guard is a process rule | `README.md:215`, D2 | Gate the Worker deploy on `occupiedRooms == 0` (the Node host already exposes `/health`) | S | new |

### Quality of life

| # | Problem | Evidence | Fix | Effort | Backlog |
|---|---|---|---|---|---|
| Q1 | Dock fields reset when the board opens or closes; saved purpose never shown back | `Board.tsx:92`, `:131`; QA 1 | One mounted dock; fields initialised from the view | S | T64 |
| Q2 | No undo anywhere: card delete, theme merge, signpost mark are immediate | `rules.ts` has no inverse events; `GatherPanel.tsx:208` | Short undo for private drafts, merge and mark within the phase | M | new |
| Q3 | Room link and facilitator link vanish after Join | `JoinScreen.tsx:97` to `:152` | A room menu with Copy team link, Show my facilitator link, player count | S | T65 |
| Q4 | Closed room: a late joiner fills the whole form before learning it is closed; the copy tells the facilitator to ask the facilitator | `App.tsx:84`; QA 15 | Resolve room state before showing identity fields; role-aware copy | S | T66 |
| Q5 | Colour clash discovered only after Join fails; default swatch is always the first | `JoinScreen.tsx:30`, `:108` | Fetch taken colours before join; preselect a free one | S | T66 |
| Q6 | Removed player's colour reserved for the room's life; away players count as seats; away players hidden from the dock | `rules.ts` player/join; Codex repro | Seats separate from palette; away players listed with a release action; spectators above the cap | M | new |
| Q7 | No touch handlers, one media query, phone HUD takes 45% of the screen | measured counts; QA 20 | Board-only on touch by default, responsive HUD, phase strip collapses | M | T59, T66 |
| Q8 | Controls hint teaches each key once then disappears; no help | `ControlsHint.tsx:35` | A `?` shortcuts and glossary sheet (pebble, flag, crystal, Project) | S | T76 |
| Q9 | Tab is trapped as the board key, so native tab order outside the modal is gone; Escape while typing takes two presses | `Board.tsx:72`; QA 17 | A dedicated board key, native Tab preserved, one Escape | S | T66 |
| Q10 | Reveal count is up to 30 s stale and stated as fact; Reveal anyway shows with nothing pending | `sections.tsx:224`; QA 12 | "About N, refreshed 12 s ago"; hide force until a refusal | S | T66 |
| Q11 | Reconnect shows only "Connecting to the room..."; typed text and in-flight sends have no status | `App.tsx:237`, `retroRoom.ts:142` | Reconnecting banner on the board, keep text, confirm landed sends | M | new |
| Q12 | Grabbing and throwing people are on by default; the switch is at the bottom of the dock | `GrabbingControl`; D18 | Off by default; extras chosen in setup | S | T67 |
| Q13 | 16-player cap refuses the seventeenth person at the door with no spectator path | `rules.ts:43`, `App.tsx:92` | Board-only spectators beyond the cap | M | new |
| Q14 | No audio preference and no reduced-motion preference for the board; only the notes sheet checks it | grep: 3 reduced-motion reads, 1 audio source | One motion and sound preference in Settings, honoured everywhere | S | new |

### User experience

| # | Problem | Evidence | Fix | Effort | Backlog |
|---|---|---|---|---|---|
| U1 | The island is view-only for every core write | `StationPrompt.tsx:37`, README controls table | In-world card field at the monolith and cube drag on the stacking ground, or make the board a side panel rather than an overlay | L | new |
| U2 | First screen after join is "Click to explore" plus a key lesson; no first useful action | `ExploreOverlay.tsx:30`, `ControlsHint.tsx` | "Log your mood" or "Write a card" as the first prompt, controls in Help | S | T76 |
| U3 | Late joiner gets no recap | phase panels are all present tense | Read-only "so far" panel: mood result, signposts marked, themes, top votes, current topic | M | new |
| U4 | Clarify ping is spoken-only, delivered only to a live socket, names "one of your cards" | `Nudges.tsx`, `server/core.ts:290` | Anonymous written answer path; queue the ping until the author connects; name the card to its author | M | new |
| U5 | No done signal, no raise hand, no reaction; vote pulse counts away players | `sections.tsx:609`, `project.ts:239` | Done writing and done voting in retro state; raise hand; present-only counts | M | T68, T69, partly new |
| U6 | E means "open board" everywhere except by a tower, where it votes | `StationPrompt.tsx:44` | Announce the change of meaning in the prompt; or a separate vote key | S | T76 |
| U7 | Shared focus does not survive a view switch: topic banner only in the board, crystal text behind a secondary panel | `Board.tsx:96`, `CrystalPanel.tsx` | A compact shared header (topic, clock, projected card) in both views | M | new |
| U8 | Facilitator's own cards are visibly theirs on a shared screen before authors are revealed | `GatherPanel` OwnCard; QA 9 | Lock revealed cards for everyone until reveal-authors | S | T81 |
| U9 | Throwable teammates with no personal opt-out | D18 | Per-player "don't carry me" | S | T67 |
| U10 | Two vocabularies: strip says phases, dock says stops; metaphors never explained | QA assumptions | One vocabulary (task first, stop as a subtitle), glossary in Help | S | T64, T76 |
| U11 | Spin picks next facilitator; nothing explains or records why, and the summit "spin" is a button | `WrapUpControls` | Make it a visible wheel in-world and on the board, record the pick in notes | S | new |

### Performance

| # | Problem | Evidence | Fix | Effort | Backlog |
|---|---|---|---|---|---|
| P1 | No DPR cap: 3,072 by 1,920 backbuffer on a 1,536 by 960 window | measured | `dpr={[1, 1.5]}` on the Canvas today | S | T60 |
| P2 | No quality tiers, no automatic step-down, MSAA always on, shadows always on | `App.tsx:204`; audit levers | D17 tiers: 1.5 to 1, shadows, smoke and tags, ink, Board only; Low recipe at 30 Hz | M | T58 |
| P3 | One 1.6 MB chunk; the join screen and the board pay for three.js | build output; `App.tsx:1` | Lazy world chunk behind Join; board-only entry that never imports three | M | T59 |
| P4 | Each remote body adds about 30 draws and its own drei `Html` tag; program switches from shared materials across skinned, plain and instanced meshes | measured 71 to 98 for one body; audit 430 at 12 | Split the toon and house-head materials per variant; one tag overlay for all players; frustum-cull characters | M | T60 |
| P5 | `house-head.glb` 433 KB uncompressed against 33 KB for eight kit pieces | measured | meshopt or Draco compress the character | S | T60 |
| P6 | Frame loop keeps running behind the open board; local mixer runs while hidden in first person; `skyAt` allocates about 11 objects a frame | `App.tsx:208`, audit | `frameloop="demand"` or 10 Hz while the board is up; gate hidden animation; reuse scratch objects | S | T60 |
| P7 | Every accepted retro event re-projects and stringifies a full view per connection and saves the whole record; unmeasured at 16 players with a big reveal | `server/core.ts:386`, `:407` | Benchmark a 16-player reveal and simultaneous clustering; diff views if needed | M | new |
| P8 | No real-GPU baseline; verify runs on SwiftShader; no number from a weak laptop with a video call | `tickets.md` T74 | T74 as written, plus one run on an Intel UHD class laptop | M | T74 |
| P9 | Shader warmup is the whole join-to-first-frame cost (2 to 3 s on software GL) with no progress and no way into the board first | `ShaderWarmup.tsx`, audit | Show the board immediately; warm the world behind it | S | T59 |

### Aesthetic consistency

| # | Problem | Evidence | Fix | Effort | Backlog |
|---|---|---|---|---|---|
| A0 | Fredoka and Figtree are declared for the whole UI and never loaded; the app shell renders in fallback fonts | `board.css:7`; no `@fontsource/fredoka` CSS import; Figtree absent from `package.json` | Load Fredoka 600 at the root; install Figtree or commit to the system stack | S | new |
| A1 | The join screen is outside the system: `system-ui`, flat `#9fd4ef`, soft shadow, no island, no character | `join.css:1` to `:20` vs `board.css:1` to `:52` | Rebuild on the board tokens (Fredoka, paper, ink outline, offset shadow), with the chosen colour's house-head and the island behind | S | new |
| A2 | In-world overlays (controls hint, Click to explore, station prompt, status badge) are a third language: translucent dark chips in `system-ui` | `ControlsHint.tsx:7`, `ExploreOverlay.tsx:4`, `StationPrompt.tsx:9` | Reuse the HUD chip | S | new |
| A3 | `art/motion/motion.json` (reveal flip, stagger, wobble, springs, reduced-motion crossfade) is not read anywhere; the board swaps cards with no animation and the world recolours instances in place | 0 reads; no `@keyframes` in `gather.css` | Implement the reveal flip on the board and the cube flip in the world from the spec | M | new |
| A4 | The dock breaks the system by density: 36 px buttons, 13 px notes, nine bordered sections, a `danger` style that is just ink | `dock.css` | Falls out of the command bar redesign: one primary, 44 px targets, the board's type scale | L | T64 |
| A5 | Name tags float over the board and dock | `HouseHead.tsx:374`; `board-gather.jpg` | Hide tags while the board is up; one overlay layer below the HUD | S | T66 |
| A6 | Two vocabularies and two label sets across strip, dock and README | `phases.ts:5`, `stops.ts` | One naming table used by all three | S | T57, T64 |
| A7 | Sound exists for exactly one event; the reveal, a planted flag, a dropped pebble and the timer's end are silent | `teleport.ts` is the only `AudioContext` | A small synthesised palette for the five retro moments, behind a toggle | S | T79 |
| A8 | Theme names truncate; owner select touches the date field; the review intro touches the header; everyone spawns on one spot | QA 19 | Layout pass | S | T66 |

## What is genuinely good

- **One rules table runs everything.** `src/retro/rules.ts` is the reducer, the dock's visibility and the `can()` advisory in one registry; adding an event without a rule fails to compile. The server and client import the same module. This is why the board and the island never disagree.
- **Anonymity is enforced at the protocol level.** Drafts never leave their author; reveals mint fresh ids in a shuffled batch with a 3-card, 2-author floor; pending counts step every 30 seconds so typing cannot be matched to a count; moods show a histogram only at three or more; tallies are withheld until voting closes; `onOwnCard` checks the lock before the card so a probe learns nothing.
- **The metaphors that carry state are good ones.** Tower height is theme weight, the sky is the clock, the brazier burns the topic down, the crystal is a shared "look at this", the summit printout and the illustrated HTML report are two coherent endings built from one notes model.
- **The engineering discipline is unusual.** 1,059 tests, a verify harness that drives the real app and reads WebSocket frames, a measured performance audit with a ranked lever table, decisions with rejected options recorded, copy that is honest about staleness and irreversibility, refused text restored to the field, clipboard failures with a fallback.
- **The art direction is specified as data and obeyed where it was applied.** `look.json`, `spec.json` and the report share one palette, one ink, one type pair.

## Where the council disagreed

- **Performance:** Kimi gave 7 for the engineering (instancing, net budget, harness); Codex gave 3 because nothing from the audit shipped and the board cannot avoid the 3D cost. Claude measured 60 fps on an M4 and sides with Codex on the product question: the floor machine is the one that matters and it has never been measured.
- **Flow:** Kimi gave 7 for the state machine; Codex and Claude gave 4 to 5 for what the facilitator actually experiences. The difference is whether "flow" means the reducer's transitions or the hour.
- **The island's role:** Kimi and Claude call the island view-only and want either in-world writes or a demotion to lobby; Codex wants the board and island to share a header and the facilitator to move the group in one action. All three agree the current overlay-board-over-world shape is the weakest part of the experience.

## Not verified

- Frame time and draw calls on a weak laptop with a video call open (the audit's projection of 25 to 30 ms on an Intel UHD 620 remains a guess).
- The deployed Worker and Vercel paths; the opt-in Worker contract suite.
- Screen-reader behaviour beyond ARIA presence; the pointer-lock path on a trackpad-only machine.
- Network behaviour under loss and jitter beyond the 90 ms server gap and 1 Hz idle resend.
- Whether Fredoka happens to be installed on a given reviewer's machine, which would mask finding 12 locally.

## What each council member added

- **Codex gpt-6.2-sol** reproduced four findings in temporary RoomCore tests: Advance strands drafts (1), reconnect undoes a handover (2), the export round trip fails (8) and the removed-player colour quota (11). It also sized a 16-player position snapshot at 1,249 bytes per tick and asked for a benchmark of view re-projection on a big reveal (P7).
- **Gemini 4 Neon** found that the UI fonts never load (12) and that the facilitator has two timers (F4). It ranked the dock wipe (5) as the single worst failure and read the motion spec as unimplemented independently of Claude.
- **Kimi K3** was alone in treating the one-shot facilitator link as the top failure (3), proposed board-only spectators above the cap (Q13), the late-joiner recap (U3) and the deploy gate on occupied rooms (F13), and gave the clearest account of why the island is view-only (6).
- **Claude Fable 5.1** drove the live app for the measured table, counted the dock, the media queries, the touch handlers and the motion.json reads, and verified every council finding above against the source before it entered this document.
