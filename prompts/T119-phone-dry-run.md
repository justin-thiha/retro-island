/poteto-mode Build ticket T119 (Phone dry run) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`. Most of this ticket is a session people run, not code: the builder prepares it, records it, and fixes or files what it finds.
Architect: no.
Branch: `t119-phone-dry-run` off `main`, after T115, T116, T117 and T118.
Read first: `CLAUDE.md`, `tickets.md` section T119 and the Release 4 gates table, `docs/open-decisions.md` D5 and D24, `prompts/T77-release-dry-run.md` (the shape of a dry run), `docs/release-checklist.md` (from T77, if merged), and the player docs from T75.

Context. Gate P2: Release 4 is not announced until real players on real phones have taken part in a whole retro run from a laptop.

What the builder does.

1. Before the session. On `main`, the `checks` and `lighthouse` jobs are green on the last merge, and `verify.mjs phone-board-first phone-board touch-island installable` passes. Deploy as the release checklist says, then confirm on the deployed site from a real phone that the app installs and the offline screen shows in airplane mode. Write a one-page session plan in the build log: a facilitator on a laptop, at least two players on phones (one iPhone in Safari, one Android phone in Chrome, at least one installed to the home screen), at least one player on a laptop, and which phone player will open the island mid-retro.
2. The session is the maintainer's to run. Leave a `pause` row in `docs/build-log/T119.tsv` until it has happened; a rehearsal in Playwright emulation does not count.
3. After the session. Record every friction point in a findings table in the build log, as T77 does: fixed here (with the check that proves it), filed as an issue (linked), or won't fix (with a reason). Anything that stopped a phone player doing a retro action is fixed before this ticket is done.
4. Update `README.md` and the player docs (T75): phones are supported, how to install on iOS and Android, that phones start on the board and can open the island, and that the facilitator runs the room from a laptop. Add the phone checks to `docs/release-checklist.md`.

Files. `docs/build-log/T119.tsv` with the plan and findings, `README.md`, the player docs, `docs/release-checklist.md`, and fixes in whatever files the findings name.

Out of scope. New features found in the session (file them). Facilitating from a phone.

Verify.

      node .claude/skills/verify/scripts/verify.mjs phone-board-first phone-board touch-island installable
      npm test
      npm run typecheck
      npm run lighthouse

after the last fix.

Traps.

- Merges to `main` during the session redeploy the Worker and can trigger the update notice; freeze merges for the session.
- The findings must not name people or their devices beyond the browser and OS version that reproduces an issue.
- An installed iOS web app keeps its own storage, separate from Safari's. A player who joined in Safari and then opens the installed app is a new player: note it as expected, not a bug, unless it breaks the retro.
