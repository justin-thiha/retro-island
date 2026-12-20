# Tickets: Retro Island

## Release 2: any team can run it

Planned on 15 December 2026 from D15 to D20. Release 1 (below) built the game for one retro and is archived as history; its gates and dates no longer apply. Release 2 turns it into a tool a facilitator who has never seen it can run with their own team, on the hardware they have, from the docs alone.

Work the frontier as before: any ticket whose blockers are all done. Three gates order the work instead of dates.

| Gate | Must be true | Holds back |
|---|---|---|
| R1 | T74 gives a green verify baseline on a real GPU, T81 has closed the authorship leak, T56's hook fails closed, and T55's client half is merged | Every other Release 2 feature merge |
| R2 | T61 has committed the facilitator hand-off for the chosen layouts (command bar and console, picked 15 December) | T64, T78 and everything blocked by them |
| R3 | One team that did not build it runs a full retro from T75's docs alone (T77) | Announcing the release |

| ID | Ticket | Gate | Hours | Status | Blocked by |
|---|---|---|---|---|---|
| T81 | Revealed cards look the same to everyone until authors are revealed | R1 | 1 | todo | None |
| T74 | Green verify baseline on a real GPU | R1 | 3.5 | todo | None |
| T56 | Fail-closed forbidden-terms hook | R1 | 0.5 | todo | None |
| T55 | Remove the egg weapons | R1 | 2 | todo | None |
| T57 | Generic copy and the Release 1 archive | | 2 | todo | None |
| T62 | Run sheet model | | 2 | todo | None |
| T72 | Portable Node room server | | 3 | todo | None |
| T97 | Weak-laptop frame time | | 1 | todo | T74 |
| T58 | Quality tiers and automatic quality | | 2.5 | todo | T60, T97 |
| T59 | Board only, loaded without the 3D world | | 2 | todo | T58 |
| T60 | Frame costs every tier gets | | 2 | todo | T74 |
| T61 | Facilitator layout pick and hand-off | R2 | 1 | todo | None |
| T63 | Agenda in the retro state and the setup screen | | 3 | todo | T62 |
| T64 | Facilitator command bar on the run sheet | | 4 | todo | T61, T62, T63 |
| T78 | Facilitator console in a second tab or screen | | 4 | todo | T64, T72 |
| T65 | Facilitator link recovery and reclaim | | 1 | todo | T64, T72 |
| T66 | QA findings from the Release 2 audit | | 3 | todo | T64, T72 |
| T67 | One set of extras per room | | 2.5 | todo | T55, T64, T72 |
| T68 | Emotes and reactions | | 2.5 | todo | T67, T58, T94 |
| T69 | Raise hand | | 2 | todo | T67, T64 |
| T70 | Throwables: beach ball and paper planes | | 2.5 | todo | T67 |
| T87 | Effects look-dev | | 2 | todo | None |
| T94 | Motion foundation | | 2 | todo | T58 |
| T71 | Celebrations | | 2 | todo | T67, T58, T87, T94 |
| T79 | Feedback on every interaction | | 3.5 | todo | T58, T87, T94 |
| T95 | Phase transitions and the teleport iris | | 2.5 | todo | T87, T94 |
| T96 | Stings and a mute | | 1 | todo | None |
| T80 | Notes that paste cleanly into Miro | | 2 | todo | T64 |
| T82 | Retro formats beyond three columns | | 3 | todo | T63, T72 |
| T83 | Team health check | | 3 | todo | T63, T72 |
| T84 | Wrap-up rating and confidence votes | | 2 | todo | T64, T72 |
| T85 | Discussion notes per topic | | 1 | todo | T64, T72 |
| T86 | Follow the facilitator | | 1.5 | todo | T64 |
| T88 | Actions need only their text | | 2.5 | todo | T63 |
| T89 | Reopen after Finish, and notes before it | | 1 | todo | T88 |
| T90 | Actions, experiments and insights | | 2.5 | todo | T88 |
| T91 | Open items open the next retro | | 2.5 | todo | T90 |
| T92 | Any theme can be a topic | | 0.5 | todo | T63 |
| T93 | Draft flags on the summit and the nudge at four | | 1.5 | todo | T88 |
| T73 | Embed entry and runtime room config | | 1.5 | todo | T72 |
| T76 | In-app help and first-run hints | | 2 | todo | T64, T67 |
| T75 | Docs for facilitators, players and self-hosting, and the licence | | 4 | todo | T64, T58, T72 |
| T77 | Release dry run and checklist | R3 | 2 | todo | T75, T76, T66, T59, T69 |

Total estimate: 92.5 hours. Cut order if behind: T93, T92, T91, T90 (D21's follow-through, after its friction fix), then T86, T84, T83, T82 (the research ideas), then T96, T95, T70, T71, T68 (play first), then T79, T85, T80, T65 and T57, then T78 (the command bar alone runs a retro). T87 and T94 go only once every ticket they block has been cut. T73 is outside the cut order: it ships early, because a downstream host is waiting for it. The release is T77 and everything it waits for, plus gate R1: T55, T56, T58 to T64, T66, T67, T69, T72, T74 to T77, T81, T97, and D21's friction fix T88 and T89. Nothing else is.

Parallel lanes: T74, T56, T55, T57, T62 and T72 touch disjoint files and can start together. T72 goes early, because every ticket that changes the room server or the saved record runs its contract suite against both hosts. T55 lands in two PRs (client first, then the wire and room server once that site is deployed), and T67 changes the same toys messages, so it waits for both. T63 and T67 both change `src/retro/` or `src/net/protocol.ts`: merge one at a time and rebase the other.

### T81. Revealed cards look the same to everyone until authors are revealed

**What to build:** Before reveal-authors, a revealed card offers no control, style or order that differs for its writer, so a shared screen never shows whose cards are whose (D5). Found by the Release 2 QA audit: the writer's own revealed cards keep Edit and Delete, so a facilitator sharing their board points at their own cards.

**Blocked by:** None.

- [ ] Once a card is revealed, no one can edit or delete it before reveal-authors, its writer included; the reducer refuses it, with a test
- [ ] The gather, cluster and vote boards and the hover preview render a revealed card identically for every viewer, checked by comparing two players' DOM for the same card
- [ ] The wording tells writers before the reveal that their cards lock once revealed
- [ ] The same holds in the world: a revealed card's cube and pillar look the same to everyone, and the `author-cubes` verify feature is rewritten to assert that (it asserts the opposite today)

### T74. Green verify baseline on a real GPU

**What to build:** Every verify feature passes on this Mac's GPU, or carries a written reason in its feature doc, so Release 2 changes are judged old value against new value.

**Blocked by:** None.

- [ ] `verify.mjs all` runs on a real GPU (a headed or Metal ANGLE Chromium, as a `--gpu` flag) as well as on SwiftShader, and the feature README says which each check needs
- [ ] The known failures from the last release run are fixed or explained: the facilitator-dock hang after reclaim, frame-rate, finish's fifth draw call, the approach walker stalling under load
- [ ] The walker taps until the player has really moved rather than for a fixed time
- [ ] The performance audit's measurement harness lands as `scripts/perf/` (lever flags, the bots, the interleaved runner and the table printer), with no local path or fixed port in it, so every later number is rerun on the same setup
- [ ] A baseline file (`verify-evidence/baseline.json`, git-ignored, with its commit) records each feature's verdict and timing

The weak-laptop run moved to T97 on 20 December 2026: it needs hardware no build session has, and it should not hold gate R1. T58 is blocked by T97 instead, since its tiers are tuned against that number.

### T97. Weak-laptop frame time

**What to build:** One performance run on a weak laptop replaces the performance audit's projection with a measured number, so T58's tiers are tuned against real hardware (D12, D17). Split out of T74 on 20 December 2026.

**Blocked by:** T74.

- [ ] On a laptop with integrated graphics, a 1080p screen and a video call open, `scripts/perf/` pointed at that laptop's own stack records High's median and 95th percentile frame time with 3 and 12 players
- [ ] Two interleaved runs, the machine's load and what limits the frame are recorded, per benchmark-checklist
- [ ] `docs/audits/release-2-performance.md` replaces its weak-laptop projection with the measured numbers and names the machine

### T56. Fail-closed forbidden-terms hook

**What to build:** The pre-commit hook refuses to commit when it cannot find the forbidden-terms list, instead of passing silently.

**Blocked by:** None.

- [ ] In a fresh worktree with no `.forbidden-terms`, the hook finds the main checkout's list through `git rev-parse --git-common-dir`, or blocks the commit with a message saying how to restore it
- [ ] A planted forbidden term in a staged file is refused in the main checkout and in a fresh worktree

### T55. Remove the egg weapons

**What to build:** No egg weapon exists anywhere in the app, the room server, the wire protocol, the verify skill or the backlog (D18). Grabbing cards and players, throwing players and the first-person arms keep working.

**Blocked by:** None.

- [ ] Client half (first PR, deployed before the second): weapons, eggs, splats, the self-impulse, the grip pose and hand gesture, the dock toggle, the HUD and prompt lines and the weapon lab are gone
- [ ] Wire half (second PR): the `fire`, `eggs` and `egg` messages, the toys frame's `eggs` field, the `eggs-off` and `too-fast` codes, the server's shot state and the `egg` and `yolk` palette roles are gone
- [ ] A room record saved with `eggs: off` still loads, and its next save has no `eggs` key
- [ ] `git grep -niE '\begg|weapon|yolk|knockback'` over `src`, `server`, `.claude` and `art/island/look.json` returns nothing outside the old-record test, which has to name `eggs`
- [ ] T43 is marked cut, with a row in its build log saying why

### T57. Generic copy and the Release 1 archive

**What to build:** Nothing a new team reads ties the product to one team, one person or one date.

**Blocked by:** None.

- [ ] README, CLAUDE.md and `docs/design.md` describe the product and its format on their own terms (no squad channel, no ticketing tool by name, no facilitation guide of one team)
- [ ] The Release 1 tickets, its prompts and the dated decision text are marked as history; the ticket playbook's `when` covers Release 2
- [ ] Sample text in the UI uses obviously sample dates and names, and limits come from `LIMITS` rather than literals (the join screen's player cap)
- [ ] The README promises nothing the app lacks (the parking cave, a voice balance indicator), and the status and controls sections match the app

### T62. Run sheet model

**What to build:** No visible change. One pure module, `src/retro/runsheet.ts`, gives the facilitator's next step for any view: per phase, the line to say, the room-total checks with their progress, the one primary action with whether it is irreversible, the reason the room is not ready yet, and the next phase (D16). Every facilitator layout and the facilitator guide read from it.

**Blocked by:** None.

- [ ] A pure function of `PlayerView` with no React or three import (the boundary test covers it)
- [ ] Every check is a room total; none names or counts per person (D5)
- [ ] Table-driven tests cover each phase in progress and ready, including vote before and after close, a running topic, and actions with blocking drafts
- [ ] The primary action names a real event the rules accept in that view, checked against `can()` in a test

### T72. Portable Node room server

**What to build:** The same room runs under Node as a container image, so a team can host it anywhere (D19). The Cloudflare Worker keeps working unchanged.

**Blocked by:** None.

- [ ] `server/node/` hosts `RoomCore` over `ws` with a room map, the 10 Hz tick, the TTL alarm, the create request and an `Origin` allow-list, serving the URL shape `partysocket` already uses
- [ ] Rooms live in memory by default, with an optional file store (`ROOM_STORE=file:<dir>`)
- [ ] One contract suite (join, create, reveal, reconnect, TTL wipe, a hostile frame) runs against both adapters in Vitest
- [ ] `Dockerfile.room` builds an image under 150 MB; `GET /health` answers; `npm run room:node` runs it locally and `dev:all` can use it with a flag
- [ ] `two-players`, `shared-retro` and `lifecycle` pass against the Node host

### T58. Quality tiers and automatic quality

**What to build:** A steady frame on weak laptops (D12, D17). Every device runs Auto, High, Low or Board only; Auto steps down by itself. The recipe and the order come from `docs/audits/release-2-performance.md`, not from D12's original guess.

**Blocked by:** T60, T97.

- [ ] `scripts/perf/` (from T74) drives the shipped tiers through their real switches rather than the audit's patch
- [ ] Low is pixel ratio 1, MSAA off, shadows off, ink off, no chimney smoke, one name-tag overlay, and a 30 Hz frame loop; it measures at least 3x High's uncapped frame rate with 12 players
- [ ] Auto steps down once per sustained slow frame (above 33 ms for 2 seconds, then a 3 second wait): pixel ratio 1.5 to 1, then shadows (both shadow variants prewarmed, so no hitch), then smoke and tags when the room has more than 6 players, then ink, then it offers Board only. A small toast names each step; it never steps back up within a session
- [ ] MSAA cannot change on a live canvas, so a session that reached the last step loads as Low next time (stored per device) and says so in one line
- [ ] The choice lives in settings, is remembered per device, and `?quality=low` or `?quality=board` sets it from a link; the join screen offers Low and Board only before the island loads
- [ ] `window.__renderInfo()` reports the current tier and step, and the verify skill asserts that `?quality=low` renders under 130 draw calls with 12 players
- [ ] Measured with 11 bots: uncapped frame rate, draw calls and triangles for High and Low, on this Mac and under SwiftShader, before and after

### T59. Board only, loaded without the 3D world

**What to build:** Board only is a real low-resource mode: it downloads and runs none of the 3D world and keeps every retro action.

**Blocked by:** T58.

- [ ] The world, three, drei, troika and the models load through a dynamic import only when the island mounts (today one 1,584 KB chunk holds everything, 581 KB of it three)
- [ ] In Board only, no WebGL context is created, and the network panel shows no 3D chunk or model
- [ ] The join screen's first paint and the Board only bundle size are measured before and after (target: the Board only page under 150 KB gzipped)
- [ ] A player can switch from the island to Board only and back mid-retro without rejoining

### T60. Frame costs every tier gets

**What to build:** The fixes the performance audit found that cost nothing visually, so High gets faster before any tier exists. Network is out: it measured 9.7 KB/s per client with 12 players and never limits the frame.

**Blocked by:** T74.

- [ ] The shader program stops switching on almost every draw: skinned and plain meshes stop sharing a material (`HouseHead.tsx`), instanced and plain meshes stop sharing a cached toon material (`toon.ts`), and both get their own depth material. The audit's program-switch counter drops from about 133 a frame to under 10 with 12 players
- [ ] The canvas caps pixel ratio at 1.5 and creates its context without alpha
- [ ] `house-head.glb` is compressed with meshopt like the kit models (433 KB today)
- [ ] The local player's body stops animating while hidden in first person, the sky stops allocating every frame, and the hover preview stops re-rendering on every aim change
- [ ] The world stops rendering while the tab is hidden
- [ ] Uncapped frame rate and main-thread time with 12 players are measured before and after on the audit's setup

### T61. Facilitator layout pick and hand-off

**What to build:** Nothing in the app. The maintainer picked the command bar (B) and the console (C) from `art/facilitator/lab.html` on 15 December (D16). The builder commits the hand-off T64 and T78 build from, and the maintainer approves it in the lab.

**Blocked by:** None.

- [x] Layouts chosen: the command bar on the island, the console in a second tab or screen
- [ ] The lab shows the two chosen layouts together, including the command bar collapsed to its pill while a console is open
- [ ] `art/facilitator/spec.json` records both layouts, the drawer's sections, which tools sit behind More and in the console's room column, and the copy for every irreversible action
- [ ] `art/facilitator/reference/` holds a render of each phase in progress and ready

### T63. Agenda in the retro state and the setup screen

**What to build:** The facilitator prepares the retro before anyone walks the trail: purpose, icebreaker, last retro's actions, the agenda's minutes per phase and the extras, every step optional (D16).

**Blocked by:** T62.

- [ ] The agenda is retro state: an `agenda/set` event with minutes per phase and 45, 60 and 90 minute presets; each phase's timer starts from its agenda minutes
- [ ] Purpose and icebreaker show their current values when edited, not empty fields
- [ ] A first retro can skip last retro's actions, and the review stop then says it has nothing to review
- [ ] Last retro's actions paste accepts the tool's own export and notes table rows (skipping their header and next-facilitator lines), and keeps a due date that is not a date as text rather than dropping it
- [ ] An icebreaker shuffle offers generic questions from a bank of at least 40 kept in the repo
- [ ] The vote rules a team may want to change (pebbles each, the most pebbles on one theme, topics on the agenda, topic minutes) are set here with today's values as defaults; the line under the purpose is part of the purpose, not hard-coded
- [ ] Setup opens for the facilitator on the load that created the room and stays reachable from the facilitator controls

### T64. Facilitator command bar on the run sheet

**What to build:** The dock is replaced by the command bar from T61's hand-off, rendering T62's run sheet. A facilitator who has never run it can tell, in every phase, what to say, whether the room is ready and the one thing to press.

**Blocked by:** T61, T62, T63.

- [ ] One primary button at a time; moving on before the room is ready takes one confirm that names what is not done
- [ ] The ready toast offers the next phase once every check holds, and the More drawer holds the line to say, the checks and the room tools
- [ ] Rare and risky tools (people, timer length, gather, reveal authors, close room, extras) sit behind More, and each irreversible action says so under its button
- [ ] The facilitator sees one timer, not two
- [ ] The controls mount once, so nothing typed is lost when the board opens or closes; saved purpose, icebreaker and header show their current values
- [ ] Finish, going back a phase while a topic runs or time has passed, and replacing signposts each take one confirm; moving on with cards still face down, cards in no theme or pebbles unspent names what is not done
- [ ] Agree actions offers Finish where Next would be, not a disabled Last phase
- [ ] Phase names lead everywhere; island names (campfire, summit) only follow them
- [ ] `src/dock/` is deleted; the verify features that used `[data-dock-*]` drive the new controls
- [ ] Works at 1280 by 720 and inside the board on a 390 px phone

### T78. Facilitator console in a second tab or screen

**What to build:** A facilitator with a second screen opens the console from the command bar and runs the retro from it, with the agenda and its planned times, the run sheet, the room and the hands-up queue in one view (D16).

**Blocked by:** T64, T72.

- [ ] `architect` settles how the console reaches the room: a relay through the island tab (`BroadcastChannel`, same browser only, no server change) or its own facilitator connection (a second socket the server accepts for the facilitator, which works from another device and outlives the island tab); the build log records the pick and why
- [ ] Renders T62's run sheet, so the console and the command bar never disagree about readiness or the next action
- [ ] While the console is open the command bar collapses to its pill; closing the console expands it again
- [ ] The agenda shows planned start times from T63 and whether the retro is running over or under
- [ ] Nothing in the console shows per-person card or mood activity (D5); its feed is room totals and joins and leaves only
- [ ] A verify feature drives a full phase from the console with the island tab open

### T65. Facilitator link recovery and reclaim

**What to build:** Losing the facilitator link no longer means losing the retro.

**Blocked by:** T64, T72.

- [ ] The facilitator can show and copy their own link again from the controls at any time
- [ ] Setup's invite step offers the link again with plain advice on keeping it
- [ ] Reclaim through the link in a second browser resumes the facilitator's own player rather than adding a duplicate, and the old session sees why it lost the role
- [ ] On the join screen the facilitator link sits above Join at 1280 by 720, with a 'saved it' tick before Join is enabled

### T66. QA findings from the Release 2 audit

**What to build:** The defects the Release 2 QA audit found that T64 and T65 do not already remove, each fixed with its repro as a verify check or a test.

**Blocked by:** T64, T72.

- [ ] Going back a phase and returning keeps a running topic and the phase timer, rather than marking the topic discussed and resetting the clock
- [ ] At 0:00 every viewer sees an overtime state; Advance starts the next phase's timer; Set keeps a running timer running
- [ ] Name tags never draw over the board or catch its clicks
- [ ] After reveal-authors, initials show on cards in every phase, cluster included
- [ ] A clarify nudge clears when its phase ends
- [ ] The reveal count says when it was last refreshed, and Reveal anyway shows only when a small batch is pending
- [ ] The closed screen tells the facilitator how to start a new retro, and a late joiner to a closed room sees the closed screen before the join form
- [ ] Taken colours show as taken before Join; the facilitator's name tag carries a marker; Escape leaves the board in one press while typing
- [ ] On a 390 px phone the phase strip wraps and the board keeps at least 60% of the screen
- [ ] Every other major and minor finding in `docs/audits/release-2-qa.md` is fixed or recorded as won't fix with a reason; each fix names its finding

### T67. One set of extras per room

**What to build:** The facilitator switches the room's extras from one place (D18). The grabbing flag becomes one extra among six.

**Blocked by:** T55, T64, T72.

- [ ] One `extras` set on the room (emotes, raise hand, throwables, celebrations, grab and carry, throw players) in one toys-frame field and one facilitator message, replacing `grabbing`
- [ ] Throw players defaults off; the rest default on
- [ ] A room record saved with the old grabbing flag loads with the same meaning
- [ ] Switching an extra off mid-retro drops anything held or flying of that kind

### T68. Emotes and reactions

**What to build:** A quick wheel of reactions (wave, clap, plus one, laugh, thinking, heart) shown over your head on the island and as a light, anonymous count on the board's current card or topic.

**Blocked by:** T67, T58, T94.

- [ ] Hold a key (R) or press a board button to open the wheel; one reaction per second per player at most, checked by the room server
- [ ] A reaction on the board names no one and is never sent with or near card text (D5)
- [ ] Off when the extra is off; motion stops under reduced motion and in Low

### T69. Raise hand

**What to build:** During discussion anyone can raise a hand; the facilitator sees the speaking order and lowers hands.

**Blocked by:** T67, T64.

- [ ] Raise and lower are retro events in the reducer, so the board and the island both show them (D8)
- [ ] The queue keeps order, a player can lower their own hand, the facilitator can lower anyone's, and leaving the room lowers it
- [ ] The facilitator's run sheet shows the queue while a topic runs, in the command bar and in the console when T78 has shipped
- [ ] A raised hand shows over the player's head on the island

### T70. Throwables: beach ball and paper planes

**What to build:** Two toys for the walk between stops, on T39's grab and throw: a beach ball anyone can bat around, and a paper plane each player can fold at the campfire and throw.

**Blocked by:** T67.

- [ ] Both use the existing carry table and server-checked throws; neither knocks back or targets a player
- [ ] Paper planes carry no text
- [ ] They respawn at their stop after landing in the sea, and they draw as one instanced mesh per kind

### T71. Celebrations

**What to build:** Short shared moments at the retro's beats, built to `art/motion/fx.json` (D22): confetti when cards are revealed, in the world and on the board; sparks from the campfire when the mood check closes; the tally cover over the vote station shattering when voting closes, just before the stacks drop in; fireworks over the summit at the finish.

**Blocked by:** T67, T58, T87, T94.

- [ ] Driven by retro state changes every client already receives, not by new messages, and never by a player's own cards or a pending count (D5)
- [ ] Each world effect is one pooled draw from T94; the board's confetti uses canvas-confetti
- [ ] The tally cover is a pre-fractured prop: its chunks freeze for 60 to 100 ms, fly and shrink away, and the camera never moves. With `celebrations` off it simply disappears
- [ ] Under 2 seconds each; Medium halves the particles; nothing in Low or under reduced motion; within the draw-call budget, measured

### T79. Feedback on every interaction

**What to build:** Every action a player takes answers back with a short, readable animation, so the island feels alive and the retro's progress is visible: a card arcs from the composer to its monolith and lands face down, a revealed card flips, a pebble drops and settles on its tower, a theme's tower grows as cards join it, a flag unfurls when planted, a signpost topples or is carried uphill, the mood log catches in the fire. Landings carry a small impact.

**Blocked by:** T58, T87, T94.

- [ ] Built on T94's motion layer (GSAP for authored motions, maath for follow motion), driven from the retro state change, so remote players see the same thing (D22 replaces the earlier "no new library")
- [ ] The reveal flip follows `art/motion/motion.json`: column order with a server shuffle inside each column, one fixed gap, capped total, the tuned ease, lift and wobble
- [ ] Each motion lasts under 600 ms (a reveal batch within `motion.json`'s cap), never delays the state change it shows, and the board shows the same moment as a light highlight
- [ ] Pebbles, flags and a toppling signpost land with `fx.json`'s impact (ring, dust or sparks); throwables and thrown players get the same once T70 and T41 exist, with a 60 to 100 ms freeze on a thrown player's landing; no camera shake
- [ ] Low keeps only the motions that carry meaning (land, flip, settle) with no particles; reduced motion shows static highlights only
- [ ] Nothing in any motion's timing or origin points at a card's writer: other players' cards land face down at the monolith at the next refresh, not as they are written (D5)
- [ ] Within the draw-call budget with every motion running at once, measured

### T87. Effects look-dev

**What to build:** Every effect is tuned in a look-dev page before code, as the card motion was in `art/motion/lab.html`: the spawn poof, the landing impacts, the tally-cover break, confetti, campfire sparks, fireworks, the three phase covers and the teleport iris, drawn with the island's toon ramp, ink and palette (D22).

**Blocked by:** None.

- [ ] `art/motion/fx-lab.html` plays each effect on the island's look, with presets, the High, Medium and Low versions side by side, and a JSON export
- [ ] `art/motion/fx.json` holds the chosen counts, lifetimes, sizes, colour roles, blending and timings per tier, and the cover and iris timings; any new colour role goes into `art/island/look.json` first
- [ ] Cover masks for context, vote and finish in `art/motion/masks/`: greyscale, a stepped edge, shapes from the island, with a reference render of each
- [ ] The tally cover's shape and fracture are specified, with a reference render
- [ ] The three.quarks verdict is recorded in `fx.json` with its reason, by D22's trigger

### T94. Motion foundation

**What to build:** The shared layer every motion and effect builds on (D22), so T68, T71, T79 and T95 do not each grow their own.

**Blocked by:** T58.

- [ ] GSAP and `@gsap/react` added; GSAP's clock follows R3F's frame loop, so Low's 30 Hz and a paused canvas pause it too
- [ ] One helper answers "reduced motion?" (the OS setting or a new setting) and "what may run in this tier?"; `NotesSheet.tsx`'s private copy goes
- [ ] A pooled particle layer: one instanced or points draw per material, dead instances at scale 0, opaque puffs on the ink pass and glows on the no-ink layer, every material prewarmed in `ShaderWarmup`
- [ ] canvas-confetti added for the board, off under reduced motion
- [ ] Measured: with the layer mounted and nothing playing, draw calls and idle frame time are unchanged

### T95. Phase transitions and the teleport iris

**What to build:** A phase change reads as a beat everyone shares, and a gather reads as a jump, without anyone losing control (D22).

**Blocked by:** T87, T94.

- [ ] Entering context, entering vote and the finish play `fx.json`'s cover (about 0.8 seconds) for everyone, from the view change; the other phase changes show a banner naming the phase and pulse the beacon
- [ ] Players keep moving and typing under a cover; a late joiner or a reconnect sees none
- [ ] The facilitator's gather replaces the black fade with a per-player iris centred on the player; the camera never moves for a transition
- [ ] The board shows the banner only; Low and reduced motion get a 150 ms fade; never more than one cover a second
- [ ] At most one extra full-screen draw while a cover plays, prewarmed and measured

### T96. Stings and a mute

**What to build:** A few short sounds mark the retro's beats, quiet by default and easy to silence, since players are usually on a call (D22).

**Blocked by:** None.

- [ ] Stings synthesised with Web Audio (no audio files): a phase cover, a phase banner, the reveal (a rising pentatonic note per flip) and each celebration; the gather horn moves onto the same mixer
- [ ] Quiet by default, with one mute in settings, remembered per device
- [ ] Nothing plays on routine interactions, and no sound fires from a player's own card or a pending count (D5)
- [ ] Audio starts only after a user gesture, as the horn does today

### T80. Notes that paste cleanly into Miro

**What to build:** A facilitator moves the finished retro into the team's Miro board in two pastes, and it lands tidy: themes as columns of sticky notes, actions as a grid. The Markdown download stays as the archive. Copy and paste only, no credentials, so D9 holds (its text is amended from a plain-text table to a clipboard table).

**Blocked by:** T64.

- [ ] Copy themes for Miro writes one clipboard item with `text/html` (a table) and `text/plain` (tab-separated): one column per theme by votes, the theme name and votes in row one, its cards below, each card prefixed with its column, loose cards last; Miro's Paste as sticky notes turns it into grouped stickies
- [ ] Copy actions for Miro writes the same pair for a grid: outcome, owner, due, link and status per action, the next facilitator last; it replaces the pipe-joined export
- [ ] Copy summary writes an HTML bulleted list (purpose, mood, previous actions, discussed topics, and a recap line: people, cards, themes, previous actions done), the one rich format Miro keeps from other apps
- [ ] A payload over Miro's 6,000-character paste limit is split into numbered parts with one button each
- [ ] Every copy works from the command bar, the console and the summit notes sheet; the clipboard falls back to selecting the text when refused
- [ ] The maintainer pastes all three into a scratch Miro board and the build log records what each became, with a screenshot, before the layout is final (Miro needs a login, so this step pauses for a person)
- [ ] No copy carries an author: the notes print none today (`src/retro/notes.ts`), and the Miro copies keep it that way

### T82. Retro formats beyond three columns

**What to build:** The facilitator picks the retro's format in setup: went well, to improve, questions (today's), start, stop, continue, 4Ls, mad, sad, glad, sailboat, or starfish. The monoliths, the board's columns, the exports and the notes all follow.

**Blocked by:** T63, T72.

- [ ] The columns are data in the retro state (a format id and its column labels and colours), not the fixed `COLUMNS` type; the reducer and projection tests cover two formats
- [ ] Before code: the island lab adds column colours for five columns and four- and five-monolith meadow layouts to `art/island/look.json` (it has three of each today), approved like any look-dev change
- [ ] Between three and five columns; the meadow draws one monolith per column with its label
- [ ] The format cannot change after the first card is written
- [ ] Room records saved before formats existed load as today's three columns

### T83. Team health check

**What to build:** An optional check at the campfire: five to seven statements (for example "We release with confidence", "We have fun") each scored 1 to 5. Players tap their scores on the board. In the world the campfire gains one plain stone per person who has answered, so the room sees the count and nothing else; the radar of totals shows only once the facilitator closes it.

**Blocked by:** T63, T72.

- [ ] Statements are chosen in setup from a generic bank, and can be edited
- [ ] Scores are retro events with the mood check's rules: one answer per person per statement, no individual score ever leaves the server, the radar shows only after close and only with three or more answers (D5)
- [ ] No score is ever given by where a player stands or what they hold, because everyone sees everyone's position (the same leak T84 avoids); the campfire's stones are identical and placed in a fixed order, not by player
- [ ] The notes carry the radar's totals, so the next retro can compare by pasting them back in setup
- [ ] The board's radar is plain SVG and works in Board only (checked once T59 has merged)

### T84. Wrap-up rating and confidence votes

**What to build:** Two quick reads at the summit. Each planted action gets a confidence vote (how sure are we this happens, 1 to 5), and the retro ends with a one-tap rating of how worthwhile the hour was.

**Blocked by:** T64, T72.

- [ ] Both are retro events; totals show only after the facilitator closes them and only with three or more answers (D5)
- [ ] In the world: hold up a numbered flag at an action, step onto one of five stones for the rating; on the board: five buttons each. Everyone sees everyone's position, so no one else can read a choice: a flag's number shows only on its holder's screen, and each client draws the five stones in its own shuffled order
- [ ] Both land in the notes, and in the Miro summary once T80 has merged (whichever of the two merges second adds it)

### T85. Discussion notes per topic

**What to build:** While a topic runs, the facilitator types a few lines of what was said and decided. They show on a sign at the ridge and on the board, and land in the notes under that topic. The ridge has no sign today (braziers, pebbles and the cave), so the island lab adds one to `art/island/look.json` first.

**Blocked by:** T64, T72.

- [ ] Only the facilitator writes them, so no note points at another person's view
- [ ] Saved with the topic, kept through going back a phase, capped at the long-text limit

### T86. Follow the facilitator

**What to build:** A player can opt in to follow the facilitator: their camera trails the facilitator's view between stops, and the board scrolls to the stop the facilitator is at. Nobody is moved without choosing to (D18), unlike gather, which stays the facilitator's one teleport.

**Blocked by:** T64.

- [ ] A Follow button on the facilitator's name tag and on the board; any movement key or Esc stops following
- [ ] Camera only: the follower's own body stays where it is unless they walk
- [ ] Works in first person and orbit, and is off in Board only, where the board scroll still follows

### T88. Actions need only their text

**What to build:** Typing an action's outcome and pressing Enter plants its flag. Owner and due are optional and come pre-filled (D21): the owner is **the team** unless someone picks a player in the room or types a name for **someone outside**, and the due is **next retro** unless someone picks a date or **none**. Finish never refuses because of an action: it plants every draft that has text and drops the empty ones, after one confirm that lists both. This fixes the most common complaint from users: many real actions have no single owner and no date, and the gate cost about 15 of the 24 clicks between closing the vote and downloading the report.

**Blocked by:** T63.

- [ ] A flag plants with only an outcome; the reducer accepts it with owner "the team" and due "next retro", with a test, and refuses an empty outcome
- [ ] Owner is one of a player in the room, the team, someone outside (free text, required to be non-empty), or none. Due is a date, next retro, or none. The reducer refuses anything else
- [ ] The owner must be present only when the owner is being set or changed; editing the link, progress or outcome of a flag whose owner has left succeeds, with a test
- [ ] Carried and re-scoped actions arrive with their old owner as someone outside (or the team when it was blank) and their old due if it was a date, otherwise next retro; T63's `dueHint` text still shows beside it
- [ ] `retro/finish` plants drafts with text and drops empty drafts; the finish confirm lists how many of each; the `not-finishable` rejection and its dock copy are gone
- [ ] The notes, report, export and hover preview print "the team", the outside name, "next retro" or "-" for each case
- [ ] The copy that names the old rule is rewritten: "one owner who is here, and a date" (`ActionsPanel.tsx`) and "each with an owner and a due date" (`board/phases.ts`)
- [ ] The board's action form takes Enter to plant, and its owner and due controls default to the team and next retro so they need no clicks

### T89. Reopen after Finish, and notes before it

**What to build:** A typo or missing owner noticed on the summit printout can still be fixed. Until the room closes, the facilitator can step back from `done` to Agree actions, fix it, and finish again. The notes can be downloaded in the Agree actions phase too, so closing the room never loses the retro (D21 amends D10's read-only `done`).

**Blocked by:** T88.

- [ ] `phase/back` from `done` returns to `actions`, keeps every action and the finish header, and the next Finish replaces the old finish time; reducer test
- [ ] The run sheet or dock offers Reopen in `done`, with the line "Changes the notes everyone has downloaded" under it
- [ ] Download notes works in `actions` and labels the file as a draft until Finish
- [ ] Closing the room still says it deletes everything, and names whether the notes were downloaded since the last change

### T90. Actions, experiments and insights

**What to build:** Every outcome at the summit is one of three kinds (D21). An **action** is something to do. An **experiment** is something the team will try, which the next retro checks. An **insight** is something the room learned that needs no action. A retro can end with zero actions and say so.

**Blocked by:** T88.

- [ ] `Action` gains `kind: 'action' | 'experiment' | 'insight'`, defaulting to action; an old record loads with every action as `action`; reducer and record tests
- [ ] An insight has no owner, due or progress, plants no flag, and is never counted as an open item
- [ ] The board's form offers the three kinds as one row of choices next to the outcome, action selected
- [ ] In the world, an experiment's flag has a different cloth from an action's, and an insight shows as a lantern by the summit pole. Both are built from existing kit pieces and the toon palette in `art/island/look.json`; if either needs a new asset, stop and hand back for look-dev
- [ ] The notes and report list experiments, then actions, then insights, each under its own heading; "No actions agreed." becomes "No actions or experiments, N insights." when that is true
- [ ] The export writes the kind as a field

### T91. Open items open the next retro

**What to build:** Last retro's open actions and experiments arrive on the signposts with everything already filled in, so keeping one is one click. The export ends with readable lines of open items that the paste reads back exactly (D21). Items owned by someone outside the team get their own list in the report, oldest first. Copy and paste only, nothing stored (D4, D9).

**Blocked by:** T90.

- [ ] The export ends with one line per open action or experiment: `outcome | owner | due | kind | retros waited: N`, after a `Carry forward:` line; insights and done items are left out
- [ ] The paste reads those lines, T63's formats, and the older `text | owner | due` lines; a test pastes a real export and gets the same items with owner, due, kind and age
- [ ] Each signpost shows its kind and how many retros it has waited. Keep creates the draft with owner, due and kind filled in and adds one to its age; done and re-scope work as today
- [ ] The report's "Waiting on others" list shows items owned by someone outside, sorted by retros waited, with the oldest first
- [ ] An experiment's signpost asks "Did it work?" and offers keep it, drop it, or make it a habit (done)

### T92. Any theme can be a topic

**What to build:** The vote ranking orders the topics but no longer limits them. The facilitator can start any theme as a topic, so an urgent theme with few votes can still be discussed (D21). The agenda's suggested topics stay as T63 configures them.

**Blocked by:** T63.

- [ ] `topic/start` accepts any theme while the vote is closed; the `not-on-agenda` rejection is removed; reducer test
- [ ] The vote panel and run sheet list the suggested topics first, then the rest under "More themes", each with a Start button for the facilitator

### T93. Draft flags on the summit and the nudge at four

**What to build:** The island shows an action as soon as anyone starts it. A draft is a furled flag at the summit that unfurls once it has text, so the world and the board never disagree about what was agreed. A fourth action or experiment shows a note that one to three get done more often. It never refuses (D21).

**Blocked by:** T88.

- [ ] `flags()` in `src/world/stations/layout.ts` draws drafts as furled flags in the same rings, unfurling with the motion in `art/motion/motion.json`; layout test
- [ ] The nudge shows on the board and the run sheet from the fourth non-insight outcome, with the line "Teams that pick one to three get more of them done", and can be dismissed for the room by the facilitator
- [ ] No rejection code is added for the count

### T73. Embed entry and runtime room config

**What to build:** Another host page can mount the whole app into an element with its own room host and base path, so a downstream deployment needs no fork (D15, D19).

**Blocked by:** T72.

- [ ] `mountRetroIsland(element, { roomHost, assetBase })` mounts and unmounts cleanly; the Vite page uses the same entry
- [ ] The room host comes from that config, then `VITE_ROOM_HOST`
- [ ] Assets resolve from `assetBase`, so the app runs under a sub-path
- [ ] No global it sets leaks after unmount, and the dev hooks exist only in dev builds

### T76. In-app help and first-run hints

**What to build:** A player who joins late or forgets a key can find every control and the anonymity rules without asking.

**Blocked by:** T64, T67.

- [ ] A help panel (`?` key and a board button) lists every control, including grab (G), each enabled extra and board mode
- [ ] The controls hint comes back from the help panel after it has faded
- [ ] Plain-words anonymity: who sees card text when, and what reveal authors does

### T75. Docs for facilitators, players and self-hosting, and the licence

**What to build:** A team can adopt Retro Island from the docs alone.

**Blocked by:** T64, T58, T72.

- [ ] `docs/facilitator-guide.md`: before, during and after the retro, phase by phase with screenshots from the run sheet, including keeping the facilitator link
- [ ] `docs/player-guide.md`: joining, controls, board mode and quality tiers, anonymity
- [ ] `docs/self-host.md`: Cloudflare and Vercel, and the Node image on any container host, with the free-tier limits and the deploy order (room server before the site)
- [ ] `docs/troubleshooting.md`: room server not configured, blocked WebSockets on a corporate network, another tab, a lost facilitator link, a slow machine, a deploy mid-retro
- [ ] `docs/data-handling.md`: what passes through the room server, how long rooms live, who keeps the notes
- [ ] A `LICENSE` file per D20; README links every guide

### T77. Release dry run and checklist

**What to build:** Proof that a team that did not build it can run a full retro.

**Blocked by:** T75, T76, T66, T59, T69.

- [ ] A full retro with at least five people from another team, a facilitator new to the tool, one machine on Low and one on Board only, run from the docs alone
- [ ] Every issue raised is fixed or filed before the release
- [ ] `docs/release-checklist.md` lists the steps for future releases, with `verify.mjs all` green on a real GPU as the first

---

## Release 1: one retro (archived)

Revised on 7 October 2026 after every decision in `docs/open-decisions.md` was closed. These cards rebuild the prototype as a multiplayer TypeScript and react-three-fiber app for one retro on Tuesday 13 October (D14). No card is blocked by a decision any more.

Amended later on 7 October after a second grill on new feature asks: T34 to T38 join the Tuesday tier, T39 to T42 are stretch, and T13, T15, T20, T27, T28 and T29 are revised (D1, D5, D9 and D11 amendments).

Work the **frontier**: any ticket whose blockers are all done. The four gates from D7 ordered this release, and the stretch rule S came with them. They are history now and stop nothing; Release 2 follows its own gates at the top of this file.

| Gate | When | Must be true |
|---|---|---|
| G1 | Thu 8 Oct, night | T01, T26, T05 done, including a WebSocket connection from a work laptop. Missed: art drops to a 5-hour look pass on primitives. |
| G2 | Sat 10 Oct, night | T06, T07, T08, T15 done. Missed: art stops, Sunday goes to multiplayer. |
| G3 | Sun 11 Oct, night | Art freeze. Anything not integrated is cut. |
| G4 | Mon 12 Oct, evening | T25 dry run passes. Missed: Tuesday runs on the usual board. |
| S | After G2 | Stretch tickets start only once G2 is green, behind a dock kill flag. Anything not integrated by G3 is cut. |

## Tracker

Status values: todo, doing, done, cut. Hours are planning estimates.

| ID | Ticket | Gate | Hours | Status | Blocked by |
|---|---|---|---|---|---|
| T01 | Scrub history, push and deploy | G1 | 1.5 | todo | None |
| T26 | TypeScript and R3F scaffold, prototype retired to reference | G1 | 1.5 | todo | T01 |
| T29 | Pre-retro admin | G4 | 0.5 | todo | None |
| T32 | Character look-dev and hand-off | G3 | 1 | todo | None |
| T18 | House-head character in Blender | G3 | 4 | todo | T01, T32 |
| T02 | Retro reducer with phase rules and tests | G2 | 3 | todo | T26 |
| T05 | Two browsers share one island | G1 | 4 | todo | T01, T26 |
| T20 | Movement and camera feel | G2 | 1.5 | todo | T26 |
| T04 | Board shell | G2 | 2 | todo | T02 |
| T06 | Shared retro state with server-held secrets | G2 | 4 | todo | T02, T04, T05 |
| T08 | Join, reconnect and room lifecycle | G2 | 2 | todo | T07 |
| T07 | Facilitator dock and secret link | G2 | 2 | todo | T06 |
| T27 | Reflections: add, edit and reveal cards | G2 | 1.5 | todo | T04, T07 |
| T10 | Campfire mood check and icebreaker | G2 | 1 | todo | T04, T07 |
| T11 | Previous actions on the signposts | G2 | 1.5 | todo | T04, T07 |
| T12 | Cluster on the board, clarify by private ping | G2 | 2.5 | todo | T27 |
| T13 | Hidden-tally voting and timeboxed topics | G2 | 2.5 | todo | T07, T12 |
| T15 | Action flags and the wrap-up export | G2 | 1.5 | todo | T04, T07, T11 |
| T28 | The world reflects retro state | G2 | 3 | todo | T07, T20 |
| T33 | Island look-dev and hand-off | G3 | 1 | todo | None |
| T19 | Island from CC0 kits under one toon shader | G3 | 5 | todo | T28, T33 |
| T31 | House-head in the world | G3 | 1 | todo | T18, T28 |
| T22 | Performance budget and automatic quality | G3 | 1.5 | todo | T19, T31 |
| T25 | Monday dry run | G4 | 1.5 | todo | T07, T08, T10, T13, T15, T28, T29, T36, T38 |
| T30 | Run Tuesday's retro | Tue | 1 | todo | T25 |
| T34 | First-person camera and input modes | G2 | 1.5 | todo | T20 |
| T35 | Hover HUD card preview | G3 | 1 | todo | T27, T34 |
| T36 | Initials and the reveal-authors action | G2 | 1.5 | todo | T07, T27 |
| T37 | Crystal projection | G3 | 2 | todo | T13, T28, T34 |
| T38 | Finish retro, summit printout and full-notes download | G2 | 2 | todo | T15, T28 |
| T39 | Grab, carry, place and throw | S | 3 | todo | T28, T34 |
| T40 | Pencils and pencil-gated writing at pillars | S | 1 | todo | T27, T39 |
| T41 | Pick up and throw players | S | 2.5 | todo | T05, T39 |
| T42 | Hand-placed pebbles | S | 0.5 | todo | T13, T39 |
| T43 | Egg weapons: five kinds, seeded spots, knockback | S | 3 | cut | T39, T41 |
| T44 | Horizon islands and the open sea after the summit | S | 2 | todo | T19 |
| T45 | Whirlpool exit beside the peak | S | 1.5 | todo | T44 |
| T46 | Candy-coloured trees and a shed | S | 1 | todo | T19 |
| T47 | Crystal card at eye height and a flush stone base | S | 1 | todo | T37 |
| T48 | Hover previews for flags and signposts | S | 1 | todo | T35 |
| T49 | Card cubes in their author's colour | S | 1.5 | todo | T36 |
| T50 | Facilitator QA fixes | S | 3 | todo | T07 |
| T51 | Formatted summit printout facing the peak | S | 1.5 | todo | T38 |
| T52 | First-person chibi arms and their animations | S | 2 | todo | T31, T34 |
| T53 | Ridge cave rock moved off the trail | S | 0.5 | todo | T19 |
| T54 | Closer orbit camera and screen-space ink | S | 1.5 | todo | T20, T19 |

Total estimate: about 60 hours for Tuesday plus about 7 hours of stretch, against about 35 committed. Cut order if behind: stretch tickets (T39 to T42) never start, then T22, T19, T31 and T18 first (the gates enforce this; T32 and T33 are cheap and stay useful for a later build), then T11's re-scope flow, T10's icebreaker, T12's clarify ping, T38's printout animation (a static sheet remains), T35 and T37.

Cut and kept for traceability: T03 (CI, solo one-off), T09 (rules merged into T02, guidance into T28), T14 (parking cave), T16 (voice balance), T17 (pipeline decided in D7), T21 (emotes and hand-up queue), T23 (touch and reduced motion; board mode covers keyboard), T24 (onboarding; a controls hint lives in T20).

**Frontier today:** T01, T29 and T32. T01 rewrites history, so it runs alone before any other prompt commits. Prompts for every code ticket are in `prompts/`.

---

## T01. Scrub history, push and deploy

**What to build:** The repository lives on the maintainer's own GitHub as a private repo, contains no team-specific content anywhere in its history, and deploys to Vercel on every push.

**Blocked by:** None.

- [ ] The existing commits are rewritten to replace every team-specific string with generic text, keeping the commit structure (D1, D13)
- [ ] A search of every commit for the removed strings returns nothing
- [ ] Private repository created and pushed; Vercel project builds from `main` and serves the current build
- [ ] A pull request produces a working preview URL

## T26. TypeScript and R3F scaffold, prototype retired to reference

**What to build:** A TypeScript, React and react-three-fiber app on current three.js that renders a capsule on a plane, with the old prototype kept under `reference/` as the behaviour spec (D8).

**Blocked by:** T01 (the history rewrite lands before any new commit).

- [ ] `reference/` holds the prototype, excluded from the build
- [ ] Vite, TypeScript strict mode, React, R3F, drei, postprocessing and Vitest installed; three is no longer pinned to r128
- [ ] `npm run dev`, `npm run build`, `npm test` all work, and the README commands are updated

## T29. Pre-retro admin

**What to build:** Everything Tuesday needs that is not code.

**Blocked by:** None.

- [ ] Confirmation that the team may send candid card content through the hosting providers and that the facilitator may keep the full notes after the room is wiped (D1 open condition and amendment). Blocks T25.
- [ ] Tuesday's facilitator named and invited to the dry run (D3)
- [ ] Dry run booked for Monday evening with at least three people on work laptops
- [ ] The usual retro board prepared as the fallback

## T32. Character look-dev and hand-off

**What to build:** Nothing in the app. The maintainer designs the house-head in the look-dev page (published from `art/house-head/lab.html`), saves variants, compares them at game distance and in the 16-colour lineup, and marks one as chosen. Claude then commits the hand-off that T18 builds from.

**Blocked by:** None. Design runs before the build, in parallel with wave 0 to 2.

- [x] One locked base design with a fixed preset per palette colour, readable at game distance and at maximum zoom out
- [x] Under the 5,000 triangle budget shown in the lab (largest preset 2,848)
- [x] `art/house-head/spec.json` committed with the base, the 16 presets, the palette and the idle timings
- [x] `art/house-head/reference/` holds renders at close, game and far camera, every preset, both lineups and each idle act

## T33. Island look-dev and hand-off

**What to build:** Nothing in the app. The maintainer sets the island's look before T19: palette, toon steps and outline weight, sky and fog, and a reference for each station, so T19 matches a chosen direction instead of inventing one.

**Blocked by:** None. Best done once T32 is chosen, so the island is judged with the character in it.

- [x] Palette, shading and outline settings committed to `art/island/look.json`
- [x] A reference image or sketch per station in `art/island/stations/`
- [x] Source and licence noted for every external reference image

## T18. House-head character in Blender

**What to build:** The character people play: a house for a head, window eyes, door mouth, roof and chimney, in a pastel palette, rigged and exported as GLB.

**Blocked by:** T01 (the history rewrite lands before any new commit), T32 (the chosen design). Integration into the world is T31.

- [ ] Under 5,000 triangles (D12)
- [ ] Idle, walk, run and jump animations, plus the idle acts and blink, blending cleanly through `useAnimations`
- [ ] All 16 presets from one GLB via material tints and variant meshes, not separate models
- [ ] Exported to `public/models/house-head.glb` by a script that rebuilds it from scratch
- [ ] Readable at the default camera distance and at maximum zoom out in a dev-only viewer

## T02. Retro reducer with phase rules and tests

**What to build:** No visible change. The reducer covers every phase's events, so later tickets build UI against it and add a rule here (with a test) only when one is missing. The whole retro (phase, timer, mood, previous actions, cards, towers, votes, topics, flags) is a plain serialisable object changed only through named events by a pure TypeScript reducer with no React or three imports, so the room server and the client run the same code (D8).

**Blocked by:** T26.

- [ ] Every change is a named, typed event
- [ ] Phase rules live here: writes gated by phase, cards open through clustering, facilitator can step back without data loss, reveal is irreversible (D10)
- [ ] Limits enforced here: three pebbles per person, one mood log per person, a flag needs outcome, exactly one owner and a date
- [ ] A projection function produces each player's view: other people's card text hidden before reveal, authors never included, tallies hidden before close (D5)
- [ ] Vitest covers every rule above, including the projection

## T05. Two browsers share one island

**What to build:** Two people open the same room link on the deployed site, pick a name and colour, and see each other walk in real time. The tracer bullet through the whole network stack (D2).

**Blocked by:** T01, T26.

- [ ] A Cloudflare Worker with one `partyserver` Durable Object per room, on the free plan, deployed from the repo
- [ ] Creating a room gives a link with a random 128-bit room ID (D3)
- [ ] The server broadcasts one batched position snapshot at up to 10 Hz; clients interpolate
- [ ] A closed tab disappears for everyone within a few seconds
- [ ] Connects from a work laptop on the corporate network (G1 condition, D12)

## T20. Movement and camera feel

**What to build:** Walking feels good in the rebuilt app: the camera never clips, slopes are handled, nobody gets stuck or lost in the sea, and a first-time player sees the controls.

**Blocked by:** T26.

- [ ] Camera never passes through terrain or large props
- [ ] Falling in the water returns you to the nearest trail point
- [ ] Movement is frame-rate independent
- [ ] A small controls hint (walk, interact, board) shows until each has been used once
- [ ] Revised by T34: first person becomes the default and this orbit rig becomes the toggled view

## T04. Board shell

**What to build:** The flat board, one key away, showing phase, timer, goal and the current state, as the place every retro action can be done without the 3D world.

**Blocked by:** T02.

- [ ] Tab toggles board and world without losing input
- [ ] Phase strip, timer and current goal always visible
- [ ] Usable at laptop width with keyboard only, visible focus on every control

## T06. Shared retro state with server-held secrets

**What to build:** Everyone in the room sees the same retro. The Durable Object owns state, applies the T02 reducer, and sends each player only their projection.

**Blocked by:** T02, T04 (the board's store swaps to the room), T05.

- [ ] Retro events travel on a reliable, ordered, acknowledged channel separate from positions
- [ ] Before reveal, other clients receive only a count of pending cards per column; after a reveal batch, text with fresh IDs and no player-linked field, verified in captured WebSocket frames, not the screen (D5)
- [ ] Out-of-phase and over-limit events are rejected by the server
- [ ] Two people acting at once never produce diverging state

## T08. Join, reconnect and room lifecycle

**What to build:** A late or dropped player lands in the current phase with full state and their own cards and pebbles; rooms survive restarts and are wiped on schedule.

**Blocked by:** T07 (both edit the room's connection handling, and persistence stores the facilitator token).

- [ ] A player token in local storage restores the same character after a refresh; no duplicates
- [ ] Colours are unique; the room caps at 16 players (D12)
- [ ] State is written to the room's Durable Object storage and survives an eviction or restart
- [ ] State is wiped when the facilitator closes the room or 24 hours after creation, whichever is first (D1 amendment)

## T07. Facilitator dock and secret link

**What to build:** Only the holder of the secret facilitator link sees the dock and can advance or step back the phase, change the timer, reveal cards, close voting, gather everyone and remove a player (D3).

**Blocked by:** T06.

- [ ] Creating a room yields a separate secret facilitator link
- [ ] Non-facilitators never receive the dock and the server rejects its events from them
- [ ] Handover is a dock action; opening the secret link reclaims the role
- [ ] Gather moves every player to the current stop

## T27. Reflections: add, edit and reveal cards

**What to build:** People add cards to the three columns from the board or a monolith; cards land face down; the facilitator reveals.

**Blocked by:** T04, T07 (reveal lives in the dock).

- [ ] Add, edit and delete only your own cards; text limit 140 characters
- [ ] Your own cards are readable to you before reveal; nobody else's are
- [ ] Reveal works in batches with fresh IDs and shuffled order; cards added later wait for the next batch; authors are not shown until T36's reveal-authors action
- [ ] Pending counts per column update in steps (every 30 seconds and at each reveal), never live (D5 amendment)

## T10. Campfire mood check and icebreaker

**What to build:** The opening five minutes: a purpose line, the candid-and-kind reminder, one changeable mood log per person, a fire showing only the aggregate, and an icebreaker prompt the facilitator sets.

**Blocked by:** T04, T07 (purpose and icebreaker are dock inputs).

- [ ] No client can learn an individual's mood: only a count until the check closes, then a histogram if three or more logged
- [ ] Purpose line and icebreaker are entered by the facilitator, not hard-coded (D1)

## T11. Previous actions on the signposts

**What to build:** The facilitator pastes last retro's actions as plain text; each becomes a signpost the group marks done, still relevant or re-scoped (D4).

**Blocked by:** T04, T07 (pasting previous actions is a dock input).

- [ ] Paste accepts one action per line, with optional owner and date
- [ ] Zero to twelve signposts lay out sensibly
- [ ] Still-relevant and re-scoped actions arrive at the summit as flags for T15

## T12. Cluster on the board, clarify by private ping

**What to build:** On the board, people drag revealed cards into named themes; anyone can ask for clarification and the author is nudged privately (D11, D5).

**Blocked by:** T27.

- [ ] Drag a card onto another to create a theme; drag out to remove; rename and merge themes
- [ ] Two people dragging at once resolves predictably (server order wins)
- [ ] A clarify ping reaches only the author, and nobody learns who that is

## T13. Hidden-tally voting and timeboxed topics

**What to build:** Three pebbles each, totals hidden until the facilitator closes voting, then the top themes discussed one at a time with a burning-down timebox.

**Blocked by:** T07, T12 (closing voting and topic timeboxes are dock actions).

- [ ] Pebbles can be taken back before close; tallies never reach clients before close
- [ ] Ties at the cut-off are resolved by an explicit rule shown on screen
- [ ] The facilitator starts, extends and ends each topic; the current topic is unmistakable on the board and in the world
- [ ] In the world, a player votes by looking at a theme tower and pressing interact; a pebble drops on, and interact again takes it back
- [ ] Each player sees only their own pebbles until voting closes, then every tower's stack drops in at once

## T15. Action flags and the wrap-up export

**What to build:** The closing ten minutes: flags with a clear outcome, exactly one owner, a date and an optional link; a plain-text action table and next facilitator ready to paste (D9).

**Blocked by:** T04, T07, T11 (the export lives in the dock).

- [ ] A flag cannot be planted without outcome, one owner and a date; flags can be edited and removed
- [ ] The export header and destination are typed by the facilitator; nothing company-specific is hard-coded (D1)
- [ ] The compass picks the next facilitator from people present, skipping the current one
- [ ] Revised by T38: the export becomes the facilitator's full-notes download at Finish retro (D1 and D9 amendments)

## T28. The world reflects retro state

**What to build:** The island is a second view of the same state: stations open and close with the phase, cards are blocks, themes are towers, votes are pebbles, actions are flags, and the current stop is obvious from anywhere.

**Blocked by:** T07 (gather and the dock), T20.

- [ ] Each station's interaction opens the same flow as the board and obeys the same phase rules
- [ ] Out-of-phase stations say when they open
- [ ] The current stop is marked from anywhere on the island
- [ ] Works with placeholder geometry, so the retro survives if T19 is cut
- [ ] Cards are cubes on their column's pillar; revealed cubes are readable through T35's hover HUD

## T19. Island from CC0 kits under one toon shader

**What to build:** The island and its six stations rebuilt from CC0 kits with one toon shader, outlines and a pastel palette, lit from dawn to golden hour across the hour (D7).

**Blocked by:** T28, T33 (the chosen look).

- [ ] Each station is recognisable from the trail
- [ ] Sun position follows elapsed retro time
- [ ] Kit licences recorded in the repo

## T31. House-head in the world

**What to build:** The T18 character replaces the capsule for every player, tinted to their colour, animated by their movement.

**Blocked by:** T18, T28. Starts only once G2 is green.

- [ ] Every player renders as their colour's preset: tint, windows, door, trim, chimney and glow
- [ ] Idle, walk, run and jump play from movement state, for remote players too
- [ ] Standing players blink and play idle acts on their own timers
- [ ] Name tags stay readable above the roof

## T22. Performance budget and automatic quality

**What to build:** A steady frame rate with twelve players on the weakest work laptop running a video call (D12).

**Blocked by:** T19, T31.

- [ ] Under 150 draw calls with instancing; pixel ratio capped at 1.5; one shadow-casting light
- [ ] Shadows, then pixel ratio, drop automatically when frame time stays above 33 ms for 2 seconds
- [ ] 60 fps on Apple Silicon and at least 30 fps on the weakest laptop, measured with a full room

## T25. Monday dry run

**What to build:** The full hour, sped up, run with at least three people on work laptops on the corporate network, led by Tuesday's facilitator.

**Blocked by:** T07, T08, T10, T13, T15, T28, T29.

- [ ] Every phase completes on both the board and the world
- [ ] A forced refresh and a facilitator disconnect both recover
- [ ] Card text and authors confirmed absent from other clients' network traffic before reveal
- [ ] Go or no-go recorded for Tuesday (G4)

## T30. Run Tuesday's retro

**What to build:** The real retrospective with twelve people, with the usual board open as the fallback.

**Blocked by:** T25.

- [ ] No deploys from Tuesday morning until the retro ends (D2)
- [ ] The action table is pasted to the team's channel by a human
- [ ] The room is closed at the end, wiping its state

---

## Added after the feature grill (7 October)

## T34. First-person camera and input modes

**What to build:** The player sees the island through their own eyes by default, with a key to switch to the T20 orbit view so people can still see their house-head.

**Blocked by:** T20.

- [ ] First person by default; one key toggles to the T20 orbit rig and back, keeping the facing direction
- [ ] Hands or sleeves rendered in the player's colour in first person
- [ ] Exactly one input mode at a time: explore (pointer locked, movement on), typing (pointer released, keys go to the field) and board (T04); typing W in a card never moves the player
- [ ] Field of view and mouse sensitivity settings
- [ ] One crosshair raycast against an interactable layer with a maximum reach, shared by T35, T13's voting, T37 and T39

## T35. Hover HUD card preview

**What to build:** Looking at a card cube shows a readable preview in front of the player; looking away hides it.

**Blocked by:** T27, T34.

- [ ] A card cube under the crosshair within reach shows a DOM overlay with its content
- [ ] The overlay hides after about 150 ms without a hit, so cube edges do not make it flicker
- [ ] Shows only what the player's projection holds: their own cards before reveal, text after reveal, initials and colour after authors are revealed (D5 amendment)
- [ ] Never shown in typing or board mode

## T36. Initials and the reveal-authors action

**What to build:** Players type their initials at join, and the facilitator can, once, attribute every revealed card to its author (D5 amendment).

**Blocked by:** T07, T27.

- [ ] Join collects 2 or 3 initials alongside name and colour; duplicates are allowed
- [ ] A dock action "reveal authors", available after the first text reveal, attributes every revealed card and every card revealed afterwards; it cannot be undone
- [ ] Before it, no client receives any author field, checked in captured WebSocket frames, not the screen
- [ ] After it, cubes and board cards carry a label plate with the author's initials in their colour, with text contrast chosen by luminance
- [ ] Reducer tests cover the projection before and after the action

## T37. Crystal projection

**What to build:** Any player can put a revealed card on the crystal, which projects it as a large floating card above the island for everyone to read.

**Blocked by:** T13, T28, T34.

- [ ] Interact places a revealed card on the crystal; one card at a time; the last placement wins and the replaced card returns to its tower, ready to be placed again
- [ ] Placing and removing are reducer events, so everyone sees the same card
- [ ] The projection shows the card text and its theme name, readable from anywhere on the island, with SDF text, billboarded per viewer, and a visible beam from the crystal
- [ ] Display only: topic timers stay in the dock (T13)

## T38. Finish retro, summit printout and full-notes download

**What to build:** The closing moment: the facilitator finishes the retro, a large copy of the full notes feeds out of a cloud beside the summit for everyone, and the facilitator alone downloads the file (D1 and D9 amendments).

**Blocked by:** T15, T28.

- [ ] A dock action "Finish retro" is enabled only when every flag has an outcome, exactly one owner and a date; it moves the room to a read-only final phase
- [ ] The full notes are generated deterministically from the final state: previous actions review, themes with their cards, vote totals, topics, actions with owners and dates, next facilitator, and authors only if they were revealed
- [ ] Only the facilitator gets the download (Markdown), started by their click so browsers do not block it
- [ ] Every player sees a sheet with the notes rendered on it feed out of a cloud beside the summit; if the animation is cut at G3, a static sheet appears instead
- [ ] Nothing company-specific in the template (D1)

## T39. Grab, carry, place and throw (stretch)

**What to build:** One holdable system that pencils, pebbles and card cubes all use (D11 amendment).

**Blocked by:** T28, T34. Starts only once G2 is green.

- [ ] One holdable model with four states: at rest, held, flying, in a socket (crystal, tower or pillar)
- [ ] A held object is parented to its holder, so it moves with the 10 Hz position snapshot; no new channel
- [ ] Placing in a socket sends the same reducer event as the interact key
- [ ] A throw is one broadcast event with origin and velocity; every client plays the same arc; anything that lands in the sea returns to its home
- [ ] A dock kill flag turns all grabbing off live

## T40. Pencils and pencil-gated writing at pillars (stretch)

**What to build:** Large pencils people can pick up and throw, and which they must hold to write a card at a pillar.

**Blocked by:** T27, T39.

- [ ] A cup at every pillar holds pencils and refills, so nobody queues
- [ ] Writing at a pillar in the world needs a held pencil; writing on the board never does
- [ ] Pencils can be thrown like any holdable

## T41. Pick up and throw players (stretch)

**What to build:** Players can pick each other up and throw each other, without any client taking over another player's body.

**Blocked by:** T05, T39.

- [ ] Grabbing a player sends an event; the target's own client follows the carrier's hands and simulates its own flight from the throw impulse
- [ ] Allowed in any phase; a struggle key breaks free
- [ ] Players in typing or board mode cannot be grabbed
- [ ] A carrier disconnecting drops the target; landing in the sea uses the T20 respawn
- [ ] Covered by T39's kill flag

## T42. Hand-placed pebbles (stretch)

**What to build:** A second way to vote: take a pebble from your pouch and place it on a tower by hand.

**Blocked by:** T13, T39.

- [ ] Placing a pebble by hand sends the same vote event as interact
- [ ] Hidden-tally rules are unchanged
