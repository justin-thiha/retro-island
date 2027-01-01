# Gemini 4 Neon review

## Scores

| Criterion | Score /10 | One-line verdict |
|---|---|---|
| 1. Flow | 4/10 | Disciplined state machine, but unguarded phase jumps, wiped dock inputs, broken carry-forward exports, and a rigid action/finish gate derail live meetings. |
| 2. Quality of life | 4/10 | Thoughtful reconnect tokens and keyboard clustering, undermined by unrecoverable facilitator links, two-press Escape, missing undo, unmutable gather SFX, and hidden controls. |
| 3. User experience | 5/10 | Charming 3D island and solid flat board, but 3D name tags bleed over cards, monoliths/towers lack labels, and the 9-section dock overwhelms facilitators. |
| 4. Performance | 3/10 | A 1,621 KB eager bundle, uncapped Retina DPR, 430+ draw calls with 12 players, ~133 program switches/frame, and continuous hot-loop allocations will choke work laptops on calls. |
| 5. Aesthetic consistency | 6/10 | Strong 3D toon island and HTML report, broken by unloaded Fredoka/Figtree fonts, an unrelated Join screen CSS system, inline dark-grey HUD pills, and an unimplemented motion spec. |

---

## Top 10 failures (ranked by impact on a real team's retro)

### 1. Facilitator dock wipes unsaved inputs on every board toggle and hides saved values
- **What fails:** Typing last retro's actions, purpose, icebreaker, minutes, or export header into the dock and opening or closing the board destroys all unsaved input. Saved Purpose and Icebreaker are never displayed back in their fields.
- **Evidence:** `src/board/Board.tsx:95` and `src/board/Board.tsx:133` mount `<Dock>` in two separate conditional JSX branches (`{!open && <Dock/>}` vs `{open && <Dock/>}`), unmounting it on every `Tab`/`Esc`. `src/dock/sections.tsx:296` initializes `TextField` to `useState('')` without reading `view.purpose` or `view.icebreaker`.
- **Why it matters:** Facilitators toggle between the island and board constantly; losing a pasted action list or wrap-up header mid-call causes immediate disruption.
- **Concrete fix:** Mount `<Dock>` once in `Board.tsx` and reposition it via CSS when the board opens; hydrate `TextField` from `view.purpose`/`view.icebreaker` while tracking dirty state.

### 2. Rigid action planting gate and unconfirmed, irreversible Finish trap the final 10 minutes
- **What fails:** `retro/finish` hard-blocks if any draft lacks an outcome, a present owner, or a `YYYY-MM-DD` date (`not-finishable`). Once clickable, **Finish retro** has **no confirmation** and permanently locks the room into read-only `done` (`OPEN_PHASES` excludes `done` from `phase/back` and all edits). Worse, if a planted action's owner leaves the call, `action/edit` re-checks `ownerHere`, blocking even typo fixes.
- **Evidence:** `src/retro/rules.ts:215-232,688-693,708-712,771-780`; `src/dock/sections.tsx:508-517`; `src/board/phases/actions/ActionsPanel.tsx:35,228-243`.
- **Why it matters:** Real retros end under time pressure with team-owned experiments, insights, or date-less follow-ups. Requiring 5+ clicks per action, then permanently locking typos after one unconfirmed click, turns wrap-up into friction.
- **Concrete fix:** Default new actions to owner `"the team"` and due `"next retro"`; check owner presence only when changing owner; add a confirmation on `Finish retro` that auto-plants non-empty drafts; allow `phase/back` from `done` to `actions` until `room/close`.

### 3. Unguarded Advance strands teams on empty screens; Back silently kills running topics
- **What fails:** Pressing **Advance** from Gather → Cluster → Vote gives zero warning when cards remain face down or ungrouped, dropping the team into an empty Voting panel. Pressing **Back** has no confirmation and calls `endTopic(s)`, permanently marking a running topic `discussed` and resetting the phase timer to `idle`. Meanwhile, `topic/start` hard-rejects any theme outside the top-3/tie-break `agenda` (`not-on-agenda`).
- **Evidence:** `src/retro/rules.ts:172-174,451-476,619-621`; `src/dock/sections.tsx:36-41`.
- **Why it matters:** One misclick at the top of the dock strands 12 people on an empty phase or aborts an active 6-minute discussion with no recovery.
- **Concrete fix:** Add a one-step confirmation on `phase/advance` naming unmet room totals (unrevealed cards, loose cards, unspent votes); preserve running topics and phase clocks across `phase/back`; allow starting any theme after voting closes.

### 4. Severe GPU/CPU performance ceiling breaks weak work laptops running a video call
- **What fails:** The entire 3D stack (`three`, R3F, drei, troika) ships in one eager **1,621.34 KB** JS bundle (**485.01 KB** gzipped) plus a **423 KB** uncompressed `house-head.glb` preloaded before Join (`src/embed.tsx:29-30`). `<Canvas>` has **no DPR cap** (`src/app/App.tsx:204-213`), **no quality tiers/auto-degrade**, and **no WebGL-free Board-only mode**. At 12 players, draw calls hit **430–456** (nearly 3× D12's 150 budget) and three.js performs **~133 shader program switches/frame** because skinned and static meshes share `tintMaterial` (`src/world/character/HouseHead.tsx:128-140`) and instanced and plain meshes share `toonMaterial` (`src/world/look/toon.ts:34-50`).
- **Evidence:** Measured `npm run build`: `dist/assets/index-CW49hmCC.js 1,621.34 kB │ gzip: 485.01 kB`; `public/models/house-head.glb` = `423K` vs 8 meshopt kit GLBs totalling 31.5 KB; `docs/audits/release-2-performance.md:19-24`; `src/world/look/sky.ts:25-48` (~11 allocations/frame); `src/world/player/Player.tsx:216-220` (hidden local body keeps running `AnimationMixer`); `src/app/App.tsx:208` (`frameloop="always"` even when tab is hidden or board is open).
- **Why it matters:** On an integrated-GPU laptop sharing hardware with Zoom/Meet/Teams, 2× Retina + MSAA + 2048px shadows + InkHull + 133 program switches turns the retro into a stuttering slideshow, even for players trying to use only the flat board.
- **Concrete fix:** Dynamically `import()` the 3D world and add a true no-WebGL Board-only mode on the join screen; cap `<Canvas dpr={[1, 1.5]} gl={{ alpha: false }}>`; split skinned/instanced materials; meshopt-compress `house-head.glb`; pause rendering when hidden; implement Auto/Low quality tiers (`dpr → shadows → tags/smoke → ink`).

### 5. Facilitator link is hidden below the fold, unrecoverable after Join, and duplicates players on reclaim
- **What fails:** On room creation, the secret facilitator link sits below the Join button, off-screen at 1280×720 (`src/app/JoinScreen.tsx:94-102`), is stripped from the URL hash on boot (`src/app/boot.ts:52`), and lives only in `sessionStorage` (`src/app/identity.ts:11`). Neither the facilitator link nor the team invite link is shown anywhere after joining. Reclaiming the link in another browser derives a new `PlayerId` (`server/core.ts:190`), creating a **duplicate player** while the old tab silently loses its dock and stays in owner/spin lists.
- **Evidence:** `src/app/JoinScreen.tsx:94-102`; `src/app/boot.ts:34-36,51-53`; `src/app/identity.ts:52-58`; `src/dock/sections.tsx` (no link-copy UI).
- **Why it matters:** Facilitators routinely join without scrolling, accidentally close a tab, or need to resend the invite link to a latecomer. Losing the link bricks facilitation; reclaiming it pollutes the roster.
- **Concrete fix:** Move the facilitator link above Join on creation; expose **Copy invite link** and **Copy facilitator link** permanently inside the facilitator UI; notify the displaced session on reclaim and merge/remove the stale facilitator seat.

### 6. Carry-forward loop is broken: the app's own export fails its own Signposts parser
- **What fails:** `formatExport` emits 5 pipe-separated columns (`outcome | owner | due | link | progress`) plus header/footer lines (`src/retro/export.ts:29-46`), while `parsePrevious` (`src/retro/previous.ts:27-28`) rejects anything over 3 fields (`too-many-fields`) and treats headers/footers as actions. Even after manual reformatting, non-ISO due text (e.g. `next sprint`) is silently dropped to `null` when carried forward (`src/retro/rules.ts:564`).
- **Evidence:** `src/retro/export.ts:31-45` vs `src/retro/previous.ts:27-28`; `src/retro/rules.ts:564`.
- **Why it matters:** Teams cannot carry actions from last retro into this retro without hand-editing every line, breaking the core accountability loop.
- **Concrete fix:** Teach `parsePrevious` to parse `formatExport` lines and Markdown notes tables directly (skipping header, separator, and `Next facilitator:` lines), and preserve non-date due hints on carry-forward.

### 7. 3D name tags bleed over the flat board and obscure card text
- **What fails:** Remote players' name tags use drei `<Html>` (`src/world/character/HouseHead.tsx:375-377`), whose default high z-index portal paints directly on top of `.board` (`z-index: 10` in `src/board/board.css:257`) and `.dock`.
- **Evidence:** Visible in `docs/screenshots/board-gather.jpg` (`Ben` floats over the header, `Cyd` over the textarea) and `docs/screenshots/board-cluster.jpg` (`Cyd` covers `"Demo day landed well"`).
- **Why it matters:** Participants writing or clustering on the board have floating teammate names covering the text they are actively reading or editing.
- **Concrete fix:** Constrain `<Html zIndexRange={[5, 0]}>` (or hide tags when `boardOpen`), ideally replacing per-player `<Html>` portals with a single projected 2D overlay layer behind `.board`.

### 8. Phase timer never starts automatically, lacks an overtime state, and duplicates controls
- **What fails:** Advancing a phase resets the timer to `idle` (`src/retro/rules.ts:461`), leaving phases un-timed unless manually started (`docs/screenshots/board-vote.jpg` shows `20:00` idle mid-topic). At `0:00`, `remainingMs` clamps to `0` (`src/board/clock.ts:10`) with no overtime indicator or paused badge. Both `Timer.tsx` and `Dock` duplicate Start/Pause, and **Set timer** kills a running clock back to `idle` (`src/retro/rules.ts:482`).
- **Evidence:** `src/board/clock.ts:3-11`; `src/board/Timer.tsx:32-46`; `src/retro/rules.ts:461,482`; `docs/screenshots/board-vote.jpg`.
- **Why it matters:** A silent, unstarted clock fails the facilitator's main job of keeping a 60-minute retro on rails.
- **Concrete fix:** Auto-start the timer on phase advance; show overtime (`+m:ss over` in coral, matching `TopicBanner`) and a `Paused` label; keep a running timer running on `timer/set`; keep one Start/Pause control.

### 9. Unloaded typography, mismatched CSS systems, and an unimplemented motion spec break aesthetic cohesion
- **What fails:** `src/board/board.css:7-8` sets `--display: 'Fredoka'` and `--body: 'Figtree'`, but **neither font is loaded for the app UI**: `@fontsource/fredoka` is only loaded for 3D Troika text (`CrystalStation.tsx:16`) and `'Report Fredoka'` (`finished.css:2`), and `Figtree` is not even installed (`package.json:22-34`). All HUD, board, and dock headings silently fall back to `Trebuchet MS`. Meanwhile `JoinScreen` (`src/app/join.css`) uses an unrelated `#9fd4ef`/`#2b2a33`/`2px`-border style, world overlays inline translucent `rgba(29, 36, 51, 0.72)` pills (`ControlsHint.tsx`, `StationPrompt.tsx`, `ExploreOverlay.tsx`), three different ink hexes appear (`#1E2430`, `#1d2433`, `#2E3440`), and **`art/motion/motion.json` has zero imports in `src/`**.
- **Evidence:** `package.json:22-34`; `src/board/board.css:7-8`; `src/app/join.css:7-64`; `src/app/ControlsHint.tsx:7-30`; `docs/screenshots/board-gather.jpg`; `grep` for `motion.json` = 0 matches.
- **Why it matters:** Every participant starts on `JoinScreen` and spends an hour reading the board/HUD; mismatched CSS and system fallback fonts make a lovingly crafted 3D world feel patched together.
- **Concrete fix:** Import `@fontsource/fredoka/600.css` at the root (and install `Figtree` or standardize on `system-ui`), extract one shared `tokens.css` for Join, Board, Dock, and world prompts, and implement the card flip/spring transitions from `art/motion/motion.json`.

### 10. Reveal UX, orphaned clarify nudges, missing author plates, and closed-room dead ends cause live confusion
- **What fails:**
  1. `RevealControls` (`src/dock/sections.tsx:218-240`) shows `"Reveal anyway"` and a small-batch warning even when `total === 0`, with no timestamp on the 30-second stale count, and despite `README.md:76` claiming Reveal asks to confirm, clicking it fires immediately with no confirm.
  2. Clarify nudges (`src/board/Nudges.tsx:16`) never name which card before reveal-authors, offer no anonymous in-app reply, and **never clear on phase change** (`src/app/store.ts:42-47`), lingering into `Retro finished`.
  3. After `authors/reveal`, `ClusterPanel.tsx`, `VotePanel.tsx`, and `CrystalPanel.tsx` **never render `<AuthorPlate>`**, only `GatherPanel.tsx:66` does.
  4. Late joiners to a closed room fill the whole Join form before learning it is closed (`src/app/App.tsx:84-98`), and `ClosedScreen` (`src/app/App.tsx:149`) tells the facilitator `"Ask the facilitator for a new link"`.
- **Evidence:** `src/dock/sections.tsx:218-240`; `src/app/store.ts:42-47`; `src/board/phases/cluster/ClusterPanel.tsx:234-292`; `src/board/phases/vote/VotePanel.tsx:66-74`; `src/app/App.tsx:144-153`.
- **Why it matters:** These directly break trust during the exact moments (reveal, clustering, wrap-up) where everyone is staring at the same screen.
- **Concrete fix:** Show `Reveal anyway` only after `batch-too-small` or when `0 < total < 3` with a "last updated" timestamp; clear nudges when leaving `vote`; render `<AuthorPlate>` across Cluster, Vote, and Crystal panels; add a "Start a new retro" CTA on `ClosedScreen` and check room status before showing the Join form.

---

## Full suggestions list

### 1. Flow
- **Add a skippable pre-retro Setup screen** (`src/app/App.tsx:61-79`, `src/dock/sections.tsx:316-428`): Prep currently happens inside the narrow live dock after joining. Collect purpose, icebreaker (with a shuffle bank), previous actions, and agenda minutes on room creation. **Effort: M**
- **Make agenda minutes and voting rules configurable** (`src/retro/initial.ts:3-11`, `src/retro/rules.ts:42-59`, `src/retro/agenda.ts:12-13`): Hardcoded 60-minute timings, 3 pebbles, top-3 cap, and 6-minute topics break 45- or 90-minute retros. Move them into `RetroState` with presets. **Effort: M**
- **Pair Advance with Gather** (`src/dock/sections.tsx:39-41,113-123`): Advancing leaves players stranded on the old stop (`README.md:119`). Offer an immediate post-advance "Gather everyone" prompt or combined action. **Effort: S**
- **Replace disabled "Last phase" with "Finish retro" in `actions`** (`src/dock/sections.tsx:39-41,508-516`): The primary Phase button turns into a dead stub while Finish sits far down the dock. **Effort: S**
- **Confirm Handover and Replace Signposts** (`src/dock/sections.tsx:163,416`): Both are single-click destructive/role-revoking actions; add inline confirmations matching `Close room`. **Effort: S**
- **Allow read-only inspection of earlier phases on the board** (`src/board/PhasePanel.tsx:23-26`, `src/board/PhaseStrip.tsx:9-24`): Late joiners in Gather/Cluster cannot see the room's Purpose, Mood histogram, or Previous Actions. Make completed `PhaseStrip` steps clickable to peek read-only. **Effort: M**
- **Preserve player position on same-phase reconnect** (`src/world/World.tsx:352-356`, `src/net/retroRoom.ts:143-147`): Brief WebSocket drops teleport you back to the stop center and drop in-flight dispatches. Keep local coordinates when reconnecting to the same phase. **Effort: S**

### 2. Quality of life
- **Show taken colours before Join and randomize the default** (`src/app/JoinScreen.tsx:33,74-86`): Everyone defaults to `PALETTE[0]` (butter) and bounces off `colour-taken` on join bursts. Fetch free colours on load and default to a random available swatch. **Effort: M**
- **Single-press Escape to close the board while typing** (`src/app/useInputMode.ts:43-50`, `src/board/Board.tsx:83-86`): Currently takes two presses (`blur` then `close`). Close directly unless cancelling an inline edit (`OwnCard`/`ThemeName`). **Effort: S**
- **Add an in-app Help panel (`?`) and list all controls** (`src/app/ControlsHint.tsx`, `src/app/controls.ts:5-10`): The hint vanishes forever once used, and omits `G` (grab/crystal), `Click` (throw), `Q` (take pebble), `Shift` (run), and `Space` (jump). Add a `?` shortcut and board button covering all controls and anonymity rules. **Effort: S**
- **Add undo or confirmation for destructive board clicks** (`src/board/phases/cluster/ClusterPanel.tsx:127`, `src/board/phases/actions/ActionsPanel.tsx:113`): Theme merges and planted-action removals execute irreversibly on one click. Add confirmation or a brief undo toast. **Effort: M**
- **Add an audio mute/volume toggle for the gather chain-yank + horn SFX** (`src/world/teleport.ts:63-130`, `src/app/SettingsPanel.tsx`): Unmutable synthesized chain yank (`0.32` peak) + sawtooth horn can blast headphone users on a voice call. Add a mute toggle in `SettingsPanel`. **Effort: S**
- **Support click-drag orbit without mandatory pointer lock** (`src/app/useInputMode.ts:51-61`, `src/world/camera/CameraRig.tsx:47-69`): Trackpad users and facilitators clicking the Dock constantly fight pointer lock and Chrome's ~1s relock cooldown. Allow drag-to-look fallback. **Effort: M**
- **Fix mobile/narrow board layout and auto-suggest Board-only on touch** (`src/board/board.css:125-161`, `src/board/Hud.tsx`): At 390px, `.phases` overflows horizontally and the HUD + header consume ~45% of screen height while touch devices cannot walk. Wrap/condense the HUD and offer Board-only on touch. **Effort: M**
- **Platform-aware copy fallback shortcut** (`src/dock/sections.tsx:437`): Replace hardcoded `"Selected, press Ctrl+C"` with `"Selected, press Ctrl/Cmd+C"`. **Effort: S**

### 3. User experience
- **Replace the 9-section scrolling dock with a guided command bar** (`src/dock/Dock.tsx`, `src/dock/sections.tsx:663-696`): In `context`, 8 sections stack inside a 300px box with no indication of readiness or next step (addressed by T62/T64). **Effort: L**
- **Close flat-board state gaps** (`src/board/Board.tsx`, `src/board/Hud.tsx`): Non-facilitators on the board have **no player roster** (cannot see who is present or late), and **cannot see what card is projected on the crystal** without clicking `"The crystal"`. Add a compact presence pill and a slim projected-card banner inside `Board`. **Effort: M**
- **Add 3D labels to monoliths, signposts, and theme towers** (`docs/screenshots/monoliths.jpg`, `signposts.jpg`, `stacking-ground.jpg`): Today monoliths are blank coloured slabs, signposts are blank arrows, and towers show no theme name, you must walk within 4m and aim at individual blocks to read anything. Render clean world-space labels so the 3D metaphor actually communicates the agenda. **Effort: M**
- **Show cards inside each theme during voting** (`src/board/phases/vote/VotePanel.tsx:25-46`): During `Casting`, only theme names appear; voters cannot inspect which cards belong to `"Slow feedback loops"` before spending pebbles. Add inline/expandable card lists under each theme. **Effort: S**
- **Fix truncated theme names in `ClusterPanel`** (`docs/screenshots/board-cluster.jpg`, `src/board/phases/cluster/cluster.css:71-89`): Sharing one flex row with `3 cards` and `Merge into` cuts off `"Shipping went w"`. Put the theme name input on its own full-width row. **Effort: S**
- **Spread players at campfire spawn and badge the facilitator's name tag** (`src/world/spawn.ts:19-20`, `src/world/character/HouseHead.tsx:375-377`): Every player currently spawns at the exact same campfire coordinate, clipping inside each other, with no marker identifying the facilitator. **Effort: S**
- **Default player-throwing OFF and add raise-hand for quiet participants** (`server/toys.ts:104-107`, `src/retro/types.ts`): Player grabbing/throwing defaults on and can derail discussion; quiet participants have no raise-hand queue or reaction wheel to speak up without interrupting voice. **Effort: M**

### 4. Performance
- **Eliminate per-frame hot-loop waste across `src/world/`**:
  - `src/world/look/sky.ts:25-48`: Mutate reusable `Color`/`Vector3` scratch objects (or throttle to 1 Hz) instead of allocating ~11 objects every frame. **Effort: S**
  - `src/world/character/HouseHead.tsx:327-368` & `src/world/camera/Hands.tsx:105-139`: Early-return in `useFrame` when `visible` is false (local body hidden in first-person; arms hidden in orbit). **Effort: S**
  - `src/world/AimRay.tsx:28-30` & `src/app/hud/HoverPreview.tsx:24`: Skip raycasting while the board is open, and subscribe `HoverPreview` only to `aim?.kind` + `aim?.id` instead of distance ticks. **Effort: S**
  - `src/world/toys/Holdables.tsx:94-150`: Early-return when no cards are carried/lying instead of allocating arrays and calling `computeBoundingSphere()` every frame. **Effort: S**
  - `src/world/stations/CrystalStation.tsx:219`: Early-return when `!visible` and pass a ref instead of traversing the whole scene via `getObjectByName('projection')` every frame. **Effort: S**
  - `src/world/stations/instances.ts:24-42`: Add a dependency array to `useLayoutEffect` so every parent render stops rewriting all instance matrices and bounding spheres. **Effort: S**
- **Remove leftover egg-weapon protocol and server code** (`src/net/protocol.ts:100-103,185-188,223-230,390-395`, `src/toys/weapons.ts`, `server/toys.ts:81-84,131-140,204-217`, `art/island/look.json:32-33`): Dead T43 wire/server code still ships after the client half was removed. **Effort: S**
- **Skip projecting unaffected viewers on private draft writes** (`server/core.ts:407-419`): `card/add` and `card/edit` on drafts cannot change any other player's view, yet `views()` currently projects and `JSON.stringify`s all 16 players on every keystroke-submitted card. **Effort: S**

### 5. Aesthetic consistency
- **Use `toonMaterial` everywhere** (`src/world/NotesSheet.tsx:139`, `src/world/stations/CardBlocks.tsx:53`): The printout cloud and author plates use `<meshStandardMaterial>`, violating `art/island/look.json:52` ("One MeshToonMaterial-style ramp for every surface"). **Effort: S**
- **Unify phase vs stop naming and remove hardcoded norms** (`src/dock/sections.tsx:673-677`, `src/board/ContextPanel.tsx:72`): Lead with phase names (`Set the context`, not `Campfire`) across Dock and Board; make `"Be candid and kind."` editable/optional instead of hardcoded. **Effort: S**
- **Remove or activate the non-functional parking cave** (`src/world/stations/fixtures.tsx:80-92`, `docs/screenshots/ridge.jpg`): A giant dark cave mouth sits right beside the ridge with zero interaction (T14 was cut), confusing explorers. **Effort: S**
- **Reconcile stale README copy and screenshots** (`README.md:76`, `docs/screenshots/board-notes.jpg`): README falsely claims card reveal asks for confirmation (`src/dock/sections.tsx:227` does not), and `board-notes.jpg` shows an older plain-Markdown screen instead of the styled `Report`. **Effort: S**

---

## What is genuinely good (short)

- **Server-enforced anonymity (`src/retro/project.ts`, `src/retro/rules.ts`, `server/core.ts`):** Compile-time `HoldsPlayerId<T>` checks, fresh post-shuffle `CardId`s, 30-second stepped pending counts, minimum batch thresholds, and byte-identical view suppression so silent events never even emit a WebSocket frame (`server/core.ts:412-416`) are stronger than most commercial retro tools.
- **Clean pure-core architecture (`src/retro/`, `server/core.ts`, `server/node/`):** One pure TypeScript reducer shared by client and server (verified by `boundary.test.ts`), one pure `RoomCore` powering both Cloudflare Durable Objects and a standalone Node container, and **1,059 passing Vitest tests in 9.7s** with zero type errors.
- **Distinctive art direction and offline HTML Report (`src/world/look/`, `src/report/`):** The distance-thinned screen-space `InkHull`, rigged house-head chibis with daydream thought bubbles, 60-minute dawn-to-golden-hour sky arc, and the illustrated self-contained HTML `Report` give Retro Island genuine charm and craft.
- **Board keyboard accessibility (`src/board/Board.tsx`, `src/board/phases/cluster/ClusterPanel.tsx`):** Focus trapping, keyboard `"Move to"` clustering with post-move focus restoration, and colour+initials `sr-only` labels in `AuthorPlate.tsx` are thoughtfully engineered.

---

## Things you could not verify

- **Live browser runtime & WebGL frame times:** I did not run `npm run dev:all` or Playwright/Chromium; build sizes, tests (`npm test`: 81 files / 1,059 passed), and `npm run typecheck` were measured directly, while runtime FPS, draw calls, and shader warmup numbers rely on code inspection, `docs/screenshots/`, and `docs/audits/release-2-performance.md` / `release-2-qa.md`.
- **Weak corporate laptop performance alongside a live video call:** Integrated-GPU timings remain projections (`docs/audits/release-2-performance.md:58-60`).
- **Perceived audio quality of `playYank` + `playHorn` (`src/world/teleport.ts`):** Verified synthesis graph and missing mute control in code, not by ear.
- **Live Cloudflare Worker contract suite (`npm run test:contract`) and embed build (`npm run build:embed`):** Not executed; Miro clipboard pasting was not tested live.
