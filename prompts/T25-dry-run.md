/poteto-mode Build ticket T25 (Monday dry run) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t25-rehearsal` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T25, T29 and T30 and the gates, `docs/open-decisions.md` D1, D2, D3 and D5 (with their 7 October amendments), then `scripts/bots.mjs` if T22 shipped it.

I authorise for this run only: creating a second Worker environment, `rehearsal`, with its own Durable Objects and a `TIME_SCALE` binding, and deploying it. Production stays untouched.

Context. Three parts. You build an automated rehearsal and a runbook. Then I run the human dry run on Monday evening with Tuesday's facilitator and at least three people on work laptops, and you record the go or no-go.

Part 1, automated rehearsal. `scripts/rehearse.mjs` runs the whole hour against a preview deployment with the timer sped up 60 times through the `TIME_SCALE` binding, which only the `rehearsal` environment sets. It drives a facilitator and three players in Playwright plus eight bots (reuse or create `scripts/bots.mjs`). It walks every phase on the board and in the world, forces one player to refresh mid-gather, kills the facilitator's context and reclaims the role through the secret link, captures every player's WebSocket frames and asserts no hidden text before reveal and no author field before the facilitator's reveal-authors action (T36), runs reveal-authors, finishes the retro (T38) and asserts only the facilitator received a download, and ends by closing the room and confirming it is gone. It exits non-zero on any failure and prints a one-line summary per phase.

Part 2, runbook. `docs/runbook.md` for Tuesday, written for the facilitator and for me:

- Before: production URL, create the room, where the facilitator link goes (to the facilitator only), the deploy freeze from D2, the fallback board link ready.
- During: what to do if a player cannot connect (board mode, then the fallback), if the facilitator drops (reopen the link, or I reclaim with the backup), if the room breaks (switch to the fallback board and keep going).
- After: the facilitator downloads the notes from the summit (T38), close the room, confirm the wipe. Confirm T29's written line covers keeping the notes before the facilitator downloads them.
- One fallback trigger stated as a rule, for example "if more than two people cannot connect by minute 5, switch".

Part 3, after I report back from the human dry run: record each problem as a row in `docs/build-log/T25.tsv`, fix only what blocks Tuesday, and write GO or NO-GO with the reason as the last row.

Verify. A green `rehearse.mjs` run with its summary in the log, and the runbook reviewed by me.
