/poteto-mode Build ticket T42 (Hand-placed pebbles) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t42-hand-pebbles` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T42 and T13, `docs/open-decisions.md` D5, then T39's toy code and the T13 voting interaction.

Context. Stretch, after T13 and T39. A second way to vote: take a pebble from your pouch and place it on a theme tower by hand.

Shape. Pebbles in hand are local only: nobody else sees them, because a pebble carried toward a tower would reveal your vote before tallies close. They are not T39 network holdables. G with no target takes a pebble from your pouch while you have pebbles left; dropping it on a tower's socket sends `vote/cast`; grabbing one of your own pebbles from a tower sends `vote/take` and puts it in your hand; dropping it anywhere else returns it to the pouch.

Verify. Live with two contexts: A casts by hand and B's frames show nothing until voting closes; A takes a pebble back; tallies after close match the board.
