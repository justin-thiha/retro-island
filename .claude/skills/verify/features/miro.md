# Miro copies

Backend: either.

The facilitator moves the finished retro into the team's Miro board by copy and paste (T80, D9). Three copies put one clipboard item each, as HTML and as plain text: the themes as a table with one row per theme, the actions as a grid, and a summary as a bulleted list. They sit in the command bar's drawer and on the console, both in Agree actions and once finished, and on the finished board for everyone. A copy over 6,000 characters becomes numbered parts, one button each. When the browser refuses the clipboard, the content shows selected for Ctrl+C.

## Sub-features

- `themes` one row per theme by votes: its name and tally, then a cell per card prefixed with its column; ungrouped cards last. No cell is empty, because Miro's Paste as Stickies makes a blank note of one and keeps each row's notes in a line. The fixture's 36 long cards make the copy split, and the rows read back over all parts equal the room's.
- `actions` heading row, one row per action, then the next facilitator.
- `summary` purpose, mood, a closed health check's totals (T83), previous actions, discussed topics with their notes, each closed wrap-up read (T84, as an average or "too few answers") and the recap line.
- `both-types` every button writes one item holding `text/html` and `text/plain`, and the two hold the same cells or bullets. A card typed with `<b>` stays text, and one typed with tabs stays in one cell.
- `every-surface` the bar and the console in Agree actions and once finished, A's finished board and B's.
- `refused` with `clipboard-write` denied, the button reads "Selected actions: press Ctrl+C", the selection holds the grid, and Ctrl+C copies it as a table.
- `no-author` authors are revealed before the copies, so every card in the view carries one; no copy holds a player id or an author's colour. The unit tests cover initials.

## How to get to it (user POV)

- In Agree actions, open More on the command bar (or look under the checks on the console) and press Copy themes for Miro, Copy actions for Miro or Copy summary, then paste into the board.
- Once finished, the same buttons are in More, on the console, and at the top of the finished board, which anyone opens with Tab or by pressing E at the summit sheet.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs miro`. Three contexts: A (Ana, facilitator), B (Ben) and C (Cyd), with clipboard permission granted.
- **Set up.** Through `window.__retro.dispatch`: a purpose, moods, one previous action marked done, 38 cards in two themes and one loose, votes, one topic, authors revealed, one planted action and the next facilitator.
- **Copy.** On each surface, scoped to its `[data-miro-copies]`, the script presses `[data-command="copy-themes"|"copy-actions"|"copy-summary"]` with its `data-part`, waits for the button to say what it copied (Copied actions), and reads `navigator.clipboard.read()` back.
- **Refuse.** `Browser.setPermission` denies `clipboard-write` on the bar, the console and B's board in turn. The fallback is `[data-command-field="copy-actions"]`.
- **Evidence.** `clip-<n>.html` and `clip-<n>.txt` (the bar's copies in button order), `result.json` with the length of every copy, `errors.json`, and `a-bar-actions.png`, `a-bar-refused.png`, `console-actions.png`, `console-done.png`, `a-bar-done.png`, `a-board-done.png`, `b-board-done.png`, `b-board-refused.png`.

## Gotchas

- Chromium sanitises HTML on its way to the clipboard, so the HTML read back is not the HTML written: compare cells, not markup.
- The clipboard is shared by every page and works only in the focused one, so the script brings a page to the front before reading.
- Nothing here opens Miro, which needs a login. How the pastes land there is checked by a person and recorded in `docs/build-log/T80.tsv`.
