/poteto-mode Build ticket T121 (A facilitator claim never takes a held role) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One reducer rule changes and one event is added; the wire already carries a proven token flag.
Branch: `t121-facilitator-claim` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T121 and T65, `docs/open-decisions.md` D3 (amended 31 December 2026), then `src/retro/rules.ts` (`facilitator/claim`, `facilitator/handover`), `src/net/room.ts` (the claim on every socket open, `claimRejected`), `server/core.ts` (how a claim is authenticated), `src/app/App.tsx` (`RoomStatusBadge`) and the `facilitator-dock` and `lifecycle` verify features.

Context. The client re-sends the claim on every open and the rule hands over unconditionally, so a reconnect after a handover silently takes the role back. Found in `docs/audits/critical-review-2026-12-31.md`, failure 2.

Data shape. `facilitator/claim` becomes a no-op when a present player other than the claimant holds the role. New room event `facilitator/reclaim` with the same payload, originated by the server only after the token check, always takes the role. The view gains `you.holdsToken: boolean` so the HUD can offer the chip; the previous holder learns from the next view that `facilitator` changed.

Files. `src/retro/rules.ts`, `types.ts`, `reduce.test.ts`; `server/core.ts` and `facilitator.test.ts`; `src/net/protocol.ts` for the reclaim frame; `src/net/room.ts`; a HUD chip beside the phase strip (the command bar from T64).

Verify. `npm test`: handover, then a claim from the old facilitator changes nothing; reclaim does. Then two browsers:

    node .claude/skills/verify/scripts/verify.mjs lifecycle

Traps. The claim must still work on the very first open, when nobody holds the role. A removed player's token must be refused by both events.
