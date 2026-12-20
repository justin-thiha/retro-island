# Logo hand-off

The chosen mark is **option A, Head**: the house-head face (square window eyes with mullions, round door mouth, chimney on the right, as preset 1 in `art/house-head/spec.json`) on its own, outlined in the board ink `#1d2433` (`src/board/board.css`).

## Files

- `lab.html`: the look-dev page the logo was chosen in. It shows all six options in brand red, at 48, 32 and 16 px, in light and dark tab bars, and in all 16 player colours. The wordmark at the bottom uses option A. Open it in a browser. Where the lab and the code disagree, the lab wins.
- `options.png`: a render of `lab.html` at 1120 px wide, all six options and the option A wordmark.
- `tab-icon-mint.png`: the tab icon the running app set after joining as mint, rendered at 128 px.

## In the app

- Brand red is `#E2543F`. `public/favicon.svg` is the red mark and is what a tab shows until the room admits the player.
- Once the room admits a player, their tab icon becomes the same mark in the colour the room admitted them with (`src/app/favicon.ts`, `admittedColour` and `useFavicon`). A returning player keeps the colour the room first gave them, so the icon shows that colour even if this tab picked another. A taken colour is refused, not reassigned: the player goes back to the join screen and the icon stays red.
- After any refusal (removed, replaced, room closed) the icon goes back to red.
- Every player gets the same silhouette; only the colour changes. The preset's eyes, door, trim and chimney position are not drawn, because they do not read at 16 px.
- The roof and door are the body colour mixed 42% toward ink (32% for brand red). This is tuned for a flat icon and is not the 3D character's `roofShade`, which multiplies the colour and goes muddy at this size.
- `src/app/favicon.test.ts` fails if `public/favicon.svg` drifts from `headIconSvg(BRAND_RED)`. Regenerate the file from that function rather than editing it by hand.
