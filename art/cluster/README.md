# Cluster board hand-off

How the "Cluster and clarify" board screen looks. It is a lagoon: revealed cards lie loose on a beach, each theme is an islet with its name on an editable sign, and a strip tells you what to do next. A player picks up a card, then picks a theme.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/cluster/lab.html`. The maintainer approved it on 20 December 2026.

## Source of truth

The look of the scene: the lagoon with its islets and New theme islet, the sign with its card count, the three islet shapes, the card with its column tag and buttons, the beach pane and the open-islet pane, the strip's three states (hint, holding a card, private notice), and the pick-up flow's keys (1 to 9, N, B and Escape). Islet size stops growing at five cards. Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- The control row under the scene (Teammate moves a card, Teammate starts a theme, Someone asks about your card, Reveal authors, Sort the rest, Nothing sorted yet, Reset, Reduced motion).
- The invented theme names, cards and crew, the fixed `by` mix and the `Math.random` choices. The product reads `view.themes` and `view.cards`.
- The lab's own copy of the rules (`apply`, `dropEvent`, `defaultName`). The product uses the real `dropEvent` in `src/board/phases/cluster/cluster.ts`, whose events are the reducer's.
- Hard-coded colours and Google Fonts. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts`, and column colours from `COLUMN_INFO`.

## Where the ticket differs from the lab

- The lab shows the private clarify notice in its strip. The product keeps the notice where it is today, in the HUD (`Nudges`), with today's words, so the board shows one.
- The lab has no Move to menu. The product replaces it with the pick-up route and updates the `cluster` verify feature's keyboard, solo and race steps.
- The lab binds keys 1 to 9 and says nothing about more themes. In the product, themes after the ninth have no key and stay reachable by click and Tab.
- A teammate's move in the lab is a button. In the product it must never drop a held card, take focus or scroll, disturb a half-typed name, or say who moved it.
