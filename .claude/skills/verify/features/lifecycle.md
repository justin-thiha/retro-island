# Join, reconnect and room lifecycle

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A player who refreshes, drops off or comes back after the room server restarts lands in the current phase as the same character, with their cards and pebbles, at the current stop. The room lives in Durable Object storage until the facilitator closes it or its time to live runs out, whichever comes first; then every client sees the closed screen, the link stops working and the room's storage is empty. The room holds at most 16 players, and each colour belongs to one player.

## Sub-features

- `refresh` a reload in `gather` returns the same player ID with its cards, spawns at the current stop, skips the join screen and leaves the roster unchanged; a reload in `vote` keeps the pebbles placed.
- `restart` stopping and restarting `wrangler dev` on the same ports and persist directory, which stands in for an eviction or a deploy, restores the retro; the open pages reconnect as the same players.
- `ttl` with `ROOM_TTL_MS` at 60 seconds, the alarm closes the room for everyone and leaves no row in its storage.
- `close` the command bar's Close room closes the room for every client, forgets the stored identity and facilitator token, and leaves no row in storage; reopening either link reaches the closed screen at once, with no form and no join sent (T66), and its "start a new one" link opens the app with no room.
- `room-full` a 17th join is refused with a clear message.
- `colour-taken` a taken colour returns the joiner to the join screen with that swatch disabled and the free colours offered, in palette order. A form opened after the colour went marks it taken before Join (T66).
- `no-leaks` no frame received by any page or raw socket holds a player token, a facilitator token or its SHA-256, an author field, a card carrying a player ID, another player's card text outside a view that lists it as revealed, or a mood value other than the viewer's own.

## How to get to it (user POV)

- Refresh: reload a joined tab. Restart: stop and start `npm run dev:all`, keeping the tab open.
- Close: the facilitator opens More in the command bar, presses Close room…, then Close room in the confirm.
- TTL: `ROOM_TTL_MS=60000 npm run dev:all`, create a room, join, wait a minute.
- Full room and taken colour: join a room that already has 16 players, or pick a colour someone holds.

## Driving it with verify.mjs

Preconditions: `sqlite3` on the PATH (macOS ships it). There is no `--url` mode: the feature restarts the stack it launched and reads its storage under `.wrangler/state`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs lifecycle`. Browser contexts open as the steps need them.
- **Refresh.** A creates the room, opens the facilitator link and joins as `Ana` in coral; B joins as `Ben` in sky. In `context` A logs mood 1 and B mood 3. A advances to `gather`; B adds two cards, A one. B reloads. B's `window.__room.you()` must be the old ID, B's view must hold both its cards, the first `welcome` after the reload must carry the meadow's centre as `spawn`, B's body must stand inside the meadow's radius, B's view must still carry mood 3 as its own and none of A's unrevealed card, the join screen must not show, and A's roster must hold the same two IDs. A reveals with force, makes a theme, advances to `vote`; B casts two pebbles and reloads; B must still have two placed and one left. `b-after-refresh.png`.
- **Restart.** The script finds the room's SQLite file under `.wrangler/state/v3/do/retro-island-room-RetroRoom/` (the one whose `room` record contains B's ID) and counts its `_cf_KV` rows, which must be at least 1. It stops the whole stack and starts it again on the same two ports. The open pages reload or reconnect on their own; B must come back as the same ID in `vote` with all three cards and its two pebbles, A as facilitator with the command bar. `b-after-restart.png`.
- **Close.** A clicks `[data-command="closeRoom"]` in the drawer and yes on `[data-confirm="closeRoom"]`. A and B must show `[data-closed-screen]`, their `retro-island:player:<room>` and `retro-island:fac:<room>` keys must be gone, and the room's `_cf_KV` must hold 0 rows. `Dee`, whose form was open before the close, joins: she must receive `refused` `room-closed` and see the closed screen, with no canvas. Fresh contexts then open the player link and the facilitator link: each must reach the closed screen without a form ever showing or a `join` sent. Storage must still hold 0 rows. `a-closed.png`, `d-closed.png`, `e-closed.png`.
- **Room full.** A new room. The script opens 16 raw node WebSockets, each joining with its own token, initials and palette colour, and waits for 16 `welcome` frames. A browser joins as `Late` in coral: it must receive `refused` `room-full` and show `This room is full. All 16 places are taken.` on the join screen. `late-room-full.png`.
- **Colour taken.** A new room. `Gus` has the join form open when `Fay` joins in coral. `Hal` opens the form next: coral, and only coral, must be disabled with the title "Taken" (`hal-taken-before-join.png`). `Gus` then picks coral. Gus must receive `refused` `colour-taken` whose `free` is the other 15 colours in palette order, land back on the join screen with `That colour was just taken.` and the coral radio disabled, and then join in sky. `gus-colour-taken.png`.
- **TTL.** The script relaunches the stack with `ROOM_TTL_MS=60000`, creates a room and joins `Tia`. Storage must hold the record; Tia must reach the closed screen no sooner than 59 seconds after the room was created; afterwards the room's `_cf_KV` must hold 0 rows, also after a fresh context opens the link again and reaches the closed screen at once. `ttl-closed.png`.
- **Frames.** Every frame each page and each raw socket received is searched with every player token read from localStorage, every raw socket's token, every facilitator token and its SHA-256, and every player ID seen. Each page's frames are also searched for the other players' card texts, which may appear only in a view whose `cards` lists them as revealed, and every view's `mood` must carry only `kind`, `logged` or `histogram`, and `mine`, with `mine` null or the mood that page logged. `frameChecks` in `result.json` counts the frames, card entries and card-text hits checked per page.
- **Evidence.** `result.json` (row counts, IDs, refusal frames, reconnect and close timings), `frames-<page>.json` per page, and the screenshots above. Written even when a step fails.

- **Node host.** `ROOM_HOST_KIND=node` runs the same feature against the Node room server (T72). `dev-all.mjs` gives it the file store `.wrangler/node-rooms`, which outlives the restart; the in-memory store loses every room on restart by design (D19), so this feature cannot pass on it. The room's storage is then one JSON file, and the row counts read 1 while it exists and 0 once it is gone.

## Gotchas

- A room never claimed through its facilitator link has no player for the link to resume, so a fresh browser opening it joins as a new player. Resuming a player through the link is `reclaim.md`.
- An unknown room and a closed one look the same: the closed screen. The app asks the room with a `GET` before it shows the form (T66); the answer holds only `open` and the `taken` colours. If that check fails or takes over four seconds the form shows anyway, and the refusal after Join still ends on the closed screen.
- The record does not name its room, so the SQLite file is found by a player ID, which belongs to exactly one room. `deleteAll` drops the `_cf_KV` table, which the count reads as 0.
- During the restart the pages log refused connections and Vite's reconnect; those console errors are ignored by pattern, and their count is `ignoredConsoleErrors` in `result.json`. Any other console error fails the run.
- Vite reloads the open pages when its server comes back, so the restart step also exercises the stored identity, not just partysocket's reconnect.
- `wrangler dev` can open sockets slowly under load (T06 and T07 logged it). The raw sockets join one at a time with a 20 second limit each; rerun once before blaming the code.
