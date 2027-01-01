# Gather board hand-off

How the "Gather reflections" board screen looks. It is a meadow of monoliths: one standing stone per column with its question on top, an always-ready composer, a core of identical blocks for other players' pending cards, and the revealed cards below. At the reveal every block goes blank and flips.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/gather/lab.html`. The maintainer approved it on 20 December 2026. It is tuned for three columns only.

## Source of truth

The look of the scene: the sign and crystal sign across the top, the monolith, its foot and header, the larger composer, the blocks and their count line ("n blocks from others"), your own face-down card with its "Only you see this" label, the card face, the phone layout with its jump buttons, and the reveal as a blank-then-flip with the lab's breathing glow. The timing of the flip is `art/motion/motion.json`, which wins over the lab where they differ. Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- The control row under the scene (Teammate adds a card, Skip to the 30 s update, Reveal, Reveal authors, Fill to 40 cards, See a teammate's screen, Reset, Reduced motion) and the note line with its countdown. The product's reveal is the command bar's, and counts step on the server's schedule (`LIMITS.pendingStepMs`).
- The simulated room: the `R` state, `project()`, the invented crew, initials and colours, and the card pool. The product reads the player's view, and author plates come from the view after reveal-authors.
- The `Math.random` shuffle at the reveal. The product flips in the order the server sent.
- The reveal rule message ("needs at least three cards from two people"). The server enforces it and the command bar says it.
- Hard-coded colours, Google Fonts and the `LIMIT` constant. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts` and `COLUMN_INFO`, and the limit from `LIMITS.cardText`.

## Where the ticket differs from the lab

- The lab puts the newest batch on top. The product keeps today's order: revealed cards in view order, then your own pending cards, then the blocks.
- The lab loses an open edit when a reveal lands, with only a note in the live region. The product keeps the typed text available to copy or add as a new card, because the revealed card is locked.
- The lab fixes three columns. The product takes its columns from a list so T82's three to five need no redesign.
- If tall cards overlap during the landing wobble, the fix is a lower wobble in `art/motion/lab.html` and `art/motion/motion.json`, never in code.
