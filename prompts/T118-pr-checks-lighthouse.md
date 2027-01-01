/poteto-mode Build ticket T118 (Pull request checks with a Lighthouse floor) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no.
Branch: `t118-pr-checks` off `main`, after T117 and T72.
Read first: `CLAUDE.md`, `tickets.md` sections T118, T59, T72 and T117 and the Release 4 gates table, `docs/open-decisions.md` D19 and D24, `.github/workflows/worker.yml` (the only workflow today, and how it keeps secrets to one step), `.agents/playbooks/retro-ticket.md` (the merge bar), `package.json` scripts (`build`, `room:node`), `server/node/main.ts` (`PORT`, `ALLOWED_ORIGINS`), `scripts/dev-all.mjs` (how `VITE_ROOM_HOST` is set), and T117's `installable` verify feature.

Context. There have been no pull request checks since T03 was cut in Release 1; `worker.yml` only typechecks and tests on a push to `main`, after the merge. D24 sets a Lighthouse floor on the path phones load, so a regression fails the PR that causes it. Gate P1 applies.

Data shape.

```yaml
# .github/workflows/checks.yml
on: pull_request (branches: [main])
permissions: contents: read
jobs:
  checks:  npm ci, npm run typecheck, npm test, npm run build (with VITE_ROOM_HOST=localhost:8787)
  lighthouse:
    needs: checks
    start: ALLOWED_ORIGINS=http://localhost:4173 PORT=8787 npm run room:node &
           npx vite preview --port 4173 --strictPort &
    run:   npx @lhci/cli autorun --config=lighthouserc.cjs
    then:  node scripts/check-installable.mjs http://localhost:4173/
    upload: .lighthouseci/ as an artifact
```

`lighthouserc.cjs`:

- `collect`: `numberOfRuns: 3`, the default mobile form factor and throttling, two URLs: the join screen `http://localhost:4173/`, and a joined room on Board only. The second needs a room: a `puppeteerScript` (`scripts/lighthouse/join.cjs`) creates a room through the page, joins with a fixed name and colour, and leaves the tab on `?quality=board#...`; collect the URL it lands on (LHCI's `url` can be set from the script, or have the script write the room URL to a file the config reads).
- `assert`: `categories:performance >= 0.9`, `categories:accessibility >= 0.95`, `categories:best-practices >= 0.95` on both URLs, scored on the median run, and a resource budget (`budgets` or `resource-summary:script:size`) that fails the Board only page over 150 KB of gzipped script and CSS (T59's budget).
- `upload`: `target: 'filesystem'`, so no token or external server is needed.

`scripts/check-installable.mjs`: Lighthouse 12 removed its PWA category, so this script (Playwright, already a dev dependency) loads the page twice and asserts the manifest's fields from T117, every icon's size, and that `navigator.serviceWorker.controller` is set after the reload. It exits non-zero with the missing field named.

PR summary: a final step writes the median scores of both URLs and the bundle size to `$GITHUB_STEP_SUMMARY`.

Files. `.github/workflows/checks.yml`, `lighthouserc.cjs`, `scripts/lighthouse/join.cjs`, `scripts/check-installable.mjs`, `package.json` (an `lhci` dev dependency and a `lighthouse` script that runs the same thing locally), `.gitignore` (`.lighthouseci/`), `.agents/playbooks/retro-ticket.md` (merge bar item: the checks workflow is green), `README.md` (how to run it locally), and the build log.

Out of scope. Scoring the 3D island (D24: a WebGL scene's score swings with the runner's GPU). Deploy previews (Git deployments are off on Vercel). Required status checks in GitHub's branch settings: say in the PR that the maintainer should mark `checks` and `lighthouse` required, since an agent cannot change repository settings.

Verify.

1. `npm run lighthouse` locally passes against a fresh build, and its numbers are recorded per benchmark-checklist (median of three, machine and Chrome version noted). If either URL is under the floor on `main` today, stop and hand back with the numbers: D24 sets the floor, and lowering it is the maintainer's call.
2. Open the PR; both jobs run and pass on it. Link the run.
3. On a throwaway branch off this one, add a static import of `three` into the Board only path and open a draft PR: the `lighthouse` job fails on the budget and names it. Close the draft and delete the branch; record the failing run's URL in the log.
4. On another throwaway branch, remove the manifest link from `index.html`: `check-installable.mjs` fails and names the field. Close and delete it.
5. `worker.yml` is unchanged and still deploys on merge.

Traps.

- `vite preview` serves the build, not the dev server. The build must carry `VITE_ROOM_HOST=localhost:8787`, or the page has no room server and the second URL never joins.
- `ALLOWED_ORIGINS` must match the preview's origin exactly, port included, or room creation fails with a CORS error that Lighthouse reports as a best-practices drop, not a crash.
- LHCI's mobile emulation on a shared runner is noisy. Three runs with the median is the floor; do not lower the thresholds to hide variance, and do not raise runs past five (time).
- No secrets in this workflow. A fork's PR must run it unchanged.
