/poteto-mode Build ticket T39 (Grab, carry, place and throw) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. It adds wire messages and arbitration in the room server.
Branch: `t39-grab` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T39 and gate S, `docs/open-decisions.md` D11 (with its amendment) and D12, then `src/net/protocol.ts`, `server/`, `src/world/aim.ts`, `src/world/stations/` and `src/world/ground/`.

Context. Stretch. Start only once G2 is green, and stop at G3. Holdables are toys: they never change retro state except by sending the reducer events that already exist (`crystal/place`, `vote/cast`). No shared physics (D11 amendment).

Shape. A sketch for architect to attack:

- `Holdable = { id; kind: 'pencil' | 'card'; home: Vec3; state }`, where `state` is `{ at: 'rest'; pos; rot } | { at: 'held'; by: PlayerId } | { at: 'flying'; from; v; t0; by } | { at: 'socket'; socket: SocketId }`. Toy state lives in the room server beside, not inside, `RetroState`.
- Wire: client `grab { id }`, `drop { id, pos }`, `throw { id, from, v }`, `rest { id, pos }`; server `toys { version, changed: Holdable[] }` sent only on change. Held objects add no traffic: each client parents them to the holder's hand from the 10 Hz snapshot.
- Arbitration in the server: first grab wins, a held object cannot be grabbed, one held object per player.
- Throws: every client simulates the same arc from `from`, `v` and `t0` with gravity against `Ground.heightAt`. The thrower's client sends `rest` with where it landed. Anything that lands in water returns home.
- Sockets: the crystal (cards, sending `crystal/place`) and each card's home tower. Dropping a card anywhere else returns it home.
- Kill flag: a dock toggle in toy state. Turning it off drops every held object home and rejects grabs.
- Keys: G grabs what the aim points at, G again drops, left click throws.

Out of scope. Pencils at pillars (T40), players (T41), pebbles (T42).

Verify. Live with two contexts: A grabs a toy and B sees it in A's hand; A throws and both clients' landing points agree within 0.5 m; B's grab of a held toy is rejected; A carries a card to the crystal and it projects (T37's event); the kill flag drops everything. Log the added message rate against D12's budget.
