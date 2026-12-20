/poteto-mode Build ticket T40 (Pencils and pencil-gated writing at pillars) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t40-pencils` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T40, `docs/open-decisions.md` D5 (stepped counts) and D11 (with amendments), then T39's toy code and `src/world/stations/`.

Context. Stretch, after T39. Large pencils (about 1.2 m) are throwable toys, and holding one is what lets a player write a card at a pillar in the world. The board composer never needs a pencil.

Shape.

- Pencils are T39 holdables of kind `pencil`, homed in a cup at each of the three pillars. A cup always shows at least two pencils: when fewer are at home, the server spawns one. A pencil left at rest away from home for 60 seconds returns home.
- At a pillar, interact opens the composer only while holding a pencil; otherwise the prompt reads "Grab a pencil from the cup". While composing, the pencil animates a scribble. With T39's kill flag off, pillars do not require a pencil.
- Visible writing at a pillar is safe only because T36 made pending counts stepped; do not add anything that shows when a card was added.

Verify. Live with two contexts: interact at a pillar without a pencil is refused, with one opens the composer; the card lands; the cup refills; a thrown pencil returns home after the timeout; the board composer works with no pencil.
