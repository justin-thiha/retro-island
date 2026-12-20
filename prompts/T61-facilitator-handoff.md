/poteto-mode Build ticket T61 (Facilitator layout pick and hand-off) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Nothing in the app changes.
Branch: `t61-facilitator-handoff` off `main`.
Read first: `CLAUDE.md` (the design hand-off rule), `tickets.md` sections T61, T64 and T78 and the Release 2 gates table, `docs/open-decisions.md` D5 and D16, `docs/audits/release-2-qa.md`, `art/facilitator/lab.html` in full (427 lines), and `art/island/README.md` with `art/island/render.mjs` as the precedent for a hand-off folder and its render script.

Context. Gate R2 waits on this ticket: T64 and T78 build from what it commits, and the CLAUDE.md design rule says they build to it and never restyle in code. Variants B (the command bar) and C (the console) were chosen on 15 December; A (the run sheet rail) was not. The lab already draws all three over real island screenshots, with a phase switcher and an in progress or ready toggle. This ticket turns the chosen two into a hand-off. It can start now; its PR merges after gate R1 holds, and the maintainer approves the hand-off in the lab before it merges.

Data shape. `art/facilitator/spec.json`, modelled on `art/island/look.json` (a version, the date chosen, and a `source` line saying the lab wins where the two disagree):

```json
{
  "version": 1,
  "chosen": "2026-12-15",
  "layouts": {
    "commandBar": { "strip": ["phase", "timer", "pulse", "primary", "next", "more"], "drawer": ["say", "checks", "hands", "roomTools"], "toast": "...", "pill": ["phase", "timer", "consoleOpen", "expand"] },
    "console": { "columns": ["agenda", "runSheet", "room"], "roomColumn": ["people", "hands", "tools"], "feed": "room totals, joins and leaves only" }
  },
  "more": ["people", "timerLength", "gather", "revealAuthors", "closeRoom", "extras", "openConsole"],
  "irreversible": { "moods/close": "...", "cards/reveal": "...", "authors/reveal": "...", "retro/finish": "...", "room/close": "..." },
  "confirm": { "advanceNotReady": "...", "back": "...", "finish": "...", "replaceSignposts": "..." }
}
```

The exact keys are yours; every key T64 and T78 need must be there, and every piece of copy must be final text. Read the drawer sections from `variantB` (lab lines 309 to 334), the console columns from `variantC` (lines 336 to 357), the irreversible lines from `SHEET` (lines 182 to 242) and the "Same in every variant" note in `render` (lines 377 onward).

Files.

- `art/facilitator/lab.html`: add a view that shows B and C together, with the command bar collapsed to its pill while a console is open (today the pill only appears after switching variant, lines 310 and 413 to 415). Keep A on the page, marked not chosen. Expose a small `window.__lab` hook (set phase, ready, view) for the render script, as `art/island/lab.html` does.
- `art/facilitator/spec.json` as above.
- `art/facilitator/render.mjs`: Playwright, modelled on `art/island/render.mjs`, writing `art/facilitator/reference/<phase>-<in-progress|ready>.png` for every phase in `SHEET` (setup, context, review, gather, cluster, vote, actions, done), for the command bar and for the console. Run it from the repo root and commit its output.
- `art/facilitator/README.md`: what each file is and what T64 and T78 must match, in the shape of `art/island/README.md`.

Out of scope. Any file under `src/`. The run sheet logic (T62).

Verify. No verify feature applies; the check is the lab and the renders. Open `art/facilitator/lab.html` in Chromium, confirm no console errors in every phase and state, run `node art/facilitator/render.mjs`, and look at every image it writes. Record the image list and any lab change in log rows. Check the JSON parses and that every irreversible action the lab marks with "Cannot be undone" or a danger button has a line in `spec.json`.

Traps.

- One timer. With the command bar or the console, the island's own clock is hidden for the facilitator (T64's acceptance check), and the lab draws it that way. Other players keep it.
- A reveal needs 3 cards from 2 authors, as the lab says (`LIMITS.revealMinCards` and `LIMITS.revealMinAuthors`, `src/retro/rules.ts` lines 45 and 46). Write copy that takes its numbers from those limits, as a placeholder such as `{revealMinCards}`, never a literal that can drift.
- The lab's sample names (Ana, Ben, Cleo and the rest) and its example purpose are fine as samples. Do not add a team, channel or company name anywhere (D1).
- Counts in the lab are room totals. Keep it that way in the spec: no control shows who has or has not written a card or logged a mood (D5).
- The console's feed line "3 more cards written" is a room total, but it changes as someone writes. Pending counts reach every client in 30 second steps (D5 amendment); write in the spec that the feed reads the stepped count, never a live one.
- The backdrops in `art/facilitator/backdrops/` are screenshots of the current island. Leave them as they are.
