# Cluster: themes on the board, clarify by private nudge

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the cluster phase the board shows every revealed card, loose in a "Not in a theme" area or inside a theme box. Dragging a card onto a loose card starts a theme of the two; onto a themed card or a theme box adds it to that theme; onto the loose area takes it out. Every card also has a Move to menu offering the same moves for the keyboard. A theme box renames in place and merges into another through a menu; a theme left with no cards disappears. Ask to clarify on any card sends the author, and only the author, a nudge that never names the asker, and names the card only once authors are revealed.

## Sub-features

- `drag` real mouse drags create a theme from two loose cards (twice), add a card to a theme box, and take a card out to the loose area. All three pages render the same grouping, matching their views.
- `rename` Enter in a theme name renames it for everyone; Escape reverts the field and leaves the board open; focusing the field puts the input in typing.
- `merge` the Merge into menu moves every card of one theme into another and removes the first.
- `keyboard` the Move to menu moves a card, and focus lands on that card's menu in its new place.
- `solo` (T50) a lone loose card's Move to menu offers New theme, which gives it a theme of its own; a card already alone in its theme is not offered it.
- `race` two players move one card to two different themes at once; every client sees the same two steps in the same order and ends on the later one.
- `clarify` the asker's button reads Asked; the author gets one `nudge` frame and a notice about one of their cards, with neither the frame nor the notice saying which, shown on the board and on the island; the asker gets only the ack and the facilitator nothing.
- `no-leaks` no received frame holds another player's card text before its reveal, a card or theme carrying a player ID, an `"author"` key, or another player's mood.

## How to get to it (user POV)

- Join, press Tab to open the board. Once the facilitator reveals and advances to Cluster and clarify, the panel replaces the gather columns.
- Drag a card by its body. Use Move to on a card, or Merge into on a theme, for the same moves without a mouse.
- Ask to clarify sits on every card, your own included, so a shared screen never shows which cards are yours.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs cluster`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link, B joins as `Ben` in sky and C as `Cyd` in mint. B and C log moods with `window.__retro.dispatch`, standing in for the campfire panel.
- **Gather and reveal.** Each page opens the board; A advances twice with the command bar's Next. A writes two cards, B three and C three through the composers, each starting with a unique marker. A reveals with the bar's primary and advances to cluster. Every page must mount `[data-cluster]` with all eight cards loose, every text shown and no player named.
- **Viewport.** Each page grows to 1280 by 1600, because a mouse drag cannot scroll the board.
- **Drag.** Playwright `dragTo` with the grab point at the card's top corner (its centre can sit on the Move to menu). B drags one card onto another (`Theme 1`), C drags two more together (`Theme 2`), A drags a card onto `[data-theme="<id>"] [data-theme-count]`. After each step, each page's `[data-theme]` boxes (name, `[data-theme-count]`, `[data-card]` ids) and `[data-loose]` ids must equal the expected grouping, and so must its view.
- **Rename.** B clicks `[data-theme-name]` of theme 1 (input must be typing from board), fills `Throwaway`, presses Escape: the field must read `Theme 1` and the input be `board`. B fills `Slow feedback` and presses Enter.
- **Merge.** C picks `Slow feedback` in theme 2's `[data-theme-merge]`; theme 2 must be gone and its cards in theme 1.
- **Out.** A drags a card onto `[data-loose] h3`.
- **Keyboard.** B focuses a loose card's `[data-card-move]` and selects `Slow feedback`; focus must land on that card's menu after it moves. C then drags two loose cards together into a new `Theme 2`. Screenshots `a-grouped.png`, `b-grouped.png`, `c-grouped.png`.
- **Solo.** A's Move to menu for the last loose card must list `New theme`; A selects it and every page must render a third theme, `Theme 3`, holding only that card, whose menu then no longer lists `New theme`.
- **Race.** B and C select different themes in that card's menu inside one `Promise.all`. Each page's view frames after that moment must show the card's theme change exactly twice, in the same order everywhere, and the final grouping must hold the card in the later theme.
- **Clarify.** C clicks `[data-card-clarify]` on B's first card; it must read `Asked`. B's board must show `[data-nudge]` reading `Someone asked you to say more about one of your cards. Mention it when the group gets to it.` with no player name (`b-nudge-board.png`). Over the next 1.5 seconds, apart from position snapshots, B must receive only that `nudge`, exactly `{ type: 'nudge', cardId: null }`, its element's `data-nudge` empty, C only its `ack`, A nothing; A and C must have received no `nudge` ever, no frame holding both the card id and B's player id, and show no `[data-nudge]`. B closes the board: the nudge must show in `[data-hud]` outside the board (`b-nudge-island.png`), and `[data-nudge-dismiss]` must remove it.
- **Frames.** Every frame A, B and C received is searched as in `reflections`, with theme entries added to the player ID check.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails, with the card list and the steps reached), `result.json` and the screenshots above.

## Gotchas

- A theme box's name field holds local text while focused, so a step waits for both the DOM and the view before it counts as done.
- Grouped screenshots replace the sky and ground checks: at least 300 samples of the column colours (`#1A7A42`, `#C93F27`, `#2459B8`) on the cards' edges and labels prove the board rendered.
- Card order inside a group follows the reveal shuffle, so groupings are compared as sorted id lists.
