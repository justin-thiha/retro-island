# Campfire mood check and icebreaker

Backend: gpu. Under SwiftShader B's page freezes for tens of seconds: its recorded traffic, the room's ten-a-second position updates included, stops for 29.5 s starting just before A closes the mood check, so B's board shows the histogram 27 to 30 s after the close, against the 5 s the check allows. A and C get the closed view within 64 ms. Measured at machine loads of 6.7, 7.1 and 11, and at 5.3, the quietest this machine got, where B's histogram arrived 19.8 s after the close and A's and C's within 340 ms; it fails the same way on unchanged main (37e1a64) and passes on Metal. The check watches all three pages from the close together, runs every other check, and only then reports a late page. Explained failure: `the histogram in B arrived`, written only when B alone was late and every other check passed; a histogram that never arrives, or a late one in A or C, is a `fail`.

The context phase opens at the campfire. The facilitator sets a purpose line and an icebreaker in setup (reopened from the command bar's Edit setup); every player sees both on the board. Any reminder such as "Be candid and kind" is part of the purpose text the facilitator types (T63). Each player logs one mood, Rough to Great, and can change it until the facilitator closes the check. The board draws this as one campfire scene (T98): a click, a key press or a drag of a mood button onto the scene tosses a log, and the fire grows with logged out of everyone. While open the board and the fire show only how many logged, as plain wood. After close the board sorts its logs into five labelled stacks if three or more logged, and the fire's logs take the mood colours in proportion; with fewer than three the board keeps its plain fire and says why, and a reload then shows a neutral fire with no number.

## Sub-features

- `texts` purpose and icebreaker are empty until the facilitator saves them, then reach every board.
- `log` a mood button marks the viewer's own choice with `aria-pressed`, and a second press on another mood moves the mark.
- `toss` a drag onto the scene and a key press each send one `mood/log`, as a click does; a drag let go over the tray sends none; a change of mood moves a log and adds none on any board.
- `count` while open every board reads the same `[data-mood-count]`, with no histogram.
- `close` the bar's Close mood check primary turns every board into the histogram, disables every mood button, and becomes the disabled "✓ Mood check closed".
- `private` a close with two logged keeps two plain logs and today's message on every board; after a reload no log, count or stack is drawn.
- `layout` with 280-character texts nothing covers or clips the mood buttons or the signs at 1400, 728 and 390 px, the board never scrolls sideways, and the icebreaker is the largest text.
- `motion` the flame moves while the board is open, stops while it is hidden, and nothing in the scene moves under reduced motion; logs already there at a reload do not fly in again.
- `fire` the campfire at the fire stop shows one wood-coloured log per mood while open and mood-coloured logs after a close with a histogram.
- `no-leaks` no received frame holds a mood value the receiver did not send itself, an open mood with fields beyond `kind`, `logged` and `mine`, or a closed mood before the close.

## How to get to it (user POV)

- Join a room. The first phase is "Set the context". Press Tab or the Board chip to open the board.
- The facilitator opens More, Edit setup, types into Purpose and Icebreaker and presses Next, then opens the island, then presses "Close mood check" when everyone has logged.
- Walk to the campfire near the spawn point to see the logs.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs campfire`. Three browser contexts, A, B and C.
- **Join.** A's context creates the room in a first tab, which shows the facilitator link only once the room exists on the server, and opens that link in a second; B and C open the player link. Ana, Ben and Cyd join in coral, sky and mint, and A's roster must hold each in the colour they picked, no two alike.
- **Face the fire.** A clicks the canvas for pointer lock and turns toward the fire stop with one mouse move, so `a-world-*.png` frame the fire. `a-world-empty.png` shows it with no logs.
- **Texts.** All three open the board with Tab. B's `[data-context-purpose]` and `[data-context-icebreaker]` must not hold the texts yet. A clicks the bar's Edit setup, fills `[data-setup-field="purpose"]` and `[data-setup-field="icebreaker"]`, presses Next and opens the island (setup closes A's board, so A reopens it); B and C must then read both texts exactly.
- **Log.** B clicks `[data-mood="0"]`, C clicks `4`, B clicks `2`. B's `aria-pressed` must move from 0 to 2, and all three `[data-mood-count]` must read 2. C drags mood 0 to the tray's heading, which must send nothing, drags mood 1 onto `.campfire-stage`, presses mood 2 with the mouse slipping 12 px, then presses Enter on mood 4; the last three must each send exactly one `mood/log`, and every page must still draw two `[data-campfire-log]`, all plain wood, and count 2. B then reloads: it must return straight to the island with its old player ID and no join screen, its view must still carry `mine` 2 with two logged, and after Tab its Okay button must be pressed again with two logs drawn and none of them animating after a trip to the crystal and back. With A's board closed no scene animation may run. Screenshots `b-open.png` and, with A's board closed, `a-world-open.png` (two wood logs).
- **Close.** A logs 3 and the count must read 3. A presses the `moods/close` primary. Every board's `[data-mood-histogram]` must read `0,0,1,1,1` and every view's histogram must match. B's mood buttons must all be disabled and A's primary slot must read the disabled "✓ Mood check closed". Screenshots `b-closed.png` and `a-world-closed.png` (three coloured logs).
- **Second room.** Dee facilitates and Eli joins, in two more contexts, with a 280-character purpose and icebreaker. Both toss a log. At 1400, 728 and 390 px `campfireFits` checks both boards, and `long-<width>.png` is kept (`long-<width>-tray.png` too when the body scrolls). At 390 px a finger going up from a button must log one mood, and one going down must scroll the board and log none. Eli switches to emulated reduced motion and changes mood: no animation may run (`reduced-motion.png`). Dee closes the check: both boards must carry the empty `[data-mood-histogram]` with today's message, two logs, no count and no stacks, and Dee's the same after a trip to the crystal and back (`private-live.png`). Eli reloads: the same, with no logs (`private-reloaded.png`).
- **Frames.** For each context, every received view frame's `mood.mine` must be null or a value that context sent in a `mood/log`; an open mood must have exactly `kind`, `logged` and `mine`; a closed mood must have exactly `kind`, `histogram` and `mine` and arrive after the close click.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json`, the second room's `frames-d.json` and `frames-e.json`, and `errors.json` (written even when a step fails), `result.json`, and the screenshots.

## Gotchas

- Under heavy machine load the third context's join can time out before its first view; the step fails with `first view in C`. Rerun when the load drops.
- An empty `[data-mood-histogram]` attribute means the check closed with fewer than three moods.
- The world fire's logs are a placeholder. They only check by screenshot; no dev hook reads the 3D scene. `[data-campfire-log]` counts the board's logs.
