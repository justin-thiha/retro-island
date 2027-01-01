# Raise hand

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

During a topic anyone can raise a hand from the board's topic banner, and lower it again. The queue lives in the retro state (D18), so every view gets it in raise order, the island draws a hand over each raised player's head, and the facilitator sees the speaking order and lowers hands. The facilitator sees the queue in the command bar (a box at the island's top right while the drawer is shut, and the drawer's Hands up slot) and in the console's room column, each entry with a Lower button. The queue empties whenever its topic ends, and switching the `raiseHand` extra off empties it at once and refuses raises until it is back on.

## Sub-features

- `raise` B then C press Raise hand in `[data-topic] [data-raise-hand="down"]`; every view's `hands` is B then C, and B's button reads Lower hand.
- `no-topic` a raise in the vote with no topic running is refused with `no-topic`.
- `bar` A's `[data-hands-box]` lists `[data-hand]` B then C under "Hands up" while the drawer is shut; the drawer's `[data-hands]` lists the same, and the box goes while the drawer is open.
- `tags` (T66) on C's page A's `[data-name-tag]` reads "Ana · facilitator" and B's only "Ben", and the tags stack under the board like the hand.
- `island` on C's page, `[data-hand-up="<B id>"]` is in the viewport, centred right above B's name tag, takes no pointer events, and stacks under the board (its z-index below the board's 10). C's own hand is not drawn in first person.
- `console` the console tab's `[data-console-room] [data-hands]` lists B then C.
- `lower` B lowers their own hand from the banner and the hand over B's head goes from C's island; A lowers C from the console's Lower; C lowering B's hand is refused with `not-facilitator`.
- `sender` a raise sent with a `player` field naming someone else raises the sender.
- `extra-off` switching `raiseHand` off in the bar's Extras panel empties every view's `hands`, removes B's button, and a raise is refused with `toys-off`.
- `topic-end` with the extra back on, B raises and End this topic empties every view's `hands`.
- `no-leaks` over every frame each page received: no token, no other player's card text before its reveal, no card carrying a player id, no author field before reveal-authors, no individual mood (the `frameLeaks` and `cardLeaks` scans), and no view with hands while no topic runs.

## How to get to it (user POV)

- Once the facilitator has started a topic, press Tab for the board: the "Now discussing" banner holds Raise hand. It reads Lower hand while your hand is up. It is hidden while the facilitator has Raise hand off in Extras.
- On the island a raised hand shows over the player's name tag.
- The facilitator sees Hands up at the island's top right, in More, and in the console's room column, each with Lower.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs raise-hand`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link, B joins as `Ben` in sky, C as `Cyd` in mint.
- **Setup.** Through `window.__retro.dispatch`, A advances to gather, each player adds one card, A reveals, advances to cluster, makes one theme, and advances to vote; B's raise there must be refused with `no-topic`. B casts a pebble, A closes voting and starts the topic from the bar's primary. B walks forward a little so C can see B's head.
- **Raise.** B, then C, open the board and press Raise hand. Every view must reach `hands` B then C (`b-board-hand-up.png`).
- **Bar.** A's hands box and drawer are read and shot (`a-hands-box.png`, `a-drawer-hands.png`).
- **Island.** C closes the board, takes pointer lock, switches to first person and faces B. The hand over B is checked and shot (`c-hand-over-ben.png`); C then opens the board over it (`c-board-over-hand.png`).
- **Console.** A opens the console from More; its room column must list B then C (`console-hands.png`).
- **Lower.** B presses Lower hand; C's island must lose the hand over B (`c-hand-gone.png`). A presses C's Lower in the console; every view's `hands` must be empty. The console closes and the bar comes back.
- **Rules.** B raises; C's `hand/lower` of B is refused; C's raise carrying `player: <A>` must put C in the queue.
- **Extra off.** A switches Raise hand off in Extras: every view's `hands` empties, B's button goes, B's raise is refused with `toys-off` (`b-board-extra-off.png`). A switches it back on, B raises, and A ends the topic from the primary: every view's `hands` empties.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- The hand has its own drei `Html`, capped at z-index 9, so the open board (z-index 10) covers it. The name tag has the same cap (T66).
- Hit testing skips an element with no pointer events, so the island check reads computed styles and z-index rather than `elementFromPoint`.
