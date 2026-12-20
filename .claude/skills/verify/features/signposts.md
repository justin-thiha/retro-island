# Previous actions on the signposts

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The facilitator pastes last retro's actions into setup's actions step (T63, reopened from the command bar's Edit setup), one per line as `text | owner | due`. A preview lists the parsed actions, or the line numbers that do not parse, before anything reaches the room. Committing puts up one signpost per action at the signs stop. In the review phase any player marks each signpost done, still relevant or re-scoped on the board. Still relevant and re-scoped actions become draft actions linked to their signpost by `from`, waiting at the summit for T15.

## Sub-features

- `paste` setup counts the parsed actions in `[data-setup-count]`, lists line errors as `[data-setup-error]`, and disables Next while any line has an error.
- `replace` (T50) once signposts are up the commit reads "Replace 3 signposts with N" in the danger style, never the primary one, and is disabled for an empty paste.
- `commit` the room holds exactly the pasted texts, owners and dates, in paste order.
- `mark` the board's Done, Still relevant and Re-scope buttons set each signpost's `data-signpost-status`; Re-scope opens a form pre-filled with the action's text.
- `rescoped-header` (T50) the re-scoped signpost's header shows the re-scoped owner and date, and the review goal uses the button words ("still relevant").
- `drafts` both browsers' views hold exactly two draft actions, from the carried and the re-scoped signposts; the carried one keeps the text and owner hint with no date (its due was not a calendar date), the re-scoped one carries the new wording, owner hint and date. No draft has an owner.
- `world` the signs stop shows one post per action, the done one knocked flat.
- `no-leaks` no received frame has an `author` field, a card holding a player id, or a mood value the receiver never logged.

## How to get to it (user POV)

- Create a room and join through the facilitator link. Open More in the command bar, press Edit setup, go to the actions step, paste the actions and press Next.
- Advance to "Review previous actions". Every player opens the board and marks each signpost.
- Walk to the signposts, the second stop on the trail.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs signposts`. Two browser contexts, A and B.
- **Join.** A's context creates the room and opens the facilitator link; B opens the player link with `?at=signs`, so B spawns at the signs stop. Ana joins in coral, Ben in sky.
- **Paste.** A clicks the bar's Edit setup, goes to step 1 and fills `[data-setup-field="previous"]` with `a | b | c | d`; one `[data-setup-error="too-many-fields"]` must show and Next must be disabled. A then pastes three actions (one with owner and due, one with owner only, one text only, with a blank line between) and `[data-setup-count]` must read 3. Screenshot `a-setup-preview.png`. Next puts them up; A opens the island.
- **Commit.** A clicks the button. B's view must hold the three actions exactly.
- **Replace.** A advances the phase with the bar's Next, reopens setup's actions step and pastes one line: Next must raise `[data-setup-confirm="replaceSignposts"]` reading the confirm for 3 signposts (`a-setup-replace.png`); Keep them must leave 3. A opens the island and the board. A's HUD goal must say "still relevant" and not "carried".
- **Mark.** B opens the board and, under each `[data-signpost]`, clicks `done`, `carried` and `rescope`; in `[data-signpost-rescope]` the wording field must be pre-filled with the text, then B fills a new wording, owner `Cyd` and due `2026-11-03` and saves.
- **Drafts.** On A and B, `window.__retro.view()` must hold exactly two `stage: 'draft'` actions whose `from` are the carried and re-scoped ids, with the fields listed above. B's board must read statuses `done,carried,rescoped`, and the re-scoped post's `[data-signpost-meta]` must read `Cyd · 2026-11-03`. Screenshot `b-board-review.png`.
- **World.** B closes the board, turns toward the first post and backs off with S, then screenshots `b-world-signposts.png`; the frame must pass the sky, ground and not-black checks.
- **Frames.** Every received frame on A and B is checked for the leaks above.
- **Evidence.** `frames-a.json`, `frames-b.json` and `errors.json` (written even when a step fails), `result.json`, and the three screenshots.

## Gotchas

- The posts are placeholder geometry with no dev hook; the world step only checks by screenshot. Open `b-world-signposts.png` to see the blue (re-scoped) and green (carried) boards and the done post lying flat.
- The `type="date"` input takes `fill('YYYY-MM-DD')` in Chromium; other browsers may need typed input.
