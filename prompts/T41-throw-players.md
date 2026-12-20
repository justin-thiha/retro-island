/poteto-mode Build ticket T41 (Pick up and throw players) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t41-throw-players` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T41, `docs/open-decisions.md` D11 (with its amendment), then T39's toy code, `src/world/player/controller.ts` and `src/net/`.

Context. Stretch, after T39. Players can pick each other up and throw each other in any phase. Authority over a body never transfers: each client always simulates its own player.

Shape.

- Wire: client `grabPlayer { target }`, `throwPlayer { target, v }`, `release { target }`, `struggle {}`. The server forwards to the target and rejects when the target is in `typing` or `board` mode (clients report their input mode), already carried, already carrying, within 3 seconds of their last landing, or when T39's kill flag is off.
- The target's client enters `carried { by }`: its controller is suspended and it follows the carrier's hand from the snapshot each frame. Pressing Space five times within two seconds sends `struggle` and breaks free.
- Throw: the target's own client applies the impulse and simulates the flight through its controller until grounded, sending positions as normal. Landing in water uses the T20 respawn.
- A carrier disconnecting releases the target.

Verify. Live with two contexts: A grabs B; B's view follows A; A throws and B lands where both screens agree within 0.5 m; B breaks free by struggling; grabbing B while B is typing is refused; closing A's context mid-carry frees B.
