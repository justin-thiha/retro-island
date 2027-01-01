# Previous actions on the signposts

Backend: gpu. On SwiftShader under load both this branch and `main` before it timed out waiting for the review phase in B (27 December 2026).

The facilitator pastes last retro's actions into setup's actions step (T63, reopened from the command bar's Edit setup), one per line as `text | owner | due`. A preview lists the parsed actions, or the line numbers that do not parse, before anything reaches the room. Committing puts up one signpost per action at the signs stop. In the review phase the board shows a trail (T99): one numbered post per action, climbing to the summit, with the selected post's full text and marks in a tray below. Any player marks each post done, still relevant or re-scoped there. Still relevant and re-scoped actions become draft actions linked to their signpost by `from`, waiting at the summit for T15.

## Sub-features

- `paste` setup counts the parsed actions in `[data-setup-count]`, lists line errors as `[data-setup-error]`, and disables Next while any line has an error.
- `replace` (T50) once signposts are up the commit reads "Replace 3 signposts with N" in the danger style, never the primary one, and is disabled for an empty paste.
- `commit` the room holds exactly the pasted texts, owners and dates, in paste order.
- `select` a click, the arrow keys and the previous and next buttons select one post; `[data-signpost-detail]` shows that post and no other. The selection is each player's own.
- `mark` the selected post's Done, Still relevant and Re-scope buttons set its `data-signpost-status`; Re-scope opens a form pre-filled with the action's text, all of it in view.
- `move-on` an accepted first mark selects the next unmarked post, wrapping, and keeps the focus on the same button; a changed or refused mark moves nothing, and an answer that comes after the player opened Re-scope leaves them in the form; a held key or a double click marks one post.
- `teammate` another player's mark leaves B's selection, open form, typed text and focus alone; an open form also survives selecting another post.
- `layout` twelve posts with 280-character wording and owner at 1400, 728 and 390 px: nothing covered, cut off or scrolled sideways. The tray is pinned only where a whole post fits above it, the selected post then stands clear of it, and a scrollbar that takes up width never makes the trail switch between two sizes.
- `motion` a mark plays once on an open board, not at all behind a closed one or under reduced motion, and nothing replays after a trip to the crystal.
- `rescoped-header` (T50) the re-scoped signpost's header shows the re-scoped owner and date, and the review goal uses the button words ("still relevant").
- `drafts` both browsers' views hold exactly two draft actions, from the carried and the re-scoped signposts; the carried one keeps the text, its owner as the player in the room it names (Ana), and is due next retro (it had no date); the re-scoped one carries the new wording, owner and date.
- `world` the signs stop shows one post per action, the done one knocked flat.
- `carry` (T91) the finished notes end with one `outcome | owner | due | kind | retros waited: N` line per open item under `Carry forward:`, with no insight and no done item, and the report's Waiting on others lists the two items owned by someone outside, the longest wait first. Pasted into a new room they put up the same three signposts, each showing its kind and age. One click on Still relevant drafts the item with its owner, due and kind, and its age reads 2. The experiment asks "Did it work?" and offers Keep it, Drop it and Make it a habit; only Keep it leaves a draft.
- `no-leaks` no received frame has an `author` field, a card holding a player id, or a mood value the receiver never logged.

## How to get to it (user POV)

- Create a room and join through the facilitator link. Open More in the command bar, press Edit setup, go to the actions step, paste the actions and press Next.
- Advance to "Review previous actions". Every player opens the board and marks each signpost.
- Walk to the signposts, the second stop on the trail.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs signposts`. Two browser contexts, A and B; the long trail and the carry forward each open one more.
- **Join.** A's context creates the room and opens the facilitator link; B opens the player link with `?at=signs`, so B spawns at the signs stop. Ana joins in coral, Ben in sky.
- **Paste.** A clicks the bar's Edit setup, goes to step 1 and fills `[data-setup-field="previous"]` with `a | b | c | d`; one `[data-setup-error="too-many-fields"]` must show and Next must be disabled. A then pastes three actions (one with owner and due, one with owner only, one text only, with a blank line between) and `[data-setup-count]` must read 3. Screenshot `a-setup-preview.png`. Next puts them up; A opens the island.
- **Commit.** A clicks the button. B's view must hold the three actions exactly.
- **Replace.** A advances the phase with the bar's Next, reopens setup's actions step and pastes one line: Next must raise `[data-setup-confirm="replaceSignposts"]` reading the confirm for 3 signposts (`a-setup-replace.png`); Keep them must leave 3. A opens the island and the board. A's HUD goal must say "still relevant" and not "carried".
- **Mark.** B opens the board; the first unmarked post must be selected. `markPost` selects a post, then clicks its `[data-signpost-action]`. B marks the first done (the second must become selected, and `[data-review-count]` must read "1 of 3 signposts marked. Signpost 1: done."), then changes it twice (the selection must stay). B opens Re-scope on the third, which must be pre-filled and fully in view, and types a new wording. A marks the second, then the third: B's selection, text and focus must stay. B re-marks the second and comes back to the same text (`b-board-form.png`), fills owner `Cyd` and due `2026-11-03` and saves.
- **Long trail.** `longTrail` opens a second room where Dee puts up twelve posts of the longest texts with `previous/set`. It covers the arrow keys, the previous and next buttons, a mark and a re-scope answered with a refusal (`routeWebSocket` stands in for the room), a held Enter and a double click (both spaced so the room answers in between), Cancel's focus, a mark answered 1.5 s late with the form opened meanwhile, moving on to a post whose form is open, the tray in five window sizes, a 15 px scrollbar around the width where the trail changes size, marks made behind a closed board, and `trailFits` at the three widths. Screenshots `long-<width>.png`, `long-<width>-tray.png` (scrolled to the end), `long-390-form.png`, `long-ghost.png` (a mark playing) and `reduced-motion.png`. Then a one-post list has no previous and next buttons, and an empty one shows `[data-signposts-empty]`.
- **Drafts.** On A and B, `window.__retro.view()` must hold exactly two `stage: 'draft'` actions whose `from` are the carried and re-scoped ids, with the fields listed above. B's board must read statuses `done,carried,rescoped`, and the re-scoped post's detail, once selected, `[data-signpost-meta]` must read `Cyd · 2026-11-03`. Screenshot `b-board-review.png`.
- **World.** B closes the board, turns toward the first post and backs off with S, then screenshots `b-world-signposts.png`; the frame must pass the sky, ground and not-black checks.
- **Carry forward.** A walks the phases to actions, plants an experiment owned by someone outside and an insight, and finishes. The `Carry forward:` lines of `[data-notes]` and the items in `[data-report-waiting]` must read as listed in `carryForward` (`a-report-waiting.png`). A third context, N, creates a new room, joins as Ana and pastes the whole notes. On N's board the first signpost must read `Action, waited 1 retro`, and after one click on `carried` `Action, waited 2 retros`, with one draft owned by N's own player. N then marks the experiment kept, a habit and dropped in turn (`n-board-carried.png`).
- **Frames.** Every received frame on A, B and N is checked for the leaks above.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-n.json` and `errors.json` (written even when a step fails), `result.json`, and the screenshots.

## Gotchas

- The posts are placeholder geometry with no dev hook; the world step only checks by screenshot. Open `b-world-signposts.png` to see the blue (re-scoped) and green (carried) boards and the done post lying flat.
- The `type="date"` input takes `fill('YYYY-MM-DD')` in Chromium; other browsers may need typed input.
