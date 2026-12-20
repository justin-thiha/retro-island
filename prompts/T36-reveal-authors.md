/poteto-mode Build ticket T36 (Initials and the reveal-authors action) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. It changes the projection, the security boundary both the browser and the room server run.
Branch: `t36-reveal-authors` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T36 and T27, `docs/open-decisions.md` D5 with both 7 October amendments, then `src/retro/` (`types.ts`, `rules.ts`, `project.ts` and their tests), `server/`, the join screen, and `.agents/playbooks/retro-ticket.md`.

Context. D5 was amended after T02 merged. Text reveal stays exactly as T02 built it: batches, fresh IDs, shuffled order, `authorship` never projected. This ticket adds a second, separate and optional facilitator action that attributes every revealed card, and makes the pending counts stepped instead of live. It reverses part of what T02's tests assert, so change those assertions deliberately rather than deleting them: everything T02 proves must still hold until the action runs.

Shape. A sketch for architect to attack:

- `Player` gains `initials: string`: 2 or 3 letters or digits, uppercased, validated in the reducer. `player/join` carries it. Duplicates are allowed; colour is unique per room (T08), so colour is what tells two "JM"s apart.
- `RetroState` gains `authorsRevealed: boolean`, a one-way latch. A new facilitator event `authors/reveal: {}` is accepted only once at least one batch exists, from then on in any phase. `phase/back` never clears it.
- `project`: while the latch is off, nothing changes. Once on, every revealed card in the view, including later batches, carries `author: { initials: string; colour: string }` resolved from `authorship`. Never a `PlayerId`.
- Stepped counts: `pending` per column comes from a snapshot in state, refreshed by each reveal and by a `room/tick` event the server sends every 30 seconds, not from live drafts. Time stays an input (`ctx.now`). The viewer's own `myCards` stays live.
- Dock (T07's registry): "Reveal authors", shown after the first batch, with a confirmation that it cannot be undone and that everyone will see initials and colours on every revealed card.
- Join screen: an initials field, prefilled from the name and editable.
- Board and world: revealed cards gain a label plate with the initials in the author's colour, with dark or light text chosen by the colour's luminance.
- The project playbook's frame-capture rule changes in this ticket: "no card object carrying any field that holds a player ID" stays true always, because the author is initials and colour; add "no author field at all before `authors/reveal`".

Tests. Keep T02's absence assertions and scope them to before the latch. Add: after the latch every revealed card carries an author and none carries a player ID; `authors/reveal` before the first batch, or from a non-facilitator, is rejected; `phase/back` leaves the latch on; drafts added between ticks leave other players' `pending` unchanged until the next tick or reveal.

Verify. Live with three contexts on `npm run dev:all`: capture frames before and after the action and assert the rule above. Screenshot the plates on the board and on the cubes, including two players with the same initials.

Traps. Do not send `PlayerId` as the author, even though it would be convenient for colour lookups. A late joiner after the latch must receive authors on the first view.
