/poteto-mode Build ticket T27 (Reflections: add, edit and reveal cards) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t27-reflections` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T27, `docs/open-decisions.md` D5 and D10, then `src/retro/` and `src/board/`. For copy and colours, `reference/src/main.js` `TYPES` and `openComposer`.

Context. This is the phase where candour is decided. The D5 amendment lets the facilitator reveal authors later (T36), so the copy must say so plainly: people should write knowing it can happen.

Shape. The `gather` panel in `src/board/phases/gather/` shows three columns. Your own cards show text with edit and delete. Everyone else's pending cards show as a count of face-down tiles per column, because the view holds only counts. Your own cards added after a reveal show "Waiting for the next reveal". A composer adds a card with a 140 character limit and Enter to drop. Reveal itself is T07's dock control; this ticket only makes sure the gather panel reflects each batch.

If the reducer is missing a rule you need, add it to `src/retro/` with a test. Never in a component.

Copy. The composer says "Lands face down. Text is revealed to everyone later, and the facilitator may choose to show who wrote each card." Do not promise permanent anonymity. Other players' face-down counts update in steps (T36), not live; render whatever the view holds.

Verify. Live with three contexts: each adds cards; each sees only their own text. Edit and delete work on your own card and the controls do not exist on others'. Reveal shows all text in shuffled order, no names until T36's action. A card added after the first reveal stays face down for others until the second batch. The project playbook's frame capture applies.
