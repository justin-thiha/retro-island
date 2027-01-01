# Retro formats

Backend: either.

The facilitator picks one of six formats in setup's first step (T82): went well, to improve, questions (the default), Start stop continue, 4Ls, Mad sad glad, Sailboat or Starfish. The room carries its format's three to five columns whole, and the gather board, the meadow's monoliths, the notes, the Miro copies and the report all follow them. The format is fixed once the gather starts or a card exists.

## Sub-features

- `setup` six buttons, each with its column names; a fresh room has classic pressed; a click applies at once.
- `setup-fits` Next can be reached at 1280 by 560 and at 390 by 844.
- `old-page` a join with no protocol field, as a page deployed before formats sends, is refused `outdated` by a Starfish room.
- `five-columns` a card goes into each column through its composer, and B's pending counts carry all five columns, counting A's cards only.
- `locked` `format/set` in gather is refused `wrong-phase`, whether or not anyone has written.
- `board` five columns share a row at 1280 px and stack at 390 px, with nothing past the gather panel's edge.
- `meadow` one monolith per column, in order, each given its name for the plaque: five, three and four. The painted text is judged on the screenshots. The change from three to four needs no reload.
- `notes` each card's line in the notes names its column, and the report names every column.
- `no-leaks` no page holds the other player's card text before the reveal, and no frame holds an author, a player id on a card or a token.

## How to get to it (user POV)

- Create a room, join, and press a format in **Purpose and icebreaker**. Later, open More in the command bar and press Edit setup, until the gather starts.
- Walk to the meadow to see the monoliths, or press Tab for the board.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because the old page is a raw socket to the room server's own port.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs formats --gpu`. A (Ana, coral) creates a room and keeps setup open, B (Ben, sky) joins as a player, and C (Cyd, mint) facilitates a second room.
- **Setup.** A clicks `[data-setup-format="starfish"]` (`a-setup-starfish.png`, `a-setup-short.png`, `a-setup-phone.png`).
- **Gather.** A writes in the first, third and fifth columns and B in the other two (`b-board-pending.png`). A reveals (`b-board-starfish.png`, `b-board-phone.png`).
- **Meadow.** B reloads with `?study=meadow-approach` and `?study=meadow` (`meadow-starfish-approach.png`, `meadow-starfish.png`). `window.__world().monoliths` gives the stones and labels drawn. Compare with `art/island/stations/meadow-5.png`.
- **Finish.** A finishes with nothing grouped (`notes.md`, `a-report-starfish.png`, `a-report-phone.png`).
- **Second room.** C's meadow with three stones, then Sailboat's four (`meadow-classic-approach.png`, `meadow-sailboat-approach.png`, `meadow-sailboat.png`). Compare with `meadow.png` and `meadow-4.png`.
- **Evidence.** `frames-a.json` to `frames-c.json`, `result.json` and the screenshots.

## Gotchas

- A player's pending counts leave out their own cards, and move only every 30 seconds or at a reveal.
- The board's headings are each column's question. The labels are on the plaques, the notes and the report.
- The beacon stands in front of the middle stone during gather. The labels draw after it, or it washes that one out.
