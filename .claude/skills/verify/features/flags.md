# Action flags and the wrap-up export

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the actions phase any player drafts, edits, plants and removes action flags on the board. A flag plants only with an outcome, exactly one owner who is present, and a date; drafts say what they still need. The facilitator's command bar offers Spin as its soft primary (the compass picks the next facilitator from present players other than the facilitator), the notes header in the Finish confirm, which starts empty, and Copy export in the drawer.

## Sub-features

- `carried` a signpost marked still relevant in review waits on the actions board as a draft, saying it needs an owner and a date.
- `reject` planting with an owner but no date is refused by the room; the row shows `[data-flag-rejected]` naming the date, and the action stays a draft.
- `plant` two flags plant, one with a link and status in progress, one with neither.
- `suggested` (T50) a carried flag whose suggested owner is not in the room offers "Sam (suggested)" in the owner select and plants with that owner; a new flag offers no suggested owner; a due date in the past shows `[data-flag-past]` but does not block planting.
- `compass` six spins never pick the facilitator, every pick is a present player, and every client sees the same name.
- `export` the clipboard after Copy export equals the expected text exactly, and the button reads Copied.
- `no-leaks` no received frame has an `author` field, a card holding a player id, or a mood value the receiver never logged.

## How to get to it (user POV)

- Create a room and join through the facilitator link; two more people join through the player link. Put up two signposts through setup and mark it still relevant on the board in review.
- Advance to "Agree actions". Open the board with Tab to plant flags. The facilitator spins from the bar's primary, types a header in the Finish confirm, says Not yet, and copies the export from the drawer.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs flags`. Three contexts: A (Ana, coral, facilitator, clipboard permission granted), B (Ben, sky), C (Cyd, mint).
- **Carry.** A pastes `Pair on the flaky tests | Cyd` and `Write the runbook | Sam` (two lines) into setup's actions step, reached from the bar's Edit setup, and presses Next; A advances to review; B clicks `[data-signpost-action="carried"]` on both. A advances through gather, cluster and vote to actions.
- **Reject.** On B's board, in `[data-flag="<carried id>"]`, `[data-flag-missing]` must mention owner and date. B selects Cyd in `[data-flag-field="owner"]` and clicks `[data-flag-action="plant"]`; `[data-flag-rejected]` must mention the date and A's view must still hold a draft owned by Cyd. Screenshot `b-board-rejected.png`.
- **Plant.** B fills due `2026-10-20`, link `https://example.com/flaky`, status `in progress` and plants. On the Sam flag the owner select must list `Sam (suggested)`; B selects it, fills due `2026-10-10` (before today), `[data-flag-past]` must show (`b-flag-suggested-past.png`), B plants and A's view must hold it planted with owner `suggested`. B adds `Book a demo slot` through `[data-draft-new]` and `[data-draft-add]`, sets owner Ana and due `2026-10-27`, and plants; its owner select must offer no suggested option. Screenshot `b-board-planted.png`.
- **Compass.** A presses the Spin primary once; the bar offers no re-spin, so five more `next/spin` events go to the room directly; Spin must then be gone from the bar; every pick is Ben or Cyd, and B and C see the last pick.
- **Export.** A clicks Finish, fills `[data-confirm-field="header"]` with `Retro actions, 13 Oct` and presses Not yet. The export is the header, `Pair on the flaky tests | Cyd | 2026-10-20 | https://example.com/flaky | in progress`, `Write the runbook | Sam | 2026-10-10 | - | not started`, `Book a demo slot | Ana | 2026-10-27 | - | not started` and `Next facilitator: <pick>`, one per line. A clicks `[data-command="copy-export"]` and `navigator.clipboard.readText()` must return that text. Screenshot `a-bar-wrapup.png`.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json`, `errors.json`, `result.json` and the four screenshots.

## Gotchas

- The bar's Finish appears on A's next view, not B's; wait on A's DOM before using it.
- Several compass picks can land on the same person in a row, so each spin waits a fixed settle rather than for a change.
