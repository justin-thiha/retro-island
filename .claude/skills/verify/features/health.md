# Team health check

Backend: gpu. Passes on Metal (`--gpu`). On SwiftShader four 1280 by 720 pages starve each other, as in `wrap-up-votes`: in the one run tried, D's page did not take the new statements within 10 s. Explained failure: `the statements in D`.

In setup the facilitator can switch on a health check: five to seven statements, picked from a generic bank or written by hand (T83). At the campfire everyone scores each one from 1 to 5 on the board. No one else can see a score: the room is told how many people have answered, and one plain stone per person joins a second ring by the fire. When the facilitator closes the check, or moves on, a radar shows the average of each statement three or more people scored (D5). The notes carry the totals, and pasting them into the next retro's setup draws the two checks together.

## Sub-features

- `pick` setup switches the check on with five statements, and one can be written, added from the bank, moved and removed; a blank one holds the step.
- `score` A, B and C score with the buttons, and the pressed one follows the view.
- `quiet` a second answer, or a changed one, sends nobody else a view.
- `stones` one stone per person who answered, in the same places on every page, and none moves when another joins.
- `open` before the close D's view says three people answered, and holds nothing else; no page shows a radar or a total; a player's close is refused; setup locks the statements.
- `close` every view holds the same totals; the radar draws four averages; the statement with two answers reads "too few answers"; a late score is refused.
- `fits` the open and closed tray at 1400, 728 and 390 px, with no button covered and nothing sideways.
- `out` Copy summary and the downloaded notes hold the totals.
- `untouched` a check set while the facilitator has setup open shows there, and passing through the step keeps it.
- `next` the notes pasted into the next room's setup show last retro's totals, then both checks once the second closes; emptying the box drops them.
- `no-leaks` in every frame every page of the first room received: no total before the close, no raw score, no player id in the check, no `mine` its owner did not give.

## How to get to it (user POV)

- Create a room. On setup's first step, press the Health check button and edit the statements, then open the island.
- At the campfire, open the board with Tab and scroll below the moods.
- The facilitator's main button closes the moods, then the check.
- After the retro, download the notes. In the next room's setup, paste the whole file into Last retro's actions.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs health --gpu`. Four contexts: A (Ana, coral, facilitator, clipboard granted), B (Ben, sky), C (Cyd, mint) and D (Dee, lilac), who answers nothing.
- **Setup.** A edits the statements (`a-setup.png`).
- **Score.** The board while open (`open-1400.png`, `open-728.png`, `open-390.png`).
- **Close.** The radar (`closed-*.png`) and the stones by the fire (`d-stones.png`).
- **Next room.** `next-pasted.png` with last retro alone, then `next-compared.png` with both.
- **Evidence.** `frames-*.json`, `result.json`, the downloaded notes and the screenshots.

## Gotchas

- The second answer check counts D's views, so nothing else may change in the room while a player scores.
- Last retro's totals live in the facilitator's page only. A reload loses them and pasting again brings them back.
- The stones do not show on a page loaded after the close, because the view then says nothing about how many answered.
