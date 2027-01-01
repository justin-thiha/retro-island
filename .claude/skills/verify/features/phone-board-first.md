# Phones start on the board

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A phone (a coarse main pointer, no fine pointer, a screen under 600 px on its shorter side) joins a retro on Board only and downloads none of the 3D world (T114, D24). The last button in the board's header, "Open the island", brings the island up with the same player, and the phone opens the island by itself from then on. Picking Board only in settings takes it back. A `?quality=` link and a choice stored earlier come before the phone rule. The island opens on Low there (T116), and when even Low is slow the phone goes back to Board only. Laptops, desktops and tablets start on Auto as before and never see the button.

## Sub-features

- `board-first` a new phone lands on the board with no canvas, no WebGL context, no request for the island's code, three, GSAP or a model, and nothing stored.
- `open-island` the button is at least 44 px tall, on the screen and uncovered in portrait and landscape. One tap closes the board and draws the island, for the same player on the one welcome.
- `remembered` a reload opens the island with no tap, as the same player.
- `board-again` Board only picked in settings brings the button back, and the next load starts on the board.
- `link` `?quality=high` opens the island on a phone that has never joined.
- `laptop` a laptop gets the island at once, and has no button there or on Board only.

## How to get to it (user POV)

- Open a player link on a phone, fill in the join screen and tap Join. The board is up.
- Tap Open the island. To go back, tap Board, open the gear and pick Board only under Graphics.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own. The phones are Playwright's `iPhone 13` descriptor in Chromium, with touch on, so the three signals agree. Pages start as a new visitor's do, with no quality stored.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs phone-board-first --gpu`.
- **Laptop.** `Ana` creates the room at 1280 by 720 and joins. It waits for a drawn frame, saves `laptop.png`, opens the board, looks for `[data-open-island]`, picks Board only and looks again.
- **Phone.** `Ben` joins from the player link by touch. It waits two seconds on the board, then reads the canvases, the contexts asked for, the requests and the stored settings. It measures the button, saves `phone-board-portrait.png`, turns the phone, measures again and saves `phone-board-landscape.png`.
- **Open.** It taps the button, waits for a drawn frame, compares the player ID, counts the welcomes, reads the stored settings and saves `phone-island.png`. It reloads and waits for the island again.
- **Back.** It taps the Board chip and the gear, picks Board only, reloads and expects the board, the button and no WebGL context.
- **Link.** `Cat` joins on a new phone with `?quality=high` before the `#`.
- **Proof.** The bounds above, in `result.json` with the button's boxes.

## Gotchas

- Playwright reports a coarse pointer only with touch on. A narrow window alone is a laptop to the app.
- Count context kinds, not canvases: the confetti's canvas is 2D.
- The page reads the device when it mounts, so turning or resizing it later changes nothing until a reload.
- The Graphics list is a native select, which Playwright sets without a tap.
