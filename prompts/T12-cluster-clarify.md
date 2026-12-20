/poteto-mode Build ticket T12 (Cluster on the board, clarify by private ping) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t12-cluster` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T12, `docs/open-decisions.md` D5 and D11, then `src/retro/` and `server/`.

Shape.

- The `cluster` panel shows revealed cards and themes. Dragging a card onto a card creates a theme holding both; onto a theme adds it; onto the empty area removes it from its theme. Themes can be renamed and merged. Every gesture has a keyboard path: a "Move to" menu on each card.
- Use native drag events. No drag library.
- Events apply in server arrival order, so two people dragging the same card end in the state of the later event, and both see it.
- Clarify: any player can press "Ask to clarify" on a card. The server sends a `nudge { cardId }` message only to the author's connections. The author sees a gentle prompt naming the card text. Nobody else is told who received it, and the asker is not named to the author.
- The nudge is a direct server message, not part of the projected view, so it never leaks through state.

Verify. Live with three contexts: build two themes, rename, merge, drag out. Two contexts move the same card at once and both end on one result. A clarify ping reaches only the author, confirmed by frame capture on the other two contexts.
