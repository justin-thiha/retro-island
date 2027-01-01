# Settings

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

First-person field of view (60 to 100 degrees, default 75), third-person orbit field of view (40 to 90 degrees, default 55) and mouse sensitivity (0.2 to 3, default 1) are kept in this browser's local storage under `retro-island.settings`. The panel sits inside the board (T04) behind the gear button in the board header (`[data-settings-toggle]`, T50), so it is reached with Tab and Enter. Opening the board puts input in board mode and releases the pointer; Escape closes the board back to explore unlocked. All three controls are range sliders with numeric labels, usable from the keyboard. Below them a Sound box (on by default) mutes the retro's sounds on this device; `stings.md` covers it. Under that, Reduce motion (off by default) stills the animations; it is ticked and locked, with a note saying why, while the system asks for reduced motion (T94).

## Sub-features

- `open` Tab opens the board in board mode with the pointer released and settings closed; Tab to the gear and Enter opens them, and further Tab presses reach the field of view slider.
- `keyboard` arrow keys step the sliders (1 degree, 0.1 sensitivity) and Tab moves between them.
- `apply` the camera's field of view changes at once; sensitivity scales mouse look (0.0025 rad per pixel at 1).
- `persist` the values survive a reload.
- `reduce-motion` the box puts `data-reduced-motion` on the mounted element, which the stylesheets read, and survives a reload; the system's setting does the same live, ticks the box and locks it.
- `clamp` stored values outside the ranges, malformed JSON and blocked storage fall back safely (covered by the Vitest suite).

## How to get to it (user POV)

- Open the app, click the island, press Tab, Tab to the gear button in the board header, press Enter, and Tab to the Settings sliders.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own in a fresh browser context, so storage starts empty.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs settings`.
- **Default turn.** It reads `__camera.fov()`, clicks the canvas to lock, moves the mouse 100 px right and reads the yaw change.
- **Open.** It presses Tab, checks `[data-settings]` is absent, presses Tab until `[data-settings-toggle]` has focus and presses Enter, reads its `aria-expanded`, then presses Tab until `[data-setting="fov"]` has focus, and reads the mode, lock and focused slider.
- **Change.** It presses ArrowRight ten times, Tab, ArrowRight ten times, reads the `[data-setting-value]` labels and `__camera.fov()`, ticks Reduce motion, and saves `panel.png`. Then it presses Escape.
- **Faster turn.** It clicks the canvas to lock, moves the mouse 200 px right and reads the yaw change.
- **Reload.** It reloads and reads `__camera.fov()` and the stored value.
- **Reduce motion.** It opens the settings again, reads the box and the mark on `#root`, unticks it, then emulates the system's reduced motion on and off without a reload and saves `system-reduced.png`.
- **Proof.** It asserts the default field of view is 75; 100 px turned exactly -0.25 rad; settings were closed until the gear was pressed and the gear then reads `aria-expanded="true"`; opening gave board mode, no lock and focus on the field of view slider; the labels read 85 and 2.0 and the camera's field of view is 85; Escape gave explore unlocked with the board and its panel hidden; 200 px at sensitivity 2 turned exactly -1.0 rad; after the reload the field of view is still 85; and the box and the mark agreed at each step, with the box locked only while the system asked.

## Gotchas

- The range sliders are not text fields, so focusing them does not enter typing mode; the board's mode keeps keys from moving the player.
