# The island by touch

Backend: `--gpu`. Walking speeds and the fall back to the board are timed, and software rendering is too slow for both.

On a phone the island has a joystick, a view that follows a dragging finger, and buttons for everything else, placed by `art/phone/phone.json` (T116, D24). Several fingers work at once. The page never asks for the mouse. The island opens on Low, and when Low is still too slow the phone goes back to the board with a note that says why.

## Sub-features

- `low` the first tap on Open the island draws it with no ink pass, on Auto.
- `joystick` a push walks at 11 m/s, a push to the edge runs at 19 and shows it, and lifting the thumb stops the player. The position frames have the same fields as a keyboard walk's.
- `look` a drag turns the view by 0.006 radians a pixel, also while walking, and a finger put down elsewhere does not make it jump. A pinch scales the camera's distance in third person.
- `jump` the jump and camera buttons work while another thumb runs.
- `stops` all six stops are reached by the joystick alone. The pill names the phase a stop waits for and is not a button, then becomes one when the phase opens, and a tap on it opens the board there.
- `pebbles` the pill drops a pebble on the theme in view and the pebble button takes it back, with the events E and Q send.
- `summit` a number button answers the confidence read, and standing on a stone rates the retro.
- `toys` the hand button picks up the beach ball, the throw button shows while it is held, and the hint names no key.
- `following` moving the joystick ends it.
- `mouse` a cursor moved over the island with no click leaves the view alone.
- `facilitator` a phone handed the room shows no line over the island, and gives the room back from the board.
- `help` lists what a thumb does and no key.
- `fits` at the start, voting, at a flag and holding the ball, in six views, two of them very short, and round a notch: every button has 44 by 44 px a finger can hit, no control, the joystick and the unlit pill included, overlaps another or the HUD, and none leave the screen.
- `too-slow` with every frame held to 70 ms the board comes back, the canvas goes, `[data-back-on-board]` says why, and a reload stays on the board with Open the island there.
- `cost` on Low, with 12 players and the processor slowed four times, the controls add no draw calls over a keyboard page's or over the same page with them hidden. The frame rates are recorded, not judged.

## How to get to it (user POV)

- Join on a phone, tap Open the island, and hold the phone either way up.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own. The phone is Playwright's `iPhone 13` descriptor in Chromium.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs touch-island --gpu`.
- **Room.** `Ana` creates it on a laptop and moves the phases on by dispatched events. `Ben` plays on the phone, on its side except where the controls are measured.
- **Fingers.** `handOf` sends touches through the browser's debugging protocol. `stickTo` walks by turning the stick towards a point, `dragToFace` turns the view by drags.
- **Audit.** `scripts/phone-audit.mjs` measures `[data-touch-controls]` and `<moment>-<view>.png` is saved for each view.
- **Proof.** The numbers above in `result.json`, with a count of pointer lock requests that must be 0.

## Gotchas

- Playwright's `tap` ends every touch on the page, so nothing may be held while it is used. Use `hand.tap`.
- A touch lifts only when a `touchEnd` names it. Leaving it out of a `touchMove` does nothing.
- The browser hands moves over once a frame, so read the view a moment after a drag.
- The harness starts laptop pages on High. The phone here joins as a new visitor does.
