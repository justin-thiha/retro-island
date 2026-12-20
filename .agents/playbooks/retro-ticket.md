---
extends: feature
when: Building one Retro Island ticket from a prompt in prompts/.
---

# Retro Island ticket

One prompt in `prompts/` is one ticket in `tickets.md`. The ticket's acceptance criteria are the done condition. `docs/open-decisions.md` is settled: do not reopen a decision, and stop and report if the work proves one wrong.

Each ticket has its own log, `docs/build-log/<ticket id>.tsv`, in the show-me-your-work format with the ticket ID as the phase. Its decision cell for timing rows is exactly `start`, `pause` or `done`, because `scripts/timings.mjs` pairs them. One file per ticket means parallel branches never conflict over the log. Do not edit the status column in `tickets.md`; a merged `done` row is what marks a ticket done.

- **Before** "Trace the affected subsystem." Check the run is allowed. Every blocker under the ticket's **Blocked by** in `tickets.md` has a `done` row in its log file on `main`. Then check the Release 2 gates table: until R1 holds, only T74, T81, T56 and T55 may merge; until R2 holds, T64 and the tickets it blocks do not start. Release 1's dated gates are history and stop nothing. If a check fails, log why and report. Otherwise append a `start` row.
- **Replace** "`architect` for the shape." Run `architect` only when the prompt says `Architect: yes`. Those tickets set a contract that crosses the browser and room-server boundary. For every other ticket, write the data shape the prompt names into the todolist and build against it. The deadline pays for one design panel per contract, not per component.
- **After** "Verify on the matching surface." Verify against a local stack: `npm run dev:all` (from T05) starts Vite and `wrangler dev` with local Durable Objects on ports derived from the worktree, so parallel lanes never share a server. Drive it through the project `verify` skill at `.claude/skills/verify/` once T26 has created it. Deploy only when the prompt authorises it. A ticket that changes what the room server sends also captures every WebSocket frame each test browser receives and asserts three things: no other player's card text before that card's reveal batch, no card object carrying any field that holds a player ID, no author field on any card before the facilitator's reveal-authors action (T36, D5 amendment), and no mood value for an individual. Record each evidence path in a log row.
- **Replace** "Run **Opening a PR**." Finish and land the ticket yourself. Follow the repo rules in `CLAUDE.md`: no co-author or session trailers, no long dashes, and no company-specific names. The pre-commit hook enforces the last rule against the git-ignored `.forbidden-terms` list (copy it into a new worktree); never bypass it with `--no-verify`. A Sonnet subagent writes the commit messages and the PR description from your summary of the change and its evidence; you run the git and PR commands. Push the branch, open the PR, and merge it once the merge bar below is met. From T05 on, merging a change under `server/`, `src/net/protocol.ts`, `wrangler.jsonc` or the package files deploys the production Worker, so after such a merge watch the `Deploy room server` run and fix forward or revert if it fails. The Vercel site deploys only when someone runs `npx vercel deploy --prod`, because Git deployments are off; run it only when the prompt authorises a deploy.

  **Merge bar.** Merge only when all of these hold, each with an evidence path in a log row:
  1. Every acceptance criterion in `tickets.md` for the ticket is met and shown.
  2. `npm run typecheck`, `npm test` and `npm run build` pass on the branch rebased onto current `origin/main`.
  3. The `verify` skill passes on the matching surface against the local stack, including the WebSocket frame assertions when the room server's output changes.
  4. An adversarial review on Claude models (pstack `interrogate` or `thermos`) leaves no unresolved blocker.
  5. The PR diff holds only this ticket's change.

  **Hand back instead of merging** when a decision in `docs/open-decisions.md` would have to change, a D5 privacy assertion fails or cannot be tested, the change alters a look the `art/` hand-off fixes and needs a human eye, or any bar item cannot be met. Leave the PR open, append a `pause` row and report why.

  Before handing back, append a `done` row whose result cell reads `elapsed <minutes>m, interventions <count>`, where interventions counts the times you stopped for the maintainer. If you stop before finishing, append a `pause` row instead.
