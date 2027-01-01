# Action flags, experiments, insights and the actions copy

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the actions phase any player drafts, edits, plants and removes action flags on the board, which draws them as one summit scene (T103): a capture box at the top, the flags on snow terraces, and a form that opens on the flag you press. An action needs only its outcome: typing it and pressing Enter plants its flag, owned by the team and due next retro. The owner can also be a player in the room, someone outside by name, or nobody, and the due a date or none. The facilitator's command bar offers Spin as its soft primary (the compass picks the next facilitator from present players other than the facilitator), and Copy actions for Miro in the drawer.

## Sub-features

- `enter` typing an outcome and pressing Enter plants it with no other input; A's view holds it owned by the team and due next retro.
- `form` (T103) pressing a flag opens its form on the scene. Save and Plant close it once the room accepts them. Escape closes the form, leaves the board open and puts the focus back on the flag.
- `refused` (T103) a plant whose owner has left is refused: the form stays with everything typed, says "Not planted. The owner has to be in the room.", and plants once someone here is picked.
- `kinds` (T90) the add form offers Action, Experiment and Insight as one row beside the outcome, Action chosen, and goes back to Action after each one. An experiment plants a flag owned by the team and due next retro. An insight asks for no owner or due, holds neither, holds no progress and gets no confidence question. Turned into an action it starts at the team and next retro; turned back it holds neither.
- `lantern` (T90) the world draws the experiment's flag in its own cloth and the insight as a lantern with no flag. `layout.test.ts` keeps lanterns off the walk.
- `nudge` (T93) three actions show no note; the fourth shows it on every board and in the facilitator's drawer. A player has no Dismiss and is refused one; the facilitator's takes it off every board, and later outcomes do not bring it back.
- `furled` (T93) a draft action and a draft experiment stand in the ring with their cloth rolled, a draft insight shows nothing, and planting the two opens each cloth on the spring in `motion.json`.
- `none` an action added with No owner and No date plants with neither, and the add form goes back to its defaults.
- `carried` a signpost marked still relevant in review waits on the actions board as a draft, its owner someone outside and its due next retro, with "Last retro said: next sprint" beside it.
- `plant` a draft plants with a player, a date, a link and status in progress; while On a date is chosen with no date picked, Plant flag is disabled and `[data-flag-missing]` says why.
- `outside` (T50) a carried flag whose owner is not in the room plants with that owner; a due date in the past shows `[data-flag-past]` but does not block planting.
- `compass` six spins never pick the facilitator, every pick is a present player, and every client sees the same name.
- `export` after Copy actions for Miro the clipboard holds the expected grid as HTML and as text, and the button reads Copied actions. The other Miro copies are `miro.md`'s.
- `owner-left` after C closes the page, the flag C owns still offers `Cyd (away)` and takes a new link.
- `wire` no received view frame holds an object in an action's `owner` or `due`, because a site built before T88 renders them as text.
- `no-leaks` no received frame has an `author` field, a card holding a player id, or a mood value the receiver never logged.

## How to get to it (user POV)

- Create a room and join through the facilitator link; two more people join through the player link. Put up two signposts through setup and mark it still relevant on the board in review.
- Advance to "Agree actions". Open the board with Tab to plant flags. The facilitator spins from the bar's primary and copies the actions from the drawer.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs flags`. Three contexts: A (Ana, coral, facilitator, clipboard permission granted), B (Ben, sky), C (Cyd, mint).
- **Carry.** A pastes `Pair on the flaky tests | Cyd` and `Write the runbook | Sam | next sprint` (two lines) into setup's actions step, reached from the bar's Edit setup, and presses Next; A advances to review; B clicks `[data-signpost-action="carried"]` on both. A advances through gather, cluster and vote to actions.
- **Carried.** B presses the runbook draft (`[data-flag-action="edit"]`) and waits for `[data-flag-form]`. On B's board the runbook draft's `[data-flag-field="owner"]` must be `outside`, `owner-name` `Sam`, `due` `next-retro`, and `[data-flag-due-hint]` must quote `next sprint`. Screenshot `b-board-carried.png`. Escape must close the form and not the board, with the focus on the draft.
- **Enter.** B fills `[data-draft-new]` with `Book a demo slot` and presses Enter; A's view must hold it planted with owner `team` and due `next-retro`. B sets `[data-draft-field="owner"]` and `[data-draft-field="due"]` to `none`, types `Agree a review rota` and presses Enter; A's view must hold neither.
- **Nudge.** With the two drafts and the demo slot up, B's board must hold no `[data-actions-nudge]`; the review rota is the fourth and brings it (`b-nudge.png`), with the same line in A's drawer (`a-nudge-drawer.png`). B's `nudge/dismiss` must be refused `not-facilitator`; A's Dismiss must clear both boards.
- **Plant.** On the flaky tests draft B selects Cyd and On a date; Plant flag must be disabled with `[data-flag-missing="due-date"]`. B fills `due-date` `2026-10-20`, link `https://example.com/flaky`, status `in progress` and plants. On the Sam draft B picks the date `2026-10-10` (before today), `[data-flag-past]` must show (`b-flag-outside-past.png`), and B plants. Screenshot `b-board-planted.png`.
- **Kinds.** B's `[data-draft-kind]` row must read action, experiment, insight with action pressed. B picks experiment, types `Try two weeks with no early meetings` and presses Enter; picks insight, where `[data-draft-field]` must be gone (`b-kind-insight.png`), types `Two people on a trial run catch more` and presses Enter. B then edits the insight, turns it with `[data-flag-kind="action"]`, saves, and turns it back. A's `window.__world()` must list five `flags`, the four actions in `actionCloths`, the experiment alone in `experimentCloths` and the insight alone in `lanterns`.
- **Furled.** A gathers everyone, B adds a draft of each kind, and `clothReach` must read 0.2 for the action and the experiment (`a-summit-drafts.png`). B plants both while A samples `clothReach` every frame: each run must start at 0.2, pass through values between and end at 1, and on `--gpu` pass 1 on the way (`a-summit-planted.png`). B removes all three.
- **Compass.** A presses the Spin primary once; the bar offers no re-spin, so five more `next/spin` events go to the room directly; Spin must then be gone from the bar; every pick is Ben or Cyd, and B and C see the last pick.
- **Export.** A opens the drawer and clicks `[data-command="copy-actions"]`. The grid read back from both clipboard types must be the heading row, whose sixth cell is `Kind`, then `Try two weeks with no early meetings` as `experiment`, then the four actions as `action`: `Pair on the flaky tests`, `Cyd`, `2026-10-20`, `https://example.com/flaky`, `in progress`; `Write the runbook`, `Sam`, `2026-10-10`, `-`, `not started`; `Book a demo slot`, `the team`, `next retro`, `-`, `not started`; `Agree a review rota`, `-`, `-`, `-`, `not started`; then `Two people on a trial run catch more`, `-`, `-`, `-`, `-`, `insight`; and `Next facilitator` with the pick. Screenshot `a-bar-wrapup.png`.
- **Refused.** B keeps `Hand over the pager` as a draft with `[data-draft-add]`, opens it, rewrites the outcome and picks Cyd. C's page closes. Once B's view shows C away, Plant flag must bring `[data-flag-rejected="owner-not-present"]` with the typed outcome and owner still in the form (`b-flag-refused.png`); B picks Ben and it plants.
- **Owner left.** Last, with C's page closed. Once B's view shows C away, B opens the flaky tests flag, changes only the link and saves; A's view must hold the new link with Cyd still the owner, and no `[data-flag-rejected]`. Screenshot `b-flag-owner-left.png`.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json`, `errors.json`, `result.json` and the screenshots.

## Gotchas

- The bar's Finish appears on A's next view, not B's; wait on A's DOM before using it.
- Several compass picks can land on the same person in a row, so each spin waits a fixed settle rather than for a change.
- `window.__retro.view()` is the parsed view, where owner and due are objects with a `kind`; the recorded frames hold the older text shape.
