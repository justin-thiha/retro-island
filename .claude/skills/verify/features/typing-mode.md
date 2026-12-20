# Typing mode

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Exactly one input mode holds at a time: `explore` (pointer locked, movement and mouse look on), `typing` (pointer released, every key goes to the focused field) and `board` (T04). Focusing a text field enters typing and releases pointer lock; Escape blurs the field and returns to explore unlocked, where a click on the canvas locks again. When the browser drops pointer lock on its own (the player pressed Escape in explore), `pointerlockchange` takes explore to unlocked and movement stops. Typing W in a field never moves the player.

## Sub-features

- `enter-typing` focusing a text field (by click or in code) enters typing and releases pointer lock.
- `keys-to-field` keys arrive in the field, including V and held W, and neither moves the player nor switches the view.
- `escape-blurs` Escape while typing blurs the field and returns to explore unlocked; W does not move until a click relocks.
- `click-relocks` clicking the canvas blurs any field and takes pointer lock again; W moves.
- `lock-lost` losing pointer lock in explore stops movement.
- `prompt` a centred "Click to explore" prompt shows whenever explore is unlocked.

## How to get to it (user POV)

- Open the app and click the canvas. No text fields exist in the world yet (T27 adds them), so the script injects a plain text input as a fixture.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs typing-mode`.
- **Fixture.** It clicks the canvas to lock, then appends one `<input type="text" data-fixture="text-field">` at the top left. This is the only DOM write the harness makes.
- **Focus in code.** It focuses the field with `locator.focus()` and reads `__input()` and `document.pointerLockElement`.
- **Type.** It types `wasd`, reads the value, holds W for 500 ms, reads the value, position, mode and view, and saves `typing.png`.
- **Escape.** It presses Escape, reads the mode and focus, holds W for 500 ms, reads the position and the prompt text, and saves `escaped.png`.
- **Click the field.** It clicks the field, reads the mode and types `!`.
- **Relock.** It clicks the canvas, reads the mode and value, holds W for 500 ms and saves `relocked.png`.
- **Lock lost.** It calls `document.exitPointerLock()` in the page, reads the mode and holds W for 500 ms.
- **Proof.** It asserts focusing gave `{ mode: 'typing', from: 'explore' }` with the lock released; the field holds `wasd`, then `wasdw` after the held W; the player moved 0 and the view stayed first person; Escape gave explore unlocked with the field blurred and W moved 0; the prompt reads "Click to explore"; clicking the field gave typing; the canvas click gave explore locked and the field holds `wasdw!`; W then moved more than 3 units; losing the lock gave explore unlocked and W moved 0.

## Gotchas

- Synthetic key presses never trigger the browser's own Escape-exits-lock, so the script stands in for it with `document.exitPointerLock()`, the same browser API the browser's handler ends in. The app's response (via `pointerlockchange`) is what is under test.
- Under pointer lock the mouse cannot reach a field, which is why the first entry focuses it in code. Later tickets will focus a field from an interact key the same way.
- Chrome refuses a relock for about a second after the user leaves lock with Escape; the app treats the `pointerlockerror` as staying unlocked.
