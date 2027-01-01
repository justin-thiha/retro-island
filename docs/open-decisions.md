# Open decisions

All decisions were grilled and closed on 7 October 2026. A second grill the same day (new feature asks) amended D1, D5, D9 and D11. Each entry records the decision, the reason, and what was rejected so it is not relitigated.

Status values: open, leaning, decided, deferred (with the trigger that reopens it), killed.

Days, dates, gates and approvals named in D1 to D14 belong to Release 1 and are history. D15 sets the terms for any team adopting the tool, which applies its own organisation's rules.

| ID | Decision | Status | Shapes tickets |
|---|---|---|---|
| D1 | Data governance and hosting perimeter | decided (amended) | T05 and everything multiplayer, T29, T38 |
| D2 | Realtime backend and authority model | decided | T05, T06, T25 |
| D3 | Identity, access and the facilitator role | decided (amended) | T07, T08, T65, T121 |
| D4 | Persistence and where previous actions come from | decided | T11, T15 |
| D5 | Anonymity model | decided (amended) | T02, T06, T10, T27, T35, T36, T128 |
| D6 | Voice | decided | none |
| D7 | Art pipeline | decided | T18, T19, T22 |
| D8 | Client stack | decided | T02, T26 |
| D9 | Integrations (Slack, Jira, Miro) | decided (amended) | T15, T38 |
| D10 | Phase gating | decided | T02, T28 |
| D11 | Clustering interaction | decided (amended) | T12, T37, T39 to T42 |
| D12 | Team size and hardware floor | decided (amended) | T05, T22, T122, T129 |
| D13 | Repository home and ownership | decided | T01 |
| D14 | Scope and target date | superseded by D15 | Release 1 tickets |
| D15 | Scope after the first retro: a tool any team can run | decided | every Release 2 ticket |
| D16 | Facilitator experience | decided | T61 to T66, T78 |
| D17 | Quality tiers and the low-resource mode | decided | T58 to T60 |
| D18 | Extras: the interactive elements beside the retro | decided | T55, T67 to T71 |
| D19 | One room core, two hosts | decided | T72, T73 |
| D20 | Licence | decided (MIT) | T75 |
| D21 | Actions: light to capture, followed up next retro | decided | T88 to T93 |
| D22 | Motion and effects | decided | T68, T71, T79, T87, T94 to T96 and T98 to T103 |
| D23 | Island v2 and climbing | decided | T104 to T111 |
| D24 | Phones, the installed app and the Lighthouse floor | decided | T113 to T119 |
| D25 | The island is the stage, the board is a side sheet | decided | T124 to T127 |

## D1. Data governance and hosting perimeter

**Status: decided.** Option A: public Vercel plus a third-party realtime provider, retro content held only in room memory and gone when the room closes, only the action table leaves (exported by a human).

**Reason:** the code must carry no organisation's intellectual property. That becomes a standing rule: the game ships only the generic, standard retrospective format, and every piece of team-specific content (squad names, channels, example cards, previous actions, team names) is entered by users at runtime, never hard-coded or committed.

**Amended by D2:** to survive Durable Object eviction and restarts, room state is written to the room's own Durable Object storage and wiped when the facilitator closes the room or 24 hours after creation, whichever comes first. Content is still ephemeral, bounded at one day instead of one process.

**Open condition:** before the first real retro (T25), confirm that the team running it may send candid card content through the hosting providers. If the answer narrows, reopen D1.

**Rejected:** B (persistence in a third-party store) widens exposure for no v1 gain. C (an organisation's own infrastructure behind SSO) makes a sole developer the maintainer of internal infra. D (toy only) is unnecessary.

**Amended 7 October (feature grill):** at Finish retro the facilitator downloads the full notes (previous actions, themes with their cards, vote totals, topics, actions, next facilitator, and authors where they were revealed), not only the action table. Only the facilitator gets the file; everyone else sees the notes printed in the world, and that copy goes with the room. This keeps candid card content on one laptop after the room is wiped, so the confirmation in T29 must also cover keeping card content, and it now blocks T25. If the answer narrows, the download falls back to the action table and the full notes stay in the world only.

## D2. Realtime backend and authority model

**Status: decided.** Cloudflare Durable Objects through `partyserver` (server) and `partysocket` (client), one object per room, on the Workers free plan. The object runs the same TypeScript reducer as the client and is the only authority on retro state. Two channels: lossy positions capped at 10 Hz, and ordered, acknowledged retro events.

**Reason:** the server must withhold card text and authors (D5), which rules out shared-document tools. Checked on 7 October 2026: Durable Objects with the SQLite backend are on the free plan (100,000 requests and 13,000 GB-s per day, incoming WebSocket messages billed at 20:1). Eight players at 10 Hz for an hour is about 14,400 billable requests, well inside it. `partysocket` supplies reconnect and buffering for T08.

**Operating rule:** no deploys from Tuesday morning until the retro ends; a deploy restarts every room. From T05 on, merging to `main` deploys the Worker through GitHub Actions, so the freeze means no merges.

**Rejected:** Liveblocks and Yjs (every client holds the full document, so secrets cannot be withheld). Supabase Realtime (authority would have to be built anyway). Raw Durable Objects without `partyserver` (about 100 more lines and hand-written reconnect; the fallback if `partyserver` misbehaves before the Thursday gate).

## D3. Identity, access and the facilitator role

**Status: decided.** No SSO or accounts. Each room has a random 128-bit ID; holding the link is the access control, and it is shared only in the team's call chat. Creating a room also produces a separate secret facilitator link: whoever opens it gets the dock. Handover is a dock action, and the secret link is the recovery path if the facilitator drops; nobody is promoted automatically. Player identity is a token in local storage so a refresh restores the same character; names and colours are chosen on join and colours are unique. The facilitator can remove a player.

**Tuesday:** a teammate facilitates; the maintainer joins as a participant holding the backup facilitator link. The facilitator is named before, and takes part in, the Monday dry run.

**Reason:** the builder is the only person who can diagnose a broken room, so he should not also be running the hour. A secret link covers recovery without election logic.

**Rejected:** SSO (no organisation identity provider under D13). Room creator as fixed facilitator (stuck if they drop). Automatic promotion on disconnect (a flaky connection would hand the dock to a random person).

**Amended 31 December 2026 (critical review, T121):** holding the link no longer takes the role on every reconnect. A claim sent on socket open takes the facilitator role only when no present player holds it, or the holder is the claimant; otherwise it changes nothing. Taking the role from someone who holds it is a separate, explicit reclaim from the link holder, with one confirm, and the previous holder is told who took it. Reason: the client re-sends its claim on every open, so the creator who handed over and then dropped Wi-Fi silently took the controls back from the person running the meeting. Rejected: confirming in the reconnecting tab (still surprises the current holder); claims that never take a held role with no reclaim (strands a creator whose handover target then drops).

## D4. Persistence and where previous actions come from

**Status: decided.** Nothing persists. The facilitator pastes previous actions in as plain text at the start; the action table is copied out at the end.

**Reason:** follows from D14 (one retro) and D1 (content lives only in room memory). There is no next session to load into.

**Rejected:** per-squad or full-history persistence (no reuse planned, and it would break D1's ephemeral boundary).

## D5. Anonymity model

**Status: decided.** Cards are anonymous with no reveal toggle. The server knows each card's author; no client ever receives it, the facilitator included. The server routes clarify pings to the author privately and lets authors edit or delete only their own cards. Card text reaches only its author until the facilitator reveals, the facilitator included. Vote tallies are withheld until voting closes.

**Reason:** a toggle makes anonymity only as strong as the facilitator's restraint, and people self-censor to that level, especially with a manager present.

**Rejected:** attributed cards and facilitator-chosen attribution (better follow-up, but weaker candour, and the private clarify ping covers follow-up).

**Amended 7 October (review of the build prompts):** hiding the author field is not enough, because IDs, ordering and timing can link a card to whoever was at the monolith when it appeared. So other players see unrevealed cards only as a count per column, never as objects. Reveal works in batches: each batch reveals every pending card with fresh IDs in shuffled order, and needs at least three cards from at least two authors unless the facilitator forces it. Moods show only a count until the check closes, then a histogram if three or more were logged, because a running mean leaks each new mood by subtraction.

**Amended 7 October (feature grill):** after text has been revealed, the facilitator can run a separate, optional **reveal authors** action for the whole room. From then on every revealed card, including later batches, shows its author's initials and player colour in the world and on the board. Until that action the server projects no author field to any client. Because the action is optional, per-column pending counts update in steps (every 30 seconds and at each reveal), never live, so a change in the count cannot be matched to whoever was writing at a pillar. Initials are typed at join and duplicates are allowed; colour tells players apart. Text reveal is unchanged (batches, fresh IDs, shuffled order). This partly reverses the original rejection of facilitator-chosen attribution: the maintainer accepted that people write knowing authors may be shown, in exchange for a colour-coded, attributable board.

**Amended 31 December 2026 (critical review, T128):** the author of a revealed card may attach one short written clarification, projected on the card to everyone with no author field, and a clarify ping sent while the author is away waits for their next connection. The note is text only and is edited only through the server's authorship map, so it reveals nothing the card itself does not. Reason: the ping reached only a live socket and the only answer path was speaking, which excluded the quiet and the late. Rejected: answering only by voice (leaves the ping useless to anyone away or muted); a threaded discussion per card (turns the retro into a comment board).

## D6. Voice

**Status: decided.** Voice stays on the team's existing call.

**Reason:** proximity voice is a large build and a corporate network risk, and D14 leaves no time for it.

**Rejected:** built-in proximity voice.

## D7. Art pipeline

**Status: decided.** High fidelity for Tuesday: CC0 kits (Quaternius, Kenney) unified under one toon shader and pastel palette, plus a house-head character modelled and rigged in Blender and exported as GLB. Budget raised to about 35 hours in total. Character modelling may run in parallel from day one; integration waits for the Saturday gate.

**Kill gates (multiplayer is protected, art is not):**

| When | Must be true | If not |
|---|---|---|
| Thu 8 Oct, night | Two browsers on the deployed URL see each other walk (T01, T02, T05) | Art drops to a 5-hour look pass on existing primitives: toon ramp, outlines, palette, fog, sky, light post-processing |
| Sat 10 Oct, night | Shared state with server-withheld card text, facilitator dock, reconnect, export | Art stops where it is; Sunday goes to multiplayer |
| Sun 11 Oct, night | Art freeze | Anything not integrated is cut |
| Mon 12 Oct, evening | Dry run with 3+ real browsers | Tuesday runs on the usual board; the island is shown as a demo |

**Reason:** the maintainer wants the team to experience the high-fidelity version, and accepted the extra hours. The gates exist because unfinished multiplayer breaks the retro while unfinished art only lowers polish.

**Rejected:** primitives only and the look pass alone (below the bar the maintainer set, but the look pass is the Thursday fallback). Option 2 without a modelled character (the house-head is the signature).

## D8. Client stack

**Status: decided.** TypeScript, React with react-three-fiber, drei and postprocessing, on current three.js (the r128 pin goes). Vitest for the retro store's rules.

**Reason:** D7 commits to GLB kits, a rigged character, toon shading and outlines, where the R3F ecosystem (useGLTF, gltfjsx, useAnimations, Outlines, postprocessing) saves more art hours than the rewrite costs. The HUD and board are DOM UI, which React handles natively. TypeScript gives one checked language across browser and room server.

**Migration:** rebuild, not port. The prototype moves to `reference/` as the behaviour spec. Build order: pure TypeScript retro store (reducer and named events, no React or three imports, shared with the room server), capsules on a plane, multiplayer (Thursday gate), stations on the board, stations in the world built directly from the kits. React components only subscribe to the store; retro logic never lives in a component.

**Rejected:** porting the prototype into R3F first (6 to 8 hours spent translating primitive geometry the art pass throws away). Plain JavaScript with checked JSDoc (cheapest this week, but forfeits the R3F art tooling D7 depends on). TypeScript on vanilla three.js (keeps the port cheap but leaves every art integration hand-rolled).

## D9. Integrations

**Status: decided.** Copy and paste only: the wrap-up produces a plain-text action table and next facilitator for a human to post. No Slack, Jira or Miro integration.

**Amended 15 December 2026 (Release 2, T80):** the copy is a clipboard table (HTML plus tab-separated text) so it pastes into a Miro board as sticky notes and a grid, plus an HTML summary list. Still copy and paste: no credentials, no API call. A Miro API integration would reopen D9; revisit when two adopting teams ask for it and their admins already allow Miro apps.

**Reason:** zero credentials, zero admin approvals, and D1 says only a human exports the action table.

**Rejected:** webhooks and API integrations (credentials and approvals for a one-off).

**Amended 7 October:** the wrap-up export is the facilitator's full-notes download from D1's amendment. It is still a file a human posts; there are still no integrations.

## D10. Phase gating

**Status: decided.** Writes are gated by phase; reads never are. Adding cards stays open through clustering. The facilitator can step back a phase without losing data; reveal is the one irreversible action. Out-of-phase stations say when they open, in the world and on the board. Rules live in the reducer, so the server rejects out-of-phase writes from any client.

**Reason:** ungated voting before reveal would corrupt the most important 20 minutes; free back-and-forth for the facilitator removes the cost of strictness.

**Rejected:** all stations always open with the current one highlighted (people vote on face-down blocks).

**Amended 7 October:** reveal is a batch (see D5). Cards added during clustering after a reveal stay face down until the facilitator's next batch.

## D11. Clustering interaction

**Status: decided.** Clustering happens on the board; the world animates the result into towers. No physical carrying.

**Reason:** synced physics across every client is the most expensive and least valuable piece of the build, and D14 has no room for it.

**Rejected:** carrying blocks in 3D.

**Amended 7 October (feature grill):** physical play returns in a lite form, without shared physics. A held object is parented to its holder, so its position rides the existing 10 Hz snapshot and needs no new channel. Placing a card on the crystal or a pebble on a tower is a reducer event, the same one the interact key sends. A throw is one broadcast event (origin and velocity) that every client plays locally as the same arc, with no shared collisions. A thrown player's own client simulates their flight from the impulse, so authority over a body never transfers. Clustering stays on the board. Grabbing, pencils and throwing players are stretch work behind a dock kill flag, started only once G2 is green (T39 to T42).

**Rejected:** full shared physics with ownership handoff (about three times the cost, and divergence risk on the hour that matters).

## D12. Team size and hardware floor

**Status: decided.** Twelve players on Tuesday; the server caps a room at 16. Target 60 fps on Apple Silicon, with 30 fps as the floor on the weakest work laptop while it also runs the video call. Budget: under 150 draw calls (instance repeated kit pieces), house-head character under 5,000 triangles, device pixel ratio capped at 1.5, one shadow-casting light, automatic quality drop (shadows off, then lower pixel ratio) when frame time stays above 33 ms for 2 seconds, board mode as the last resort. The server broadcasts one batched position snapshot per tick rather than relaying each update. The Thursday gate includes a WebSocket connection from a work laptop on the corporate network; the Monday dry run uses work laptops.

**Reason:** twelve players at 10 Hz for an hour is about 432,000 incoming messages, roughly 21,600 billable requests at 20:1, still well inside the free plan. The video call is the hidden GPU cost, and a corporate proxy blocking WebSockets is the one failure no amount of art can survive.

**Amended 15 December 2026 by D17:** the measured step-down order is pixel ratio first, then shadows.

**Rejected:** a 60 fps floor everywhere (holds the art back for everyone to protect a few machines that auto-degrade anyway).

**Amended 31 December 2026 (critical review, T122):** the room takes 24 players on 24 house-head colours. Colour locks stay as D5 has them (a removed player's colour is never reused), so the palette must exceed the seats or one removal turns the cap into a lifetime quota, which is what 16 on 16 did. Away players keep their seat and are listed so the facilitator can release one. The eight new presets are derived in the look-dev page from its palette rules and approved by eye before merging. Rejected: releasing a removed player's colour (a newcomer could wear a removed author's plate); read-only spectators above the cap (a seventeenth team member needs to write cards); keeping 16 (a squad with a manager and two observers does not fit).

**Amended 1 January 2027 (T129):** the 150 draw-call budget holds with a full room at the summit after a whole retro, not only with twelve players: 16 players now and 24 once T122 lands. Measured on 31 December 2026 (`docs/audits/render-performance-2026-12-31.md`), the summit draws 163 calls at 16 players, so the budget is broken today. Rejected: holding it at twelve (the room already admits 16, and the busiest view is the one a full team sees together).

## D13. Repository home and ownership

**Status: decided.** A repository and deploy owned by the maintainer, outside any organisation, under a per-repo noreply identity. Before the first push, the existing commits are rewritten to replace the team-specific strings D1 forbids with generic text, keeping the commit structure.

**Reason:** a one-off hobby project for a single team activity, built generic under D1, has no reason to carry an organisation's admin, CI policy or offboarding. Rewriting is free while there is no remote and permanent once there is one.

**Rejected:** An organisation repository (governance overhead for a tool with one maintainer and no planned reuse). A public repository at this stage (superseded by D15 and D20: the public build is a separate export with its own checks). Paid Vercel tier (not justified for a one-off; revisit if the game becomes a recurring team tool, since the Hobby tier is meant for non-commercial personal use).

## D14. Scope and target date

**Status: superseded by D15 on 15 December 2026.** Kept as the record of Release 1.

**Was decided:** One retro, run once, on Tuesday 13 October 2026. Every ticket is judged by whether it makes that one hour work. No replication or reuse is planned.

**Reason:** a one-off with a date turns an open-ended game build into a critical path. T02 (state separated from rendering) is kept regardless, as the cheap insurance that makes a second retro possible without a rewrite.

**Build path:** full multiplayer (option A of the cut line): everyone walks the island together over a room server. The maintainer commits about 35 hours (multiplayer plus art, see D7) before a dry run on Monday 12 October with at least three real browsers. The usual Miro board stays open as the fallback on the day.

**Cut for Tuesday:** emotes, onboarding, touch controls, performance budget, CI, persistence, voice balance, parking cave.

**Rejected:** a facilitator-driven island over screen share (option B, roughly half the hours, but it loses the walking-together premise). A recurring team tool (the backlog was written for one, but that is not the goal). If the squad asks for a second run, reopen D4, D7, D13's hosting tier and the cut cards.

## D15. Scope after the first retro: a tool any team can run

**Status: decided (15 December 2026).** Retro Island becomes a reusable retrospective tool that any technical team can run without its author in the room. Release 2 is judged by one test: a facilitator who has never seen it runs a full retro with their team from the docs alone, on the hardware they have. It ships two ways: the public build (Vercel and Cloudflare, or any container host through D19), and company-internal deployments that live in their own downstream repositories and take this one pinned to a commit. Nothing about any one company, team or date enters this repository; downstream repositories carry that.

**Reason:** the first retro worked as a game and as a retro, and teams beyond the first asked to use it. The one-off backlog (dated gates, a named facilitator, a fallback board) does not describe that product.

**Rejected:** keeping it a one-off (the stated goal now is adoption). Moving the code into one company's organisation (it would make the generic product one company's, and D1 already keeps this repository free of company content). A fork per company (every fix ported both ways).

## D16. Facilitator experience

**Status: decided (15 December 2026).** The dock is replaced by a run sheet: a pure function of the facilitator's view that gives, per phase, what to say, the room-total checks that say whether the phase is done, the one next action and why the room is not ready yet. Every layout renders that one model. A setup screen before the retro takes everything the dock asks for mid-retro today (purpose, icebreaker, last retro's actions, the agenda's minutes, the extras) and every step is optional. One primary button at a time. A phase never moves on by itself; moving on before the room is ready takes one confirm that names what is not done. Irreversible actions say so under the button. Counts are room totals only, never per person (D5). Two layouts from `art/facilitator/lab.html`, both rendering the same run sheet: the **command bar** (B) on the island, a strip along the bottom with the phase, the timer, the room-total pulse, the one primary action, Next and a More drawer holding the line to say, the checks and the room tools, plus a toast that offers the next phase once the room is ready; and the **console** (C), a full-page view for a second tab or screen with the agenda and its planned times, the run sheet, the room and the hands-up queue. The command bar is always there; the console is optional. While a console is open the command bar collapses to a pill (phase, timer, Console open) that expands on click. How the console reaches the room (a relay through the island tab, or its own facilitator connection) is a contract across the room server, settled by `architect` in T78.

**Reason:** the first retro's facilitator QA (T50) fixed sixteen issues in the dock and it is still a long scrolling column of every control in every phase, with nothing that says what to do next. A first-time facilitator from another team cannot run a retro from it.

**Rejected:** the run sheet rail (A: covers a quarter of the island, and the console gives the same room for the facilitator who wants it). More fixes to the dock (the problem is its shape, not its parts). Putting readiness logic in the components (it belongs in one tested pure module, so any layout and the docs agree).

## D17. Quality tiers and the low-resource mode

**Status: decided.** Every device picks its own quality: Auto (the default), High, Low, or Board only. Every tier caps the pixel ratio at 1.5. Auto starts at High and steps down by itself under D12's trigger (frame time above 33 ms for 2 seconds), in the order the Release 2 performance audit measured rather than D12's: pixel ratio 1.5 to 1, then shadows, then chimney smoke and name tags in a big room, then ink outlines, and finally it offers Board only. It never steps back up within a session. Low is a fixed recipe (pixel ratio 1, MSAA off, shadows off, ink off, 30 Hz) so it is predictable on a weak laptop running a video call; MSAA can only change at load, so a device that fell all the way loads as Low next time. Board only skips the 3D world entirely, loads none of its code or assets, and keeps every retro action. The choice is per device and remembered; the facilitator can recommend a tier in setup but never forces one. The join screen offers Low and Board only before the island loads, and a `?quality=` link parameter sets it for a whole team.

**Reason:** D12's hardware floor was never built (T22 was cut), and a team adopting the tool will include machines the first retro never saw. The audit (`docs/audits/release-2-performance.md`) found the frame bound by pixels first: pixel ratio 1 gave +114% and MSAA off +88%, against +14% for shadows, so D12's shadows-first order would spend the cheapest visual loss on the smallest gain.

**Rejected:** one global setting set by the facilitator (one person cannot judge everyone's machine). Auto only, with no manual choice (people on battery or a shared screen want to choose before it degrades).

## D18. Extras: the interactive elements beside the retro

**Status: decided.** The egg weapons (T43) are removed: they were one team's joke. The room carries one set of extras the facilitator switches in setup and mid-retro, replacing the separate grabbing and egg flags: emotes, raise hand, throwables, celebrations, grab and carry, and throw players. Rules for every extra: it never targets, knocks back or harms another player; it never carries card text or anything that links a card to its writer (D5); anything the retro depends on (raise hand) lives in the retro state, so the board shows it too (D8); decoration (confetti, a beach ball) lives in the toys layer; every animation stops under reduced motion and in the Low tier. Throw players stays but is off by default.

**Reason:** play is half of why the island works, but it has to be play any team is comfortable with on a work call.

**Rejected:** dropping play entirely (the walk-together premise needs something to do between phases). Keeping per-toy flags (each new extra would add a flag, a message and a dock row).

**Amended 18 December 2026 (D22):** celebrations keep their place among the extras, and D22 sets how every animation and effect in the world and on the board is built, tiered and kept anonymous. Phase transitions, station teleports and stings are not extras: they carry the retro's state, so they are never switched off with the extras, only reduced by tier and reduced motion.

## D19. One room core, two hosts

**Status: decided.** `server/core.ts` stays the only room policy. It runs under two thin adapters that never hold policy: the Cloudflare Durable Object (today) and a Node WebSocket server packaged as a container image, which any team can run on any container host. Both serve the same `partysocket` URL shape, so the client changes only in where it finds the host: a runtime config the page or an embedding host passes in, with the build-time `VITE_ROOM_HOST` as the fallback. One contract test suite runs against both adapters. The Node host keeps rooms in memory by default, with an optional file store. Unlike a Worker deploy, which drops sockets but keeps every room in Durable Object storage, restarting an in-memory Node host loses its rooms, so a host that deploys mid-retro needs the file store on a disk that outlives the process.

**Reason:** D15's downstream deployments run on their own infrastructure, and some teams cannot use Cloudflare.

**Rejected:** a second room server written for the new host (two policies drift). A serverless WebSocket gateway as the second host (per-message functions cannot hold a room's 10 Hz tick cheaply).

## D20. Licence

**Status: decided (15 December 2026).** MIT. T75 adds the `LICENSE` file before the public build is announced. The asset licences in `art/LICENSES.md` stay as they are.

**Reason:** D15's model is a public build plus downstream company repos that fork it; MIT is the shortest licence that lets a company do that with no further grant.

**Rejected:** Apache 2.0 (a patent grant this project does not need, plus a NOTICE file for contributors). AGPL 3.0 (would force downstream company repos to publish their changes, which breaks D15). Private with per-team grants (no team could self-host without asking).

## D21. Actions: light to capture, followed up next retro

**Status: decided (19 December 2026).** An action needs only its text. Owner and due are optional and come pre-filled, so typing the text and pressing Enter plants the flag.

- **Owner:** one player in the room, **the team** (the default), or **someone outside** with free text for the name. The owner must be present only when the owner is being set or changed, never for edits to an existing action.
- **Due:** a date, **next retro** (the default), or none. No other free text.
- **Kinds:** every outcome is an **action**, an **experiment** (something the team will try, which next retro checks) or an **insight** (something the room learned that needs no action). An insight plants no flag, gets its own section in the notes and report, and does not count toward the nudge. A retro may end with no actions.
- **Finish:** Finish never refuses because of an action. It plants every draft that has text and drops the empty ones, after one confirm that lists both (D16's confirm). Until the room closes, the facilitator can step back from `done` to Agree actions to fix something, which amends D10's read-only `done`, and the notes can be downloaded before Finish.
- **Nudge:** a fourth action or experiment shows a note that one to three get done more often. It never refuses.
- **Carry-forward:** the export ends with readable lines of open items, one per line, for example `Pair on flaky test triage | the team | next retro | experiment | retros waited: 1`. The paste reads these lines back, along with the older three-field format. Next retro, each one arrives on a signpost with its owner, kind and due filled in, and how many retros it has waited. Items owned by someone outside get their own list in the report, oldest first. This keeps D4 and D9: copy and paste only, nothing stored.
- **Topics:** the vote ranking orders the topics but does not limit them. The facilitator can start any theme as a topic.

**Reason:** users found the plant gate too rigid. Many real actions have no single owner and no date, and the gate cost about 15 of the 24 clicks from voting closed to the report downloaded with three actions. It protected nothing, since the notes, report and export already print a missing owner or date. None of the retro tools reviewed (Retrium, Echometer, GoRetro, Neatro, Parabol, Miro) makes owner or date required. The facilitation literature (Derby and Larsen, 2nd edition; Retromat; Liberating Structures) favours few, small, team-owned actions, insights that need no action, and checking last retro's items first. One vendor survey attributes about half of stalled actions to changes outside the team or items never reaching planning, which a required owner cannot fix. The review is in the 19 December artifact "Retro flow review".

**Rejected:**
- Keeping the gate and adding a skip button (still a field to dismiss per action).
- Free-text due values such as "next sprint" (cannot be sorted or aged, and they break carry-forward).
- An encoded carry-forward line (nobody can read or edit it in Slack).
- A hard cap of three actions (a rule the room would route around).
- Pre-filling the owner with the facilitator (makes one person own the room's work).

## D22. Motion and effects

**Status: decided (18 December 2026).** Animation libraries come back into scope, reversing T79's "no new library". GSAP drives authored timelines in both views, with its clock following R3F's frame loop; maath's `easing.damp*` drives continuous follow motion; canvas-confetti draws the board's confetti. 3D particles start as the project's own pooled instanced or points draws, one draw call per effect, prewarmed in `ShaderWarmup`. three.quarks is adopted only if T87 shows a chosen effect needs ribbon trails, frame-blended flipbooks or sub-emitters that a pool cannot produce in one draw; T87 records the verdict in `art/motion/fx.json`. `art/motion/motion.json` and `fx.json`, tuned in their labs, are the source of truth for motion and effects, as `look.json` is for the island.

Rules for every effect:

- Impacts go on physical landings only: throwables, thrown players, pebbles, flags, a signpost toppling. The one break is the tally cover over the vote station shattering when voting closes, just before the stacks drop in. Nothing that stands for a person's card or contribution ever breaks.
- No camera shake. A thrown player's landing and the break freeze the hit object for 60 to 100 ms; the camera never moves for an effect.
- Phase changes: a themed full-screen cover of about 0.8 seconds for entering context (the retro starting), entering vote, and the finish; a banner, a sting and the beacon for the others. Players keep moving under a cover and text input is never blocked. A station teleport is a per-player iris that never moves the camera. The board shows the banner and sting only.
- Tiers (D17): High runs everything; Medium halves particle counts and drops soft particles; Low runs no particles, keeps only the motions that carry meaning (land, flip, settle) and turns every cover or iris into a 150 ms fade. Reduced motion behaves as Low and keeps static highlights.
- Sound: short synthesised stings for phase changes, the reveal and celebrations, quiet by default, with one mute in settings. No sound on routine interactions.
- Anonymity (D5): an effect fires on a change every client sees at once, never on a player's own cards or a pending count. Reveal order comes from the server's shuffle and every card gets the same gap; no gap, origin or per-card cue depends on author, write time, text length or content. Cards that arrive together move together.

**Reason:** the research in `docs/research/motion-and-effects.md` found that well-timed, tiered feedback is what makes a shared space feel alive, and that hand-rolling timelines, sequencing and confetti costs more than two small, well-maintained libraries. The library choices were checked for licence, maintenance and fit with React 19 and R3F 9 on 18 December 2026. The no-shake and short-cover rules follow the motion-sickness and flashing guidance (Xbox XAG 117, WCAG 2.3.1) and the lesson of global cutscenes that freeze everyone.

**Rejected:** keeping "no new library" (every effect would re-implement easing, sequencing and pooling). Adopting three.quarks up front (a second particle model before any effect needs it). Theatre.js (no public release since May 2024 and no R3F 9 support). `motion/three` and react-spring (a second frame loop or a third animation model beside GSAP and maath). Camera shake behind a setting (the first-person default makes any shake a comfort risk). A cover on every phase change (six covers a retro would turn the moment into a chore).

**Clarified 20 December 2026:** board state transitions (a card moving, a pebble dropping, a flag unfurling, a post toppling) may be plain CSS transitions driven by state, with no library. GSAP still drives authored, sequenced timelines and everything in the 3D world. The board screens built from the look-dev labs (T98 to T103) use this throughout, including their short staggered moments: the card reveal (T100), the wall's break (T102) and the finish (T103).

**Amended 28 December 2026 (T87's pick):** the maintainer picked every effect at 0.7 times the speed first shown, so `art/motion/fx.json` sets longer times than the rules above. A phase cover takes 1.14 seconds and the teleport iris 0.86, and a cover never starts before the last one ends. World and board celebrations finish within 3 seconds. The freeze stays at 100 ms and Low's fade at 150 ms. When voting closes, the pebbles in the world fall one at a time on every tower at once, not as one block: the gap between them is the same for everyone and follows only the totals that closing makes public (D5).

**Amended 1 January 2027 (T95):** every room opens in context, so "entering context (the retro starting)" never happens on the way through a retro. The maintainer chose to play that cover when the facilitator first moves on from context, which is when the retro's clock starts. Going back to context shows a banner, like the other changes.


## D23. Island v2 and climbing

**Status: decided (27 December 2026).** A grander, winding island replaces today's island in Release 3, and players can climb any steep surface.

- **One island.** The new island replaces the old one; there is no map picker. It keeps the six stops, their order and their phases, so the room server and the retro state do not change.
- **Scale.** About 2.5 times today's width, with a trail of about 1 km that takes about 90 seconds at walking speed from the campfire to the summit. The facilitator's gather still teleports everyone at each phase change, so the walk is never required.
- **Set pieces.** Switchbacks up a much taller summit spire, a river and waterfall crossed by a rope bridge, a cave tunnel and a stone arch on the trail, and a lighthouse with a ladder inside it.
- **Climbing.** Any surface steeper than about 55 degrees can be climbed, with a stamina meter that refills on the ground. When stamina runs out the player slips and falls; a fall off the island or into deep water respawns them at the nearest trail point. The lighthouse ladder costs no stamina.
- **Route.** The trail is walkable end to end with no climbing. Every climb is a shortcut or a lookout, so nobody is held up at a phase change.
- **Look.** "Big Walk bold" is reopened. T104's lab compares Epic golden hour, Painterly storybook, Lush tropical and Big Walk bold pushed on the new layout, and the maintainer picks one. **Picked (28 December 2026):** Big Walk bold, pushed, with the gorge walls and the summit block reshaped first. `art/island-v2/look.json` records it for Release 3; `art/island/look.json` governs the game until T106 replaces the island.
- **Schedule.** Release 3. The look-dev tickets can run any time; the build waits for Release 2 to ship.

**Reason:** the maintainer wants the island to feel like a journey, with more to explore between stations. Keeping the stops and phases keeps the retro the product (ground rule one), and keeping climbs optional protects the timebox and anyone on a trackpad. A heightfield cannot hold a bridge over a river or a tunnel under a mountain, so walk surfaces above the terrain come with the set pieces (T107).

**Rejected:**
- A second, pickable map (doubles the look-dev, verify and QA for one retro format).
- Authored climb spots only (the maintainer wants any rock face to be climbable).
- Climbs on the main route (one slow climber would hold up the room at every phase change).
- Free climbing with no stamina (less of a game; the maintainer chose the meter).
- Slip and fall with no respawn (a fall into the sea off a tall spire would leave a player swimming back for a minute).

## D24. Phones, the installed app and the Lighthouse floor

**Status: decided (27 December 2026).** A player can take part in a whole retro from a phone, in the browser or installed to the home screen, in Release 4.

- **Board first.** A phone (coarse primary pointer, no fine pointer, shorter side under 600 CSS px) starts on Board only, which D17 already promises keeps every retro action. Tablets keep today's Auto. The island is one tap away, opens on Low, and has touch controls: a joystick that runs at its edge, drag to look, and buttons for the rest. Every control in the controls registry must name its touch binding.
- **Players only.** The facilitator runs the room from a laptop. On a phone, facilitator controls give way to one line saying so; the facilitator link still works there.
- **Installed app.** A manifest and a service worker make the app installable and open instantly on a repeat visit. The worker caches the app shell and the Board only bundle up front and the 3D world on first use, and never caches the room server, card content or the report. Offline shows a screen that says a retro needs a connection. A new version never replaces the page in a live room; it waits until the player is out of the room, and T112's `outdated` refusal activates it. The embed build registers no worker.
- **Art.** The icon, splash and touch layout come from a look-dev page (`art/phone/`), per the design hand-off rule, not from code.
- **Lighthouse floor.** A checks workflow on every pull request runs typecheck, tests, the build and Lighthouse's mobile profile on the join screen and a joined room on Board only. It fails below performance 90, accessibility 95 or best practices 95, when the Board only page passes 150 KB gzipped, or when the app stops being installable (checked directly, since Lighthouse 12 removed its PWA category). The 3D island is not scored: a WebGL scene's Lighthouse number swings with the runner's GPU and would make the check flaky.
- **Schedule.** Release 4, beside Release 2 once its gate R1 holds, with Release 2's release scope first when both have work. Independent of Release 3.

**Reason:** players join retros from wherever they are, and a phone is often what they have to hand. Board only already carries every retro action at a fraction of the download, so making it the phone default is the cheapest route to a good phone experience, and the island stays for those who want it. The repository has had no pull request checks since T03 was cut, so a phone path that regresses would go unnoticed; a blocking floor on the page phones actually load is the smallest check that protects it.

**Rejected:**
- Board only on phones with no island (the maintainer wants the island one tap away).
- The full island as the phone default (worst battery, download and frame rate, for a view the board already covers).
- Precaching the 3D world at install (a heavy first install on a phone for players who may never open the island).
- Installable only, with no offline screen or update rule (a stale cached shell would make T112's deploy skew worse).
- Facilitating from a phone (the command bar and console are laptop layouts; a phone layout would reopen T61's hand-off).
- A report-only Lighthouse run (scores nobody is made to read drift), and a softer 80/90/90 floor (Board only has no 3D, so 90/95/95 is reachable from the start).
- Icons generated from `favicon.svg` (skips the design hand-off the repo requires).

## D25. The island is the stage, the board is a side sheet

**Status: decided (31 December 2026).** Every retro write stays on the board (D11 holds), and the board stops covering the island: it becomes a 480 px sheet on the right of the window, full screen below 900 px wide, with the island live and other players visible behind it. Tab and E open the sheet; walking and typing stay exclusive as today. The same decision adds the pieces that make the room legible without speaking: a running So far recap at the top of the board built from the notes model (T125), a per-phase done signal shown as a room total (T126), and an undo for deleting your own draft, a confirm on merging themes and a save before closing the room (T127). Every count any of these shows is a room total of present players (D5).

**Reason:** the 31 December critical review, four reviewers, rated user experience at 5 to 5.5 for one reason above others: the island is a place to watch, not to do. Every write happens on a full-screen overlay, so the 3D world earns its cost only as spectacle and as a shared sense of where the group is. A side sheet fixes the "island is scenery you Tab away from" complaint for every write at once, keeps D11, and costs a layout change rather than new 3D interaction. The review was made against a checkout 109 code commits behind `main`; rechecked on `main` the same day, the overlay is unchanged and the themed boards of T98 to T103 raise the cost of the sheet by one layout per board, which T124 carries.

**Rejected:**
- In-world writes (a card field at the monolith, cube drag on the stacking ground): the only option that makes the island the primary surface, but about a week per verb and it reopens D11. Revisit for the single highest-frequency verb, writing a card, if the sheet is not enough after a real team has run on it.
- Leaving the full-screen overlay: the review's lowest-rated experience.
- A resizable sheet with a remembered width: every board would need two designs; one fixed width plus the full-screen fallback that Board only already needs is one layout fewer.
- A recap shown only to late joiners: needs "who is late" state and misses the person who stepped away; a block everyone can open doubles as the running minutes.
- A done count visible to the facilitator only: social pressure is the point, and a room total names nobody.
- A general undo stack: fights the projection model; delete of a private draft is the only solo irreversible action a participant takes in a hurry.
