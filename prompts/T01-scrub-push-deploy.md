/poteto-mode Build ticket T01 (Scrub history, push and deploy) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: none. This ticket rewrites `main` itself, and nothing else may be running against the repo.
Read first: `CLAUDE.md`, `tickets.md` section T01 (its boxes are the done condition), `docs/open-decisions.md` D1 and D13.

I authorise for this run only: rewriting local history, creating the private GitHub repo, the first push, and connecting the Vercel project. Pause before anything else irreversible.

Context. Five commits exist, none pushed. D1 forbids company-specific content anywhere in the repo or its history. It is present in `src/main.js` (the export header, a chat channel name, the example cards, the seeded previous actions), in `README.md` and `docs/design.md` (the team name and its facilitation guide), and an organisation name appears in `docs/open-decisions.md`.

Steps and shapes.

1. Ask me for the forbidden terms, then write them one per line to `.forbidden-terms` at the repo root, and add that file to `.gitignore` first. It must never be committed. Seed it with the team name, the channel name, the organisation name, and each example card and previous action string you find in `src/main.js`.
2. Add `.githooks/pre-commit`, a short POSIX shell script that runs `git diff --cached -U0` over added lines and fails when `grep -iwF -f .forbidden-terms` matches, printing the file and the term. Whole-word, fixed-string matching matters: a short acronym matched as a substring would block every commit containing words like "React" or "ready". Skip silently when `.forbidden-terms` is absent. Run `git config core.hooksPath .githooks`. The hook holds no terms itself.
3. Rewrite history with `git filter-repo --replace-text` (install it if missing) using a replacements file outside the repo. Replace with generic text: "Team retro actions" for the export header, "#team-channel" for the channel, plain engineering examples for the cards ("Docs are out of date", "Pairing worked well"), "Previous action" for seeded actions, "the team's facilitation guide" for the guide, and "the company" for the organisation name. Keep every commit and its message. Commit messages must also be clean, so include them (`--replace-message`).
4. Prove it: `git log --all -p` plus `git log --all --format=%B`, piped through `grep -iwF -f .forbidden-terms`, returns nothing, and `npm run build` still passes.
5. `gh repo create retro-island --private --source . --push`. Connect Vercel to the repo (framework Vite, output `dist`), deploy `main`, and open a throwaway PR that changes one README line to prove preview URLs work. Close that PR without merging.

Out of scope. Any change to app behaviour. The scaffold is T26.

Verify. The search output (empty), the GitHub repo URL showing private, the production URL serving the island, and the preview URL from the throwaway PR. Log each as evidence.

Traps. `filter-repo` refuses to run on a non-fresh clone without `--force`; that is expected here because nothing is pushed. It also removes the `origin` remote, which does not exist yet. The local git identity in `.git/config` must survive the rewrite: check `git config user.email` after.
