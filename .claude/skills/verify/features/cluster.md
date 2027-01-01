# Cluster: themes on the board, clarify by private nudge

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the cluster phase the board is a lagoon (T101): the loose cards lie on a beach, each theme is an islet with its name on an editable sign, and the open islet's cards show in a pane beside the beach. A player picks a card up with a click or Enter, then clicks a theme or presses its number, N for a new theme, B for the beach or Escape to put it down. Clicking another loose card pairs the two. Dragging onto any of them does the same. The open theme's pane merges it into another through a menu; a theme left with no cards disappears. Ask to clarify on any card sends the author, and only the author, a nudge that never names the asker, and names the card only once authors are revealed.

## Sub-features

- `drag` real mouse drags create a theme from two loose cards (twice), add a card to an islet, and take a card out to the beach. All three pages render the same grouping, matching their views.
- `rename` Enter in a sign renames the theme for everyone; one Escape reverts the sign and closes the board (T66); focusing it puts the input in typing.
- `merge` the Merge into menu moves every card of one theme into another and removes the first.
- `keyboard` a held card goes to theme 1 on `1`, and focus lands on the beach's next card. Escape puts a held card down and leaves the board open. A key with nothing held or with Control does nothing, and a move that changes nothing sends nothing and says so.
- `teammate` a teammate moves the card a player holds: the player still holds it, focus stays in the scene, the live region says nothing new, and the next key is judged against the new view. The same during a half-typed name, with a teammate's rename on top: the text, the caret and the focus stay.
- `solo` (T50) N gives the last loose card a theme of its own and puts focus on its sign; for a card already alone in its theme New theme is off and N sends nothing.
- `race` two players move one card to two different themes at once; every client sees the same two steps in the same order and ends on the later one.
- `clarify` the asker's button reads Asked; the author gets one `nudge` frame and a notice about one of their cards, with neither the frame nor the notice saying which, shown on the board and on the island; the asker gets only the ack and the facilitator nothing.
- `nudge-ends` (T66) a nudge nobody dismissed is gone once the phase changes.
- `no-leaks` no received frame holds another player's card text before its reveal, a card or theme carrying a player ID, an `"author"` key, or another player's mood.
- `full` in a room of its own, 20 themes, 60 cards, 40-character names and 140-character cards fit or scroll at 1400, 728 and 390 px, exactly nine islets show a number while a card is held, Put down stays in reach, a teammate's new row of islets does not push the held card, or the islet under the pointer, at 390 px, a teammate taking the card in focus does not scroll the beach, and a move draws one flying ghost, or none under reduced motion.

## How to get to it (user POV)

- Join, press Tab to open the board. Once the facilitator reveals and advances to Cluster and clarify, the panel replaces the gather columns.
- Click a card, or press Enter on it, then click a theme or press its number. Dragging works too. Open a theme for its cards and its Merge into menu.
- Ask to clarify sits on every card, your own included, so a shared screen never shows which cards are yours.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs cluster`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link, B joins as `Ben` in sky and C as `Cyd` in mint. B and C log moods with `window.__retro.dispatch`, standing in for the campfire panel.
- **Gather and reveal.** Each page opens the board; A advances twice with the command bar's Next. A writes two cards, B three and C three through the composers, each starting with a unique marker. A reveals with the bar's primary and advances to cluster. Every page must mount `[data-cluster]` with all eight cards loose, every text shown and no player named.
- **Viewport.** Each page grows to 1280 by 1600, because a mouse drag cannot scroll the board.
- **Drag.** Playwright `dragTo` with the grab point at the card's top corner (its buttons take a press themselves). B drags one card onto another (`Theme 1`), C drags two more together (`Theme 2`), A drags a card onto `[data-theme="<id>"]`. After each step, each page's islets (name and `[data-theme-count]`), `[data-loose]` ids and open theme's ids must equal the expected grouping, and its view must hold all of it.
- **Rename.** B clicks `[data-theme-name]` of theme 1 (input must be typing from board), fills `Throwaway`, presses Escape: the field must read `Theme 1`, the board be closed and the input explore. B reopens the board, fills `Slow feedback` and presses Enter.
- **Merge.** C opens theme 2 (`[data-theme-open]`) and picks `Slow feedback` in its pane's `[data-theme-merge]`; theme 2 must be gone and its cards in theme 1.
- **Out.** A drags a card onto `[data-loose] h3`.
- **Keyboard.** B focuses a loose card's `[data-card-pick]` and presses Enter; `[data-cluster-down]` shows while a card is held. B tries Escape, `1` with nothing held, Control with `1`, and B for a card already loose; the sent frames must hold no new `card/assign`. Then `1` moves it.
- **Teammate.** B holds the third card while C places that same card in theme 1, and B then presses B to bring it back. B types `Slow 1nb` in the sign, moves the caret back one, and C moves a card and renames the theme before B finishes. C then drags two loose cards together into a new `Theme 2`. Screenshots `a-grouped.png`, `b-grouped.png`, `c-grouped.png`.
- **Solo.** A picks up the last loose card and presses N; every page must render a third theme, `Theme 3`, holding only that card, and focus must be on its sign. A picks the card up again: `[data-theme-new] button` must be `aria-disabled`, and N must send no `theme/create`.
- **Race.** B and C both hold that card and click different islets inside one `Promise.all`. Each page's view frames after that moment must show the card's theme change exactly twice, in the same order everywhere, and the final grouping must hold the card in the later theme.
- **Clarify.** C opens theme 1 and clicks `[data-card-clarify]` on B's first card; it must read `Asked`. B's board must show `[data-nudge]` reading `Someone asked you to say more about one of your cards. Mention it when the group gets to it.` with no player name (`b-nudge-board.png`). Over the next 1.5 seconds, apart from position snapshots, B must receive only that `nudge`, exactly `{ type: 'nudge', cardId: null }`, its element's `data-nudge` empty, C only its `ack`, A nothing; A and C must have received no `nudge` ever, no frame holding both the card id and B's player id, and show no `[data-nudge]`. B closes the board: the nudge must show in `[data-hud]` outside the board (`b-nudge-island.png`), and `[data-nudge-dismiss]` must remove it. C asks about another of B's cards, A advances to vote, and B's notice must go without a click.
- **Full.** A second room holds one player, 60 cards (half from a second writer who then leaves) and 20 themes. `full-<width>.png`, `full-<width>-holding.png`, `full-390-open-theme.png` and `full-reduced-motion.png` are kept, and nothing may be wider than its box.
- **Frames.** Every frame A, B and C received is searched as in `reflections`, with theme entries added to the player ID check.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails, with the card list and the steps reached), `result.json` and the screenshots above.

## Gotchas

- A theme's cards are in the page only while it is open, under `[data-theme-cards]`; the other islets are judged by the exact count on their sign.
- A sign holds local text while focused, so a step waits for both the DOM and the view before it counts as done.
- Grouped screenshots replace the sky and ground checks: at least 300 samples of the column colours (`#1A7A42`, `#C93F27`, `#2459B8`) on the cards' edges and labels prove the board rendered.
- Card order inside a group follows the reveal shuffle, so groupings are compared as sorted id lists.
