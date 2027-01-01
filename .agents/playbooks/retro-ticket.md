---
extends: feature
when: Building one Retro Island ticket from a prompt in prompts/.
---

# Retro Island ticket

One prompt in `prompts/` is one ticket in `tickets.md`. The ticket's acceptance criteria are the done condition. `docs/open-decisions.md` is settled: do not reopen a decision, and stop and report if the work proves one wrong.

Each ticket has its own log, `docs/build-log/<ticket id>.tsv`, in the show-me-your-work format with the ticket ID as the phase. Its decision cell for timing rows is exactly `start`, `pause` or `done`, because `scripts/timings.mjs` pairs them. One file per ticket means parallel branches never conflict over the log. Do not edit the status column in `tickets.md`; a merged `done` row is what marks a ticket done.

- **Before** "Trace the affected subsystem." Check the run is allowed. Every blocker under the ticket's **Blocked by** in `tickets.md` has a `done` row in its log file on `main`. Then check the gates for the ticket's own release in `tickets.md`; they override frontier order. For Release 2: until R1 holds, only T74, T81, T56 and T55 may merge; until R2 holds, T64 and the tickets it blocks do not start. Release 1's dated gates are history and stop nothing. If a check fails, log why and report. Otherwise append a `start` row.
- **Replace** "`architect` for the shape." Run `architect` only when the prompt says `Architect: yes`. Those tickets set a contract that crosses the browser and room-server boundary. For every other ticket, write the data shape the prompt names into the todolist and build against it. The deadline pays for one design panel per contract, not per component.
- **After** "Verify on the matching surface." Verify against a local stack: `npm run dev:all` (from T05) starts Vite and `wrangler dev` with local Durable Objects on ports derived from the worktree, so parallel lanes never share a server. Drive it through the project `verify` skill at `.claude/skills/verify/` once T26 has created it. Deploy only when the ticket's file in `prompts/`, the maintainer's own message or **Who decides** authorises it. A ticket that changes what the room server sends also captures every WebSocket frame each test browser receives and asserts three things: no other player's card text before that card's reveal batch, no card object carrying any field that holds a player ID, no author field on any card before the facilitator's reveal-authors action (T36, D5 amendment), and no mood value for an individual. Record each evidence path in a log row.
- **Replace** "Run **Opening a PR**." Finish and land the ticket yourself. Follow the repo rules in `CLAUDE.md`: no co-author or session trailers, no long dashes, and no company-specific names. The pre-commit hook enforces the last rule against the git-ignored `.forbidden-terms` list (copy it into a new worktree); never bypass it with `--no-verify`. A Sonnet subagent writes the commit messages and the PR description from your summary of the change and its evidence; you run the git and PR commands. Push the branch, open the PR, and merge it once the merge bar below is met and **Who decides** leaves the merge with you. From T05 on, merging any file matched by the `paths` filter in `.github/workflows/worker.yml` deploys the production Worker. That covers more than `server/` (`src/net/` and `src/retro/`, for example), so check the PR's file list against the filter before every merge. After such a merge, watch the `Deploy room server` run and fix forward or revert if it fails; the go-ahead for the merge covers that fix or revert. The Vercel site deploys only when someone runs `npx vercel deploy --prod`, because Git deployments are off; run it only when the ticket's file in `prompts/` or the maintainer's own message authorises a deploy, or when you are the orchestrator making the batched deploy under **Who decides**.

  **Merge bar.** Merge only when all of these hold, each with an evidence path in a log row:
  1. Every acceptance criterion in `tickets.md` for the ticket is met and shown.
  2. `npm run typecheck`, `npm test` and `npm run build` pass on the branch rebased onto current `origin/main`.
  3. The `verify` skill passes on the matching surface against the local stack, including the WebSocket frame assertions when the room server's output changes.
  4. An adversarial review on Claude models (pstack `interrogate` or `thermos`) leaves no unresolved blocker.
  5. The PR diff holds only this ticket's change.

  **Hand back instead of merging** when a decision in `docs/open-decisions.md` would have to change, a D5 privacy assertion fails or cannot be tested, the change alters a look the `art/` hand-off fixes and needs a human eye, **Who decides** gives the call to the maintainer, or any bar item cannot be met. Leave the PR open, append a `pause` row and report why. If the merge bar is met and only the maintainer's go-ahead to merge is missing, push the `done` row instead, leave the PR open and say it is ready to merge.

  Before handing back, append a `done` row whose result cell reads `elapsed <minutes>m, interventions <count>`, where interventions counts the times you stopped for the maintainer. If you stop before finishing, append a `pause` row instead.

## Who decides

Do not stop to ask for anything this table gives to an agent or the orchestrator. The orchestrator is the agent that starts and follows the ticket threads. A ticket agent with no orchestrator takes those rows for its own ticket only: it does not start another ticket, and it deploys the site only when the ticket's file in `prompts/` or the maintainer's own message authorises it.

| Decision | Who decides |
|---|---|
| Push your own branch, open its PR, merge once the merge bar is met | Agent |
| Force-push your own unmerged branch after a rebase, with `--force-with-lease` only | Agent |
| Retries and rebases of your own branch | Agent |
| Small technical choices the ticket or an earlier decision already covers | Agent, or the orchestrator when asked; logged with the reason |
| Issue updates, and starting the next ticket whose blockers are done and whose release gates allow it | Orchestrator |
| Site deploy | Orchestrator, batched over several merges, with a smoke test of the live site and a rollback if it fails |
| Merge that redeploys the room server, which restarts live rooms | Maintainer, until this file names a live-room check; then the agent, once that check shows no room is live |
| Any look or game feel the ticket or the `art/` hand-off does not already settle; scope, priorities, tools and accounts | Maintainer |
| Waived criteria, privacy, closed decisions, public release, secrets, gate settings | Maintainer |

- The orchestrator answers as itself and names the row it used. It never writes as the maintainer.
- A go-ahead counts only in the thread where the maintainer wrote it, and only for what it names. A relayed go-ahead does not count: the maintainer answers in the ticket's thread or merges the PR.
- From the start, run each push, PR, merge and issue call as its own plain command, with no loops, heredocs, scripts, `$(...)` or shell variables in the same call. Name the remote and the branch in every push. Write a PR, issue or comment body to a file first and pass it with `--body-file`; to close an issue with a long comment, post the comment first. This keeps each call readable to the maintainer's gate. It does not make a call allowed: the gate may still stop a plain one.
- If a permission gate blocks a command, stop and ask the maintainer, whatever this table says. Never reword the command to get past the gate, and that includes splitting it or making it plain after the block. After the maintainer's go-ahead, retry it unchanged.
- A recommended option is not a decision. When the row says maintainer, ask, even if the recommendation looks obvious.
- Only a live-room check named in this file counts. A quiet log or an improvised probe does not.
- The orchestrator sends the maintainer one batched list of open questions, each with a recommendation and a link to the thread that needs the answer. Keep working on whatever they do not block.
- The ticket's agent logs an orchestrator decision in its build log. For a site deploy, the orchestrator reports the commit, the PRs covered, the smoke test result and any rollback in its own thread.
