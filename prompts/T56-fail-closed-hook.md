/poteto-mode Build ticket T56 (Fail-closed forbidden-terms hook) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t56-fail-closed-hook` off `main`.
Read first: `CLAUDE.md` (the D1 rule), `tickets.md` section T56, `docs/open-decisions.md` D1 and D15, `.githooks/pre-commit`, and `prompts/T01-scrub-push-deploy.md` steps 1 to 4, which set the hook up.

Context. Release 2 runs parallel builders, each in a fresh worktree. `.forbidden-terms` is git-ignored (`.gitignore` line 9), so a new worktree has no copy, and `.githooks/pre-commit` line 3 then exits 0: the one guard against company names in history passes silently.

Data shape. The hook resolves the list in this order and stops at the first file it finds:

1. `.forbidden-terms` at the worktree top (`git rev-parse --show-toplevel`).
2. `.forbidden-terms` in the main checkout: the parent of `git rev-parse --path-format=absolute --git-common-dir`.

If neither exists, it exits 1 with one message that names both paths it tried and says how to restore the list (copy it from the main checkout, or ask the maintainer for it). The match itself (lines 4 to 14, `grep -iwF -f` over added lines) stays as it is. The list's contents never appear in the message or in any committed file.

How the hook runs. `core.hooksPath` is set in the shared `.git/config` to an absolute path into the main checkout's `.githooks`, so every worktree runs the main checkout's copy of the script, not its own. Test from the worktree with `git config core.hooksPath` and say in a log row which copy ran. A relative `core.hooksPath` of `.githooks` would make each worktree run its own copy; that is a change to a shared config, so record it as a recommendation in the PR rather than changing it.

Files. `.githooks/pre-commit` only, plus a short test script if you keep one (for example `scripts/check-hook.sh`, POSIX shell, using a throwaway term written to a temporary list, never a real term).

Out of scope. Changing the list, scanning history again, or any CI check.

Verify. There is no verify feature for this ticket; the check is git itself. With a throwaway term:

1. Main checkout: stage a file containing the term; `git commit` refuses and names the file.
2. `git worktree add <scratch path> -b t56-scratch main`, with no `.forbidden-terms` copied in: the same staged term is refused, through the main checkout's list.
3. Same fresh worktree with the main checkout's list temporarily renamed: the commit is blocked with the restore message. Rename it back.
4. A clean staged change commits in both places.

Record each command and its exit code in log rows, then remove the scratch worktree and branch.

Traps.

- Never test with a real forbidden term; a test that fails open would commit it.
- `git rev-parse --git-common-dir` prints a relative path in the main checkout (`.git`). Use `--path-format=absolute`, or resolve it, before taking its parent.
- Keep the script POSIX `sh`; it runs under whatever shell git starts.
