# Hover card preview

Backend: either. Passes on SwiftShader (at a machine load of 9.8) and on Metal (`--gpu`). Above a load of about 10 SwiftShader pages can show a phase change after the 10 s wait (13.7 s at 10.8), and the failure message says when it arrived; run it on a quiet machine.

Looking at a card cube within reach shows its content in a solid panel just below the crosshair: the column's question in its colour, the card text, and, on the player's own unrevealed cards, "Only you can see this". Once T36 reveals authors, an initials plate in the author's colour joins the header. The panel reads only the player's own projected view, so it can never show another player's unrevealed card: those blocks carry no ID and cannot be aimed at. It lingers 150 ms after the aim leaves a card, so grazing a cube edge does not make it flicker, switches at once to another card, and is never shown while the board is open or a field is being typed in.

## Sub-features

- `own` aiming at your own pending card shows its text, kind `own`, and "Only you can see this".
- `revealed` aiming at a revealed card shows its text, kind `revealed`, without the private line. The panel has the same HTML on its writer's page as on anyone else's (T81).
- `ground` aiming at empty ground hides the panel.
- `linger` sweeping the aim off a cube edge over one second changes the panel's state at most twice.
- `modes` the panel disappears when the board opens and while typing.
- `no-leaks` no text the panel ever holds, and nothing in the page, contains another player's unrevealed card.

## How to get to it (user POV)

- Join a room. In gather, write a card from the board and walk to the meadow; your card is a dark cube in front of its column's monolith.
- Walk up to a cube and put the crosshair on it. After the facilitator reveals, the column-coloured cubes preview the same way.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro`, `window.__world` and `window.__aim` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs card-preview`. Two browser contexts: A (Ana, coral, facilitator through the link) and B (Ben, sky). Before A's page loads, an init script puts a MutationObserver on the document that logs every state of `[data-preview]` (`hidden` or `<kind>:<id>`) and every text it holds into `window.__previewLog`.
- **Cards.** A advances to gather with the command bar's Next. A and B each add one card through `window.__retro.dispatch` and A presses the reveal primary and accepts the bar's Reveal anyway confirm. Then A adds a long `ask` draft and B adds an `ask` draft whose text starts with `secret<run tag>`. A's world must match its view, own draft ids included. A clicks the bar's Gather everyone to land at the meadow.
- **Own card.** A walks to its draft block (from `window.__world().drafts`) and looks at its centre. The panel must name the draft id, kind `own`, hold the draft text and "Only you can see this". Screenshot `a-own-draft.png`.
- **Revealed card.** A walks to B's revealed cube and looks at it. The panel must name that card id, kind `revealed`, and hold no private line. Screenshot `a-revealed.png`.
- **Ground.** A pitches down 1.1 rad; the aim must become null and the panel must go. Screenshot `a-ground.png`.
- **Sweep.** A looks back at the cube, then turns by 1.6 times the angle from its centre to its edge in 50 mouse moves sent on a 20 ms clock, while a rAF sampler logs every aim change. The sweep must take under 1.5 s and turn the view past the edge, and the preview log over it must hold at most two state changes.
- **Modes.** With the panel on the cube, Tab must open the board and remove the panel (`a-board.png`). After closing the board and relocking, focusing a fixture text field must remove it (`a-typing.png`).
- **No leaks.** No text in the preview log, and nothing in A's body HTML, may contain B's `secret<run tag>` marker; the log must hold A's draft and B's revealed text.
- **Evidence.** `result.json` (steps, sweep aim and preview changes, the full preview log, pixel stats), `errors.json`, and the screenshots above.

## Gotchas

- There is no sky-time setting yet, so the panel is only shot under the one sky colour; T19 adds the dawn to golden-hour light.
- `approach` walks to between 1.4 and 3.2 m of the block, aiming for the middle, and corrects any overshoot. It holds W (or S to back off) and the page releases the key itself, with a `keyup` on the frame the distance crosses, or once the player starts moving away; a release sent from the script landed a round trip late, which under a loaded SwiftShader varied by hundreds of milliseconds, metres at 11 m/s, and could leave the player inside a cube, which has no collider. `walkNear`, `stepOnto` and `nearPlayer` walk the same way.
- Under pointer lock the canvas takes every click, so the script releases the lock before each command bar click and relocks before turning.
