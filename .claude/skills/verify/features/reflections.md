# Reflections: add, edit and reveal cards

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the gather phase the board shows a meadow with one monolith per question of the room's format (T82, T100), three in the default format this feature uses. Each player writes cards through a composer at the top of each stone. A card lands face down: its author sees the text with Edit and Delete, everyone else sees only identical blocks, one per card up to a cap of 24, under an exact count. The facilitator reveals with the command bar's primary. Every pending card then turns face up for everyone, shuffled, with no author shown. A card written after a reveal says "Waiting for the next reveal" to its author and stays a face-down tile for the others until the next batch.

## Sub-features

- `compose` the composer keeps to 140 characters with a visible remaining count, drops a card on Enter, makes a new line on Shift+Enter, ignores Enter on empty or blank text, and clears after a drop.
- `own-only` before a reveal each page holds its own card texts and none of anyone else's; face-down tiles per column equal the other players' pending cards.
- `controls` Edit and Delete exist only on the viewer's own pending cards. A revealed card carries neither, its writer's included, until reveal-authors (T81).
- `same-for-all` a revealed card has the same HTML on every page, its writer's included, in gather, cluster and vote; the room refuses an edit or delete of it with `card-locked`, whoever asks.
- `edit-delete` editing and deleting an own card through the UI shows for its author and updates the others' face-down counts. Escape in the editor cancels it without closing the board.
- `reveal` after the bar's reveal every page shows every remaining text in the same order, the order of the views, and the panel names nobody.
- `late-card` a card added after the first reveal reads "Waiting for the next reveal" to its author and stays a tile for the others until the second batch.
- `reveal-motion` at a reveal the whole batch lies blank, then flips in one order on every page: columns in board order, view order within a column, one gap for all.
- `block-steps` blocks added by one step of the count land together, from one place, on one clock.
- `lost-edit` an edit still open when its card is revealed leaves a note in the column with the typed text, "Add as a new card" and "Dismiss".
- `full-room` 48 revealed cards of 140 characters and 48 pending fit or scroll at 1400, 728 and 390 px, and nothing flips under reduced motion.
- `narrow` at 390 px the columns stack.
- `no-leaks` no received frame holds another player's card text before the frame that reveals it, a card carrying a player ID, an `"author"` key, or another player's mood.

## How to get to it (user POV)

- Join the room, press Tab to open the board. In the gather phase the panel sits on the left of the board.
- Click a column's text box, type, press Enter. Edit and Delete sit on your own cards.
- The facilitator presses Reveal cards in the command bar, which stays along the bottom while the board is open.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs reflections`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link, B joins as `Ben` in sky and C as `Cyd` in mint through the player link. The room exists before any link opens, because the creating tab shows the facilitator link only after the server accepts it. A's roster must hold each player in the colour they picked, no two alike. B and C log moods with `window.__retro.dispatch`, standing in for the campfire panel.
- **Open the boards.** Each page presses Tab and waits for `[data-board]` to show. A presses the bar's Next twice (accepting the not-ready confirm in context); all three must reach `gather` and mount `[data-gather]`.
- **Composer.** In A, clicking `[data-composer="well"]` must put the input in `{ mode: 'typing', from: 'board' }`. Enter on an empty box and on three spaces must add nothing. Typing 150 characters must leave 140 and `[data-card-remaining]` must read `0 left`.
- **Cards.** A, B and C each add cards through the composers (A two, B three, C three, across all three columns), each text starting with a unique marker such as `qb2<run tag>`. A's second card has a Shift+Enter line break. Each card must appear in its author's `myCards` and the composer must be empty after Enter.
- **Before reveal.** In every page, the body HTML must hold exactly the page's own markers. `[data-gather-column="<column>"] [data-face-down]` must count the other players' cards in that column, with the label `<n> face-down cards`. Every `[data-card-action]` must sit inside a `[data-card-own]`, two per own card, and every `[data-card-status]` must read `Face down until the reveal`. Screenshots `a-before.png`, `b-before.png`, `c-before.png`.
- **Edit and delete.** B clicks Edit on its `ask` card: the input must be typing; Escape must remove `[data-card-editor]`, return the input to `board` and keep the board open. B clicks Edit again, fills a new marker, presses Enter; B's view must hold the new text and not the old. C clicks Delete on its last card. C reloads: it must return straight to the island with its old player ID and no join screen, holding its two remaining cards, and reopens the board. `blockSteps` in `result.json` holds each step A saw: every block of a step must start from the same transform with the same delay and duration. The before-reveal checks run again, so they also cover the frames C received after the reload: A's and B's `well` counts drop by one and the old texts appear nowhere.
- **First reveal.** A presses the reveal primary. All three views must hold the seven cards in the same order with `batches` 1; `result.json` records the add order, the reveal order and whether they differ. While the cards flip, an observer notes each `.flipping` card: sorted by `--at` they must be in column then view order, `gapMs` of `motion.json` apart and turning, on every page. Every page must show every text, each column in view order, no `Ana`, `Ben`, `Cyd` or `Yours` in the panel, and no control on any revealed card. The list of `[data-card-revealed]` must have the same HTML on every page, and an edit and a delete of B's revealed card must be refused with `card-locked` for B and for C. Screenshots `a-reveal1.png`, `b-reveal1.png`, `c-reveal1.png`.
- **Late card.** B adds a card to `ask`. Its `[data-card-status]` must read `Waiting for the next reveal`; A and C must not hold its marker and must show one `ask` tile. B opens the card's editor and types over it, then A presses the reveal primary and accepts the bar's Reveal anyway confirm. B's `ask` column must hold `[data-edit-lost]` with the typed text in a focused `[data-edit-lost-text]`, and no other page may (`b-lost-edit.png`); `[data-edit-lost-action="add"]` must turn it into a new draft and remove the note. B deletes that draft. All three views must reach `batches` 2 and every page must show the late card. Screenshots `a-reveal2.png`, `b-reveal2.png`, `c-reveal2.png`.
- **Narrow.** B's viewport becomes 390 by 844: the three `[data-gather-column]` boxes must share a left edge and run top to bottom. Screenshot `b-narrow.png`. The `improve` jump button must focus that composer, and `[data-composer-add]` must send what is typed there; B deletes that card.
- **Other boards.** A advances to cluster, where the list of `[data-cluster] [data-card]` must have the same HTML on every page; A themes two cards, advances to vote, B votes for the theme, A closes voting and starts the topic, where the same must hold for `[data-topic-card]`. React's generated ids are blanked before comparing: they follow render order.
- **Frames.** Every frame A, B and C received is searched. A frame holding another player's marker must be a view whose `cards` reveals that card. Through the shared `cardLeaks` check, no frame may hold an `"author"` key (this feature never runs reveal-authors), a `myCards` entry that is not a draft, a `cards` or `myCards` entry containing a player ID, a `mood.mine` other than the receiver's own, or an open mood with fields beyond `kind`, `logged` and `mine`.
- **Full room.** Beside the main room, a second one with A and B (B under reduced motion) takes 48 cards of 140 characters from two more players, who then leave, since one writer may hold 30 cards. A reveals them, then A and B write 24 more each. A must flip all 48 and B none. `fullRoom.overlap` in `result.json` is the furthest a landing card reaches over its neighbour, found by seeking the animations; negative is a clear gap, and anything above 0 fails. Nothing in the panel may be wider than its box at any of the three widths. Screenshots `full-1400-blank.png`, `full-1400-flipping.png`, `full-1400-reduced-motion.png`, and `full-<width>-top.png` and `full-<width>-blocks.png` for each width.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails, with the card list), `result.json`, and the screenshots above.

## Gotchas

- Board screenshots replace the sky and ground checks: the board covers the island. Each board screenshot must instead show at least 200 samples of each column colour (`#1A7A42`, `#C93F27`, `#2459B8`), after scrolling the first `[data-gather-column]` into view.
- Face-down counts are stepped (T36): they change at each reveal and on the server's 30 second refresh. Each count check waits up to 35 seconds (`PENDING_STEP_WAIT_MS`) for the DOM to match, so a run takes a few minutes.
