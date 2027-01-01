# Board shell

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A HUD bar sits at the top of the window in the world and on the board: a Board chip showing the Tab key, a strip of the six phases with the current one highlighted and finished ones filled, the phase timer for players and the current phase's goal (the facilitator's one timer, with Start, Pause and Resume, is the command bar's, T64). Tab in the world opens the flat board, a dialog that holds every control a phase offers and works with the keyboard alone. Opening it puts input in board mode and releases pointer lock. Escape or "Back to the island" closes it to explore unlocked, puts focus back on the canvas and shows "Click to explore"; a click on the canvas locks again. The verify player opens the app with an empty hash, so it creates the room, holds the facilitator link and is the facilitator; its command bar sits below the open board and Tab cycles the board's controls, then the bar's.

## Sub-features

- `hud` the phase strip, timer and goal are visible in the world and on the board.
- `open` Tab in the world opens the board and moves focus inside it.
- `focus-trap` Tab and Shift+Tab cycle through the board's controls and wrap at both ends; focus never leaves the board.
- `focus-ring` every focused control shows a 3 px outline.
- `timer` the facilitator's Start button, in the command bar's strip, runs the countdown from the room's `endsAt`; Pause and Resume follow.
- `hold-still` movement keys do nothing while the board is open, and a key held while it opens does not carry on after it closes. Both follow from board mode turning movement off (T34's input mode).
- `close` Escape or "Back to the island" hides the board, focuses the canvas and returns to explore unlocked; walking works again after a click locks the pointer.
- `restore` reopening the board focuses the control that had focus when it closed.
- `escape-typing` (T66) one Escape in a text field closes the board, and the text typed so far is still there.
- `phone` (T66) at 390 by 844 the phase strip stays inside the screen, the board takes at least 60 percent of the height, and nothing scrolls sideways.
- `width` no horizontal scroll at 1280 px; the board panel is at most 1400 px wide.
- `layout` (T50) settings are closed behind the header's gear (`[data-settings-toggle]`), and the phase panel takes at least 60 percent of the board body's width; the command bar sits outside the board, which ends above its strip.
- `scroll-top` (T50) a phase change scrolls `[data-board-body]` back to the top.

## How to get to it (user POV)

- Open the app and click the island. The HUD is at the top.
- Press Tab. Tab through the controls, press Enter on Start, then press Escape.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own at 1280 by 720.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs board-shell`.
- **HUD.** It clicks `canvas` and reads `[data-hud] [data-phase]`, the `aria-current="step"` entry, `[data-hud] [data-goal]`, and the clock from `[data-command-bar] [data-timer]` (the facilitator's HUD has none).
- **Open.** It presses Tab and checks `[data-board]` is visible with `document.activeElement` inside it.
- **Cycle.** It presses Tab until focus returns to the first control, recording each control's index among the board's focusable elements, its label and its computed outline. It saves `focus.png` with the second control focused, then checks Shift+Tab from the first control lands on the last.
- **Timer.** It tabs to the Start button, presses Enter, reads `[data-command-bar] [data-timer]` (without its screen-reader "Time left" prefix), waits 2000 ms and reads it again.
- **Hold still.** It holds `KeyW` for 500 ms with the board open and reads `window.__player.position()` before and after.
- **Close.** It reads the input mode and lock, presses Escape, checks the board is hidden, the canvas has focus, input is explore unlocked and the prompt shows, holds `KeyW` for 500 ms, clicks the canvas to lock, and holds `KeyW` for 500 ms again.
- **Restore.** It presses Tab and reads the focused control.
- **Layout.** It checks no `[data-settings]` is in the board and the gear is, and reads the widths of `.board-phase` and `[data-board-body]`, whether `[data-command-bar]` is inside the board, and the bottom of `.board-panel` against the top of the bar's strip.
- **Scroll.** It shrinks the window to 420 px high so context overflows (the bar sits outside the board now), scrolls `[data-board-body]` to the bottom, sends `phase/advance` through `window.__retro.dispatch` (the page created the room, so it facilitates), waits for `review`, reads `scrollTop` and restores the window.
- **Width.** It reads `document.documentElement.scrollWidth` and the board's scroll and client widths, and saves `board.png`.
- **Phone.** It resizes to 390 by 844, reads the right edge of the last phase step, the board's height and the top of the bar's strip, saves `board-phone.png` and restores the window.
- **Escape while typing.** It advances to gather, types into `[data-composer="well"]` and presses Escape once: the board must be hidden, the canvas focused, input explore, and the composer must still hold the text.
- **Proof.** It asserts seven phase steps (six trail phases and done) with `context` current, an m:ss timer and a non-empty goal; the board hidden before Tab and focused after; every board and command bar control reached with an outline of at least 2 px and none outside them; Shift+Tab wraps; the timer dropped 1 to 3 seconds and the button now reads Pause; the open board was board mode without pointer lock; closing gave explore unlocked with "Click to explore"; the player moved at most 0.01 units with the board open or before the relocking click, and at least 2 after it; reopening focused the same control as before Escape; settings closed behind the gear, the phase panel at least 60 percent of the body, and the board ending above the bar's strip; the body scrolled away from the top before the advance and sat at 0 after it; no horizontal overflow; and no page errors occurred. `result.json` holds every reading.

## Gotchas

- The HUD remounts inside the board while it is open. The focus trap is the board then the command bar (`src/board/focus.ts`), and Escape remembers a focused bar control too, so reopening returns to the timer's Pause. A focused HUD control is a new element after reopening, so restore is checked by label and position, not by node identity.
- The board handles Tab on `window`, so in the world Tab opens the board instead of moving browser focus.
- Movement keys count only in explore with the pointer locked, so keys aimed at the board or at a text field never move the player and Space can be typed.
- Inside the board Tab cycles the focus trap rather than closing it, as T04 decided, so every control stays reachable from the keyboard.
