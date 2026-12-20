# Finish retro, summit printout and notes download

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Once every action flag is planted, the facilitator's command bar enables Finish retro, which moves the room into a read-only final phase. A cloud beside the summit then feeds out a large sheet over about 8 seconds with the full notes on it, formatted (headings by level, bold, indented lists, the actions as a ruled table), for every player; someone who arrives later sees it already hanging. Its printed face points at the peak, so a reader standing on top sees it the right way round; notes longer than a page hang as further pages side by side. Aiming at the sheet and pressing E opens the board on the same notes, and Escape closes it. The board shows the notes as a styled report, drawn with the island's palette and stones, with the plain text folded under it. Only the facilitator gets the files: Download report, the same report as one HTML page that needs no network, and Download as Markdown, whose text is exactly what the sheet shows.

## Sub-features

- `blocked` while a flag is still a draft, `[data-command="finish"]` is disabled with "Drafts not ready to plant: 1." under it (a count: the board's flag row names the draft).
- `finish` after the last flag is planted, A clicks Finish with a header typed; every view reaches phase `done` with `finish: { at, header }`.
- `after-finish` (T50) once done, A shows no `[data-timer]` (no 0:00 clock, no Start button), the bar's strip holds Download notes and Close room and no Next, and the view's `topic` is null.
- `feed` the sheet appears partly fed and reaches fully fed about 8 seconds later in every context; screenshots show it from the peak.
- `faces-peak` each context's sheet normal (`window.__world().notes.facing`) is within 2 degrees of the horizontal direction from the sheet's centre to the peak, which the script finds itself by sampling `window.__ground.heightAt`; the sheet hangs at least 4 m off the peak and does not tilt.
- `formatted` the text the sheet draws (`notes.drawn`, in reading order) equals the notes Markdown with its syntax removed (heading marks, bullets as dots, table pipes, `**`), and is the same in every context; a card typed with `**really**` shows the bold path. The printout adds at most 4 draw calls (one instanced cloud and the sheet, each with its ink hull). Once the sheet hangs, A stands still and `window.__drawsOf(['printout'])` counts the draws the printout itself makes in one frame, scene, shadow and ink passes included, three frames running; all three must agree. The earlier method (the frame's `window.__renderInfo().calls` with the printout shown minus hidden) read a fifth call or worse whenever the rest of the frame moved between the two samples: an eyelid drawn mid-blink, chimney smoke or a drifting cloud each moves the frame by up to 3 calls, and under SwiftShader two samples are seconds apart.
- `same-notes` the printout text is identical in all three contexts and on every board, and holds the header, the action table row with an escaped pipe, the theme with its vote tally, the ungrouped card, the discussed topic, the reviewed previous action and the next facilitator.
- `download` only A has `[data-command="downloadNotes"]`; the captured download is named `retro-notes-<date>.md`, its Blob is `text/markdown`, and it equals the printout byte for byte.
- `report` every board's `[data-report]` has the same markup, holds the purpose, votes, cards and action, carries no player id and does not spill sideways. Only A has `[data-command="download-report"]` (in the drawer); the file is named `retro-report-<date>.html`, and opened offline its markup equals the board's, it loads its own font, requests nothing and fits both 1200 px and 390 px.
- `late` B reloads after the feed and its first printout frame is already fully fed.
- `read` C walks to the sheet until the aim is `notes`, presses E, sees `[data-board] [data-report]`, and Escape closes the board.
- `read-only` a `card/add` from B in done is refused `wrong-phase`.
- `frames` from the finish click until B's reload, each context receives exactly one `view` plus position `snapshot` frames (and A its `ack`, B the reject it caused); the notes text never crosses the wire, no frame has an `author` field, no card holds a player id, and `finish` carries only `at` and `header`.

## How to get to it (user POV)

- Create a room and join through the facilitator link; two more people join through the player link. Run the retro to "Agree actions" and plant every flag.
- The facilitator opens the board (Tab), clicks Finish retro in the command bar, types a header in the confirm and presses Finish retro. Everyone walks to the summit to watch the notes print. The command bar then shows Download notes, and Download report under More.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` and `window.__world` exist only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs finish`. Three contexts: A (Ana, coral, facilitator), B (Ben, sky), C (Cyd, mint).
- **Set up.** Through `window.__retro.dispatch`: a purpose with a pipe, three moods, one previous action marked done, four cards (one left ungrouped), one theme with three votes, voting closed, one topic discussed, and in actions one draft owned by Cyd with a link containing a pipe. Next facilitator Ben.
- **Blocked.** On A's board the bar's Finish is disabled and reads the count of blocking drafts. Screenshot `a-bar-blocked.png`. B plants the flag and the button enables.
- **Gather and stand.** A clicks the bar's Gather everyone; everyone lands at the summit, then walks onto the peak (side by side, 1.2 m apart) and faces where the cloud hangs.
- **Finish.** A clicks Finish, types `Notes for the team page` into `[data-confirm-field="header"]` and presses yes. Once every view is `done`, A must show no `[data-timer]`, A's strip must hold `downloadNotes` and `closeRoom` and no `next`, and A's view `topic` must be null. B's sheet must be under half fed when first seen. Screenshot `b-feeding.png`, then each context waits for `window.__world().notes.fed === 1`. Each context's facing and drawn text are checked. Screenshots `a-printout.png`, `b-printout.png`, `c-printout.png` from the peak; each must be at least 5 percent paper colour. Read one yourself: the headings, list indents and table rules should be legible and not mirrored.
- **Download.** A clicks `[data-command="downloadNotes"]`; Playwright captures the file into the evidence directory and it must equal `window.__world().notes.text`. Screenshots `a-board-done.png` and `b-board-done.png`. A then clicks `[data-command="download-report"]` and the file opens in an offline context: `report-wide.png` and `report-phone.png`. Read one yourself against `art/report/report.png`.
- **Read.** C walks up to the sheet until the aim names it, screenshot `c-sheet-close.png` (judge the type's crispness here), presses E, screenshot `c-notes-overlay.png`, and presses Escape.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json`, `errors.json`, `result.json`, `retro-notes-<date>.md` and the screenshots.

## Gotchas

- The download's date is the facilitator's local calendar date of the finish, so a run across midnight still matches only because the printout uses the same helper.
- The printout faces the peak; standing at its side shows it edge on, which is why the script walks each player onto the peak before finishing.
- The download's Blob type is read by wrapping `URL.createObjectURL` in A's page just before the click; Playwright's download event does not carry it.
- Players who join after the finish see the sheet fully fed at once; the feed plays only for a finish seen live, and never under `prefers-reduced-motion`.
