# Vote board hand-off

How the "Vote and discuss" board screen looks. It is a wall: a plinth per theme in front of one wall that hides every total while voting is open, with your pebble hand and the room count in a tray. When voting closes the wall breaks once, identical pebbles stack by theme in ranked order, and the running topic takes the stage.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/vote/lab.html`. The maintainer approved it on 20 December 2026. It runs 3 to 10 themes and 3 pebbles.

## Source of truth

The look of the scene: the ridge and the wall with its break pieces, the plinth with its "?" zone and "yours" badge, the pebble art, the hand in the tray, the room count with its brazier, the ranked stacks with their tallies, ranks and standing labels, the tie rule and picks lines, and the topic stage with its cards by column. The wall's break follows D22: a short freeze, pieces fly and shrink away, and the stacks drop in together, with no shake. Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- Both control rows under the scene (Teammate drops a pebble, Everyone else votes, Close voting, Close with a tie, Start next topic, End topic, Skip 2 minutes, Reset, Themes, Most on one theme, I am the facilitator, Reduced motion) and the lab note.
- The "Start topic", "Pick this" and "Start again" buttons on the plinths. Facilitator controls stay where today's product has them, in the command bar and console.
- The pretend server: the crew of 12, the 3 pebbles, the 3 topics, the weights, its own `agenda` and `standing`. The product reads `view.rules`, `view.votes` and `view.topic`.
- The invented themes and cards, hard-coded colours and Google Fonts. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts`.

## Where the ticket differs from the lab

- The lab's topic stage has its own clock. The product keeps the pinned `TopicBanner` as the one timer, and the facilitator's stays on the command bar.
- The lab's hand has 3 slots and its tie rule says "three". The product reads `view.rules` (1 to 10 pebbles) and `tieRule(view.rules)`.
- The lab is long at 390 px with ten themes. The product gives phones a compact list with the pebble hand always visible.
- `votes.spent` counts people who have dropped all their pebbles, not pebbles dropped, and the copy says so.
- T92 and T85 may add "More themes" and topic notes. The layout leaves room; nothing is built for them here.
