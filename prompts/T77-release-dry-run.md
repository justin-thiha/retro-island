/poteto-mode Build ticket T77 (Release dry run and checklist) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`. Most of this ticket is a session people run, not code: the builder prepares it, records it, and fixes or files what it finds.
Architect: no.
Branch: `t77-release-dry-run` off `main`, after T75, T76, T66, T59 and T69.
Read first: `CLAUDE.md`, `tickets.md` section T77 and the Release 2 gate table, `docs/audits/release-2-qa.md` (the format of a findings table), `prompts/T25-dry-run.md`, T74's `verify-evidence/baseline.json` (git-ignored, so on the machine that ran T74), and the guides T75 wrote.

Context. Proof that a team that did not build Retro Island can run a full retro with it, from the docs alone.

What the builder does.

1. Before the session. Run `node .claude/skills/verify/scripts/verify.mjs all --gpu` and compare it with T74's baseline; it must be green, or every failure is fixed or explained in the build log. Deploy the room server, then the site, as `docs/self-host.md` says. Write a one-page session plan in the build log: who facilitates (someone new to the tool), at least five people from another team, one machine on `?quality=low` and one on Board only, and the guides each person gets beforehand.
2. The session is the maintainer's to run. Leave a `pause` row in `docs/build-log/T77.tsv` until it has happened; do not mark the ticket done from a rehearsal.
3. After the session. Record every issue raised in a findings table in the build log (as the Release 2 QA audit does): fixed here (with the check that proves it), filed as a new ticket in `tickets.md` (named), or won't fix (with a reason). Nothing raised is left unrecorded.
4. Write `docs/release-checklist.md`: the steps for a future release, in order, starting with `verify.mjs all` green on a real GPU (T74's `--gpu`), then the contract suite against both hosts, the deploy order (room server before the site), a frame capture check for D5, the docs screenshots refreshed (T75), and a dry run with people who did not build the release.

Files. `docs/release-checklist.md`; `docs/build-log/T77.tsv` with the session plan and findings; fixes in whatever files the findings name; new tickets in `tickets.md` for anything filed.

Out of scope. New features found in the session (file them). Changing the docs' structure (fix their content only).

Verify.

      node .claude/skills/verify/scripts/verify.mjs all --gpu
      npm test
      npm run typecheck

plus T72's contract suite against both hosts, after the last fix.

Traps.

- The checkbox needs people from another team and a facilitator new to the tool. A rehearsal by the people who built it does not count; record it as a rehearsal if you run one.
- A deploy mid-session breaks the retro (the Worker redeploys on any merge to the paths in `.github/workflows/worker.yml`). Freeze merges to `main` for the session.
- The findings may name people. The build log and tickets record the issue, never who raised it or whose machine it was.
