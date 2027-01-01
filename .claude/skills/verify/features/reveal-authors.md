# Reveal authors: initials, plates and stepped counts

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Players type two or three initials at join, prefilled from their name. Once at least one batch is revealed, the facilitator can run Reveal authors from the command bar's drawer. After a confirmation that says it cannot be undone, every revealed card, and every card revealed later, carries a plate with its writer's initials on their colour, with dark or light ink chosen by contrast. Before the action no client receives any author field. Other players' pending counts are stepped: they change only at a reveal or on the server's 30 second refresh, never as a draft is written.

## Sub-features

- `initials` the join screen prefills initials from the name until the user edits the field; two players can share initials.
- `bar` before the first batch the drawer's Reveal authors is disabled; after it, Reveal authors raises `[data-confirm="revealAuthors"]` (cannot be undone, initials and colours on every revealed card, including cards revealed later). The bar keeps no "authors are shown" line (T64); the plates are the evidence.
- `plates` every revealed card on every board, the viewer's own included, shows a plate with the writer's initials on the writer's colour; two authors with the same initials show two colours.
- `plates-everywhere` (T66) the plates follow the cards into cluster and onto a running topic's cards in vote.
- `cube-plates` in the world, every revealed cube carries a plate with its writer's initials on their colour, on the face turned to the trail; no cube has one before the action, and the two JM authors' cubes show two colours.
- `unlock` before the action no revealed card has Edit or Delete; after it, each writer's own revealed cards do, and nobody else's.
- `later-batch` a card revealed after the action is attributed in every view.
- `stepped` right after a reveal, a draft written by one player leaves every other player's `pending` unchanged for at least five seconds, while the writer's own `myCards` shows it at once; the count catches up within one 30 second step.
- `no-leaks` no frame before the action holds an `"author":` key; no card object ever holds a player ID; after the action every card in every view carries `author` with exactly `initials` and `colour`; no other player's card text before its reveal batch; no individual mood.

## How to get to it (user POV)

- On the join screen, type a name; the initials field fills from it. Overwrite it to choose your own.
- Join, press Tab to open the board. The facilitator advances to gather, players write cards, the facilitator reveals.
- The facilitator opens More in the command bar, clicks Reveal authors…, then Reveal authors in the confirm.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs reveal-authors`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link; B joins as `Jo Marsh` in sky and must see the initials field prefilled `JM`; C joins as `Cyd` in mint and overwrites the field with `jm`. B and C log moods.
- **Gather.** Each page opens its board; A advances twice with the bar's Next. A's `[data-command="revealAuthors"]` must be disabled.
- **First batch.** A, B, C and B add four cards with `window.__retro.dispatch`, each text starting with a unique marker. A presses the bar's reveal primary; all three views must reach `batches` 1 with four cards.
- **Stepped count.** B adds a draft. For five seconds A's and C's `window.__retro.view().pending` must stay all zero, and B's `myCards` must hold the draft at once.
- **Before the action.** Screenshots `a-before.png`, `b-before.png`, `c-before.png`; no page shows any `[data-author-plate]` or any `[data-card-action]` on a revealed card, and every page's `window.__world()` draws four revealed cubes and no `plates`.
- **The action.** A clicks `[data-command="revealAuthors"]`; the confirm must say it cannot be undone and that everyone sees initials and colours on every revealed card, including cards revealed later (`a-authors-confirm.png`). A clicks its yes. Every view must reach `authorsRevealed` with an author on every card.
- **Unlock.** In every page, `[data-card-action]` must sit on exactly that page's own first-batch cards, `edit` then `delete`.
- **Plates.** In every page every `[data-card-revealed]` holds a `[data-author-plate]` whose initials and computed background match the writer (AN coral `#F4A6A6`, JM sky `#A9D8F5`, JM mint `#A8E6C4`) and whose text includes "Written by <initials>". The two JM authors must show two backgrounds. Screenshots `a-after.png`, `b-after.png`, `c-after.png`. In every page `window.__world().plates` must hold one plate per loose revealed card with that card's `author` initials and colour, and A's two JM plates must have two colours.
- **Second batch.** A waits for B's draft to reach its stepped `pending` (up to 35 seconds), C adds one more card, A presses the reveal primary and accepts Reveal anyway if the bar asks. All views must reach `batches` 2 with six cards, every one attributed and plated. Screenshots `a-second.png`, `b-second.png`, `c-second.png`. The world plates are checked again in every page.
- **Cluster and vote.** A advances to cluster: all six `[data-card]` must carry their writer's plate on every page (`<k>-plates-cluster.png`). A pairs two in a theme, advances to vote, closes it and starts the topic: both `[data-topic-card]` must carry one (`<k>-plates-vote.png`). A ends the topic, steps back to gather and takes the pair apart.
- **Cubes.** Every page closes its board; A releases pointer lock and clicks the bar's Gather everyone, so everyone stands at the meadow. A shoots toward the middle of the plated cubes in the orbit view (`a-cubes-wide.png`), then walks to a point in front of C's second-batch cube (JM mint, in the improve column next to B's JM sky cube), looks at its plate until the aim names that card, and shoots it close (`a-cube-close.png`); that card must have a plate.
- **Frames.** Every frame A, B and C received is searched with the shared `cardLeaks` check: no `"author":` key in any frame received before the click, or in any view without the latch; no `cards` or `myCards` entry holding a player ID; every card in a latched view has `author` keys exactly `colour,initials`. A frame holding another player's marker must be a view whose `cards` reveal that card. No `mood.mine` other than the receiver's own, no open mood with extra fields, no histogram of fewer than three moods.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails, with the card list), `result.json` (initials, colours, bar copy, the stepped samples, plate colours and inks, frame counts on each side of the action, the world plates and the cube the aim named), and the screenshots above.

## Gotchas

- Board screenshots use the column-colour check from `reflections` instead of the sky check, after scrolling `[data-gather]` into view.
- The authors section's text includes its heading, so the copy checks look for a phrase rather than the start of the text.
- The world plates are read from the `card-plates` meshes through `window.__world().plates`, the same way T28's `world-state` reads the cubes; the screenshots are for the eye.
- Any wait for another player's draft to show in a count must allow one 30 second step (`PENDING_STEP_WAIT_MS`).
