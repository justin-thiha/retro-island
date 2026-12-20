/poteto-mode Build ticket T13 (Hidden-tally voting and timeboxed topics) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t13-voting` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T13, `docs/open-decisions.md` D5, then `src/retro/`. For behaviour, `reference/src/main.js` `vote`.

Shape.

- The `vote` panel shows each theme with a pebble counter for your own votes only, three pebbles in total, take-back allowed until close.
- The dock's `vote` section shows how many players have spent all pebbles (a count, not names), a close-voting button, then the ranked themes.
- Cut-off: the top three themes by votes are discussed. Tie rule, shown on screen next to the ranking: if themes tie for third place and including all of them makes five or fewer topics, include them all; otherwise the facilitator picks among the tied themes. Encode the rule in the reducer with tests, not in the component.
- In the world, aim at a theme tower (T34's aim; T28's station radius if T34 has not merged) and press E to cast a pebble or Q to take one back. You see only your own pebbles on towers until voting closes; at close, every tower's stack drops in at once (T28 renders it).
- Topics: the facilitator starts each topic with a default 6 minute timebox, can extend by 2 minutes, and ends it. The current topic is pinned at the top of the board with its countdown. T28 shows it in the world.

Verify. Unit: tallies are absent from every projection before close; the tie rule's two branches. Live: three contexts vote, take back and re-vote; frame capture shows no tallies before close; after close the ranking matches.
