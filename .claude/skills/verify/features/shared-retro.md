# Shared retro with server-held secrets

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Three people join one room. The room server holds the retro and sends each of them only their own view. Cards a player writes reach nobody else as text or as objects until the facilitator reveals them; other players see only a count per column. After a reveal everyone sees the text, under fresh ids, with nothing that links a card to its author. Two players voting at the same instant end in the same state everywhere, and nobody can place a fourth pebble.

## Sub-features

- `facilitator-link` the player who opens the room's facilitator link is the facilitator; B and C, on the player link, are not.
- `pending-counts` before reveal, another player's drafts reach you only as `pending` counts per column.
- `reveal-batch` the facilitator's reveal sends every draft as a public card with a fresh id and no player-linked field.
- `out-of-phase` an event outside its phases comes back as a `reject` frame with reason `wrong-phase` and the phases it opens in.
- `concurrent-votes` six simultaneous casts from two players converge: three pebbles each, a fourth refused with `pebbles-spent`, the same tally everywhere.

## How to get to it (user POV)

- Open the app with no room in the address and copy the facilitator link from the join screen. Open that link in one browser and the player link in two more, and join in each.
- Phase panels do not exist yet (out of scope for T06), so the harness sends retro events through the dev-only `window.__retro.dispatch(event)`, which goes over the same socket and protocol a panel will use.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because the dev hook exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs shared-retro`. It opens three browser contexts, A, B and C. A's context first opens the app with an empty hash in a throwaway tab, reads the facilitator link and the player link off the join screen, and closes that tab.
- **Record.** Every WebSocket frame each context sends and receives is kept with its raw text.
- **Join.** A opens the facilitator link (the address bar must switch to the player link) and joins as `Ana` in coral, then B as `Ben` in sky and C as `Cyd` in mint through the player link. A must become the facilitator and B and C must not.
- **Gather.** A advances twice to `gather`. A adds two cards (well, improve), B one (well), C one (ask). The script waits up to one 30 second count step until B and C each count three pending cards and reads A's two draft ids from A's own view.
- **Before reveal.** In every frame B and C received so far: none holds A's card text or A's draft ids, no view holds a card object in `cards`, `myCards` holds only the receiver's own text, and the pending counts are exactly B `{well 1, improve 1, ask 1}` and C `{well 2, improve 1, ask 0}`.
- **Reveal.** A sends `cards/reveal` with `force: false` (four cards from three authors meets the batch rule). B and C must then show both of A's texts. Every card entry (`cards` and `myCards`) in every view frame of all three contexts is searched for every player id, and none may contain one. A's revealed card ids must differ from its draft ids.
- **Out of phase.** B sends `vote/cast` in `gather`. The dispatch must resolve `wrong-phase`, and B must receive a `reject` frame with that event's id, reason `wrong-phase` and `opensIn` holding `vote`.
- **Vote.** A advances to `cluster`, creates one theme from two revealed cards, and advances to `vote`. B and C each fire three `vote/cast` at once (one `Promise.all` per page, both pages together). All six must be accepted, a fourth cast from each must resolve `pebbles-spent`, the three final views must agree on phase, themes, votes kind, cards, players and facilitator, and B and C must each have three pebbles placed and none left. A closes voting and all three must see a tally of exactly 6.
- **Evidence.** `frames-a.json`, `frames-b.json` and `frames-c.json` hold every frame per context; `result.json` holds the ids, the before-reveal counts, the checked card entries, the reject reason and the tallies; `b-after.png` is B's screen at the end.

## Gotchas

- A dispatch resolves on its ack, and the server sends views before the ack on the same socket, so after `await dispatch` the page's own view is current. Frames recorded by Playwright can trail by a few milliseconds, so the script waits on views rather than counting frames.
- Pending counts are live until T36, so a frame reaches B when A writes a card. This feature asserts counts only, not timing.
