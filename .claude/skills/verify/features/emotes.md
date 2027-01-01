# Emotes and reactions

Backend: either, but the pop is judged only on Metal (`--gpu`).

A quick reaction (wave, clap, plus one, laugh, thinking, heart) goes to exactly one place (T68). From the island it shows over the sender's head on every page for 2.5 seconds and counts nowhere. From the board it raises an anonymous total on the running topic, or on the crystal's card when no topic runs, and shows over nobody. Doing both at once would tie a person to a card (D5). The room takes one reaction a second from each player, and the `emotes` extra switches all of it.

## Sub-features

- `typing` R typed into a card's field types an r and opens no wheel; R on the open board opens none either.
- `no-topic` a board reaction before any card is revealed is refused with `no-topic`, and the board has no React button.
- `wheel` holding R on the island opens `[data-reaction-wheel="island"]`; the mouse picks (`data-picked`) while the camera's yaw and pitch stay exactly as they were, and turn again once the wheel has gone. Letting go sends, letting go in the middle sends nothing, a number sends at once, a click sends.
- `held-after-pick` after a number is pressed with R still down, another number and a click send nothing and reach no other listener (a flag's confidence vote, a throw); once R is up numbers work again.
- `over-head` on C's page `[data-reaction-over="<B id>"]` is above B's name tag, centred, takes no pointer events, stacks under the board, reads `Ben: Clap`, and goes by itself. It reached each page as one `reaction` frame, and no toys frame held a count.
- `echo` in first person B sees `[data-reaction-echo]`; in third person B's own body carries the reaction and there is no echo.
- `beside-hand` with B's hand up the reaction sits just right of it and the hand stays centred over the tag, with one `Html` per body (High) and in the one overlay (Low).
- `motion` on High each reaction runs through several transforms (not judged under 20 frames a second, where the pop can fall between two frames, so only a `--gpu` run proves it); under emulated reduced motion, and on `?quality=low`, every frame's transform is `none`.
- `board` the React button opens six real buttons, inside the window at 1280x720 and 390x844, with the first focused. Escape closes the wheel and not the board, a click outside closes it, and focus returns to the button after Escape and after a pick. B sees `[data-reaction-sent]` at once, the count rises on every page when a 5 second step of the room's clock ends (the second one for a topic or card that just came up), and no page gets a `reaction` frame.
- `board-only` C on `?quality=board` reacts from the board with no canvas and no file of the 3D world fetched.
- `rate` of two frames sent back to back, one for each place, the second is refused with `too-soon`; again after B reloads.
- `target` ending the topic drops its count, and the card then put on the crystal starts from nothing.
- `stays-shut` a board wheel left open goes when the crystal is cleared or `emotes` goes off, and when they come back it stays shut, takes no focus, and Enter sends nothing.
- `extra-off` switching `emotes` off removes the button and the counts, R opens nothing, and both places are refused with `toys-off`.
- `no-leaks` the `frameLeaks` and `cardLeaks` scans over every frame each page received, and: no `reaction` or `reactionCounts` frame holds card text, a `reaction` frame holds only its type, player and reaction, and no `reactionCounts` holds a player id.

## How to get to it (user POV)

- On the island, click to take the mouse, hold R, move the mouse towards a reaction and let go. Or press 1 to 6 with R held.
- On the board, press React in the "Now discussing" banner while a topic runs, or beside "On the crystal" in the crystal panel when none does.
- The facilitator switches it with Emotes in Extras.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs emotes`. Three browser contexts: A facilitates as `Ana` in coral, B sends as `Ben` in sky, C watches as `Cyd` in mint.
- **Setup.** B types an r in gather, then through `window.__retro.dispatch` the room gets three cards, a reveal, one theme, a closed vote and a running topic. B walks forward a little so C can see B's head.
- **Island.** B picks a clap with the mouse (`b-island-wheel.png`), C sees it (`c-reaction-over-ben.png`) and B the echo (`b-echo.png`). B raises a hand and waves (`c-reaction-beside-hand.png`), then laughs in third person (`b-third-person.png`).
- **No motion.** C watches a heart under reduced motion (`c-reduced-motion.png`), then reloads on Low and watches another (`c-low-beside-hand.png`).
- **Board.** B opens the wheel (`b-board-wheel.png`, `b-board-wheel-390.png`) and sends a heart (`b-board-sent.png`, then `b-board-count.png`, and the facilitator's banner in `a-board-count.png`). C reloads with Board only and adds a plus one (`c-board-only.png`).
- **Rules.** Two raw frames in one go, before and after B reloads. A ends the topic and projects a card, and B reacts to it (`b-crystal-count.png`). A switches Emotes off (`b-emotes-off.png`).
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- Two runs at the limit are sent through `window.__room.sendRaw`, because the wheel cannot be worked twice in a second. A reload takes longer than the limit, so this run cannot show that a reconnect keeps it; `server/reactions.test.ts` does.
- The board and the island wheel never show together: the island's needs pointer lock, which the board releases.
- A board count moves only when a 5 second step of the room's clock ends, and a new target's first count waits out one whole step after the one it came up in, as pending card counts do every 30 seconds (D5): a live count could be matched to whoever was not walking or waving at that moment. `server/reactions.test.ts` holds the frames equal whenever in the step the press came.
