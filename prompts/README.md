# Build prompts

This file's run order, waves and ticket notes are Release 1's and are history. Release 2 prompts follow the gates and blocking edges in `tickets.md`.

One file per code ticket in `tickets.md`. Design tickets (T32 character, T33 island) come first and are done by hand in look-dev pages; their output in `art/` is what T18 and T19 build from. Each file is a prompt you paste into Claude Code at the repo root. It runs pstack's Feature playbook, extended by `.agents/playbooks/retro-ticket.md`, which adds the gate check, the timing log, the verification rules and the commit rules for this repo. T29 (admin) and T30 (the retro itself) are yours, so they have no prompt.

## Set up once

1. In Claude Code, install the pstack port by Michael Denyer (MIT, tracks poteto's Cursor original):

       /plugin marketplace add michael-denyer/pstack-claude
       /plugin install pstack@pstack-claude

2. Run `/setup-pstack`. For this week, keep panels small so runs stay short: two `interrogate reviewers` (opus, sonnet), two `architect runners`, and the default effort at `high`. Add the `@<config>/pstack-models.md` line it gives you to your user `CLAUDE.md`.
3. From the repo root, check the project playbook still matches the installed pstack:

       node ~/.claude/plugins/cache/pstack-claude/pstack/*/skills/poteto-mode/scripts/check-playbooks.mjs .

   If the path differs, find `check-playbooks.mjs` under `~/.claude/plugins`. It prints one line per broken anchor after a pstack update.

## Run order

T01 runs alone first, because it rewrites every commit. After it merges, lanes can run in parallel. Give each session its own worktree so lead sessions never share a checkout, for example `git worktree add ../retro-island-t02 -b t02-retro-reducer main`, and start Claude Code there. pstack also gives each code-writing delegate its own worktree.

Each wave can start once everything it is blocked by has merged. Tickets in one wave can run in parallel sessions.

| Wave | Run together | Unblocked by |
|---|---|---|
| 0 | T01 alone; T29 and T32 are yours and can run any time | nothing |
| 1 | T26, T18 (T18 once T32 has a chosen spec) | T01 |
| 2 | T02, T05, T20 | T26 |
| 3 | T04, T34 | T02; T20 |
| 4 | T06 alone | T02, T04, T05 |
| 5 | T07 alone | T06 |
| 6 | T08, T27, T10, T11, T28; T33 is yours, before T19 | T07 |
| 7 | T12, T15, T35, T36 | T27; T11; T27 and T34; T27 |
| 8 | T13, T38 | T12; T15 and T28 |
| 9 | T31, T19 (only after G2); T37 | T28; T13 |
| S1 | T39 (stretch, only after G2) | T28, T34 |
| S2 | T40, T41, T42 (stretch) | T39; T42 also T13 |
| 10 | T25, T22 | see tickets.md |

The longest chain (T01, T26, T02, T04, T06, T07, T27, T12, T13, T25) is about 18 estimated hours with no parallel lanes, so start T05, T20 and T18 as soon as they unblock. In wave 6, T27, T10 and T11 may each add a reducer rule in `src/retro/`: merge them one at a time and rebase the rest.

T36, T37 and T38 each change `src/retro/` (T36 also changes the projection T02 shipped): merge them one at a time and rebase the rest. Stretch waves S1 and S2 start only once G2 is green and are cut at G3; every stretch feature sits behind T39's kill flag.

T07 and T08 both edit the room server's connection handling, so they run one after the other. T02 and T05 touch disjoint folders (`src/retro/` and `server/` plus `src/net/`). Every live check runs against the local stack from `npm run dev:all`, so parallel lanes never overwrite each other's server. Merging to `main` deploys the site (Vercel) and, from T05 on, the Worker (GitHub Actions). On Tuesday, merging nothing is the deploy freeze.

## Timing loop

Every run appends `start`, `pause` and `done` rows to its own `docs/build-log/<ticket>.tsv`. After each merge, from an up-to-date `main`:

    node scripts/timings.mjs

It prints estimate against actual per ticket, the median ratio over finished tickets, and the remaining hours projected at that ratio. Compare the projection with the next gate in `tickets.md`. When it misses a gate, cut from the cut order in `tickets.md` before starting the next prompt, and mark cut tickets `cut` in the tracker.

## Writing a new prompt

Copy the shape of an existing file: the ticket line, `Architect`, `Branch`, `Read first`, then the data shape, files, out of scope, verification and traps. Put acceptance criteria in `tickets.md`, never in the prompt, so there is one source of truth.
