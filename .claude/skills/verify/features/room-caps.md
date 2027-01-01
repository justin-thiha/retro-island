# Room caps on cards, themes and actions

Backend: either.

One room holds at most 30 cards from each writer, 40 themes and 40 actions (issue 12). The caps keep the largest possible view under the 1 MiB frame limit. A refusal says why and gives the typed text back, and removing something always makes room. Cards are counted for each writer, face down and revealed together, so a refusal says nothing about anyone else's pending cards (D5).

## Sub-features

- `cards` card 31 is refused with "One person can have at most 30 cards here, and you have reached that.", the text returns to the composer, and it is taken after a delete. B holding 30 face-down cards does not lower A's cap.
- `reveal` 60 cards at the cap reveal in one batch.
- `themes` theme 41 is refused with its reason, and taken after a merge.
- `actions` action 41 is refused with its reason, the text returns to the field, and it is taken after a remove.
- `no-leaks` the cards refusal is the bare code, and no frame to A holds one of B's cards before the reveal.

## How to get to it (user POV)

- In Gather reflections, add 30 cards, then one more.

## Driving it with verify.mjs

Run `node .claude/skills/verify/scripts/verify.mjs room-caps`. A facilitates, B plays. The rooms are filled through `window.__retro.dispatch`; the refused card and action are typed on A's board and the refused theme is made by picking a card up and then New theme, because the dev hook skips the refusal line. No `--url` mode. Evidence: `a-cards-refused.png`, `a-themes-refused.png`, `a-actions-refused.png`, `frames-a.json`, `frames-b.json` and `result.json`.

The numbers mirror `LIMITS` in `src/retro/rules.ts`. `src/retro/caps.test.ts` proves the frame size and that a room saved over a cap still loads.
