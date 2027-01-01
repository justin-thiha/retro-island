# Report hand-off

How the finished retro's report looks. It is a walk up the island: each section sits on the ground of its station, and a trail of stones joins them from the campfire to the summit.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/report/lab.html`, or add `?empty` for a retro with nothing in it. It shows the file the facilitator downloads, built by `src/report/`, so the lab and the product cannot differ.
- `sample.ts`: the invented notes the lab and the tests use.
- `render.mjs`: rebuilds the renders below. Run `node art/report/render.mjs`.
- `report.png`, `report-board.png`, `report-phone.png`, `report-empty.png`: the report at 1200, 760 and 390 px, and empty.

## What each drawing means

| Drawing | Says |
|---|---|
| Cairn at the campfire | One stone per person who logged that mood |
| Monolith | How many cards that column got, carved on it |
| White pebble | One vote |
| Banded card block on a rock | One card, banded in its column's colour |
| Numbered trail stone | The order topics were discussed |
| Flag | One action |
| Notched teal flag | One experiment |
| Stone lantern | One insight |

Every drawing has its words or number beside it, so colour never carries meaning alone.

Colours come from `art/island/look.json` through `src/world/look/palette.ts`. Change a role there and the report follows. Mood colours and the column label text come from the board (`src/board/moods.ts`, `src/board/phases.ts`), so both views match. Stones are drawn by `src/report/stones.ts`: a lit top, one shaded side and an ink outline, like the game's two-step toon ramp.
