/poteto-mode Build ticket T57 (Generic copy and the Release 1 archive) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t57-generic-copy` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T57, `docs/open-decisions.md` D1 and D15, `docs/audits/release-2-qa.md` finding 18 and "Assumptions an outside team would trip on", then `README.md`, `docs/design.md` and `prompts/README.md`.

Context. D15 makes this a tool any team adopts, and D1 keeps every team, person and date out of the repository. A new team reads the README first, then the UI. This ticket is copy only; it can start now and its PR merges after gate R1 holds.

Data shape. No code shape changes. One rule for UI copy: any number that is a rule of the room comes from `LIMITS` in `src/retro/rules.ts` lines 42 to 59, never a literal.

What to change, by file.

- `README.md`: line 3 credits "the team's facilitation guide"; line 11 promises parking deep topics in the cave (the cave mesh exists in `src/world/stations/cave.ts`, but nothing parks a topic). The Status section (lines 14 to 16) still describes the D8 rebuild with capsules on a plane, and the Controls table (from line 38) lists only walking. Describe the product as it is on `main`, check every row of the controls table against `src/app/controls.ts`, and promise nothing the app lacks.
- `CLAUDE.md`: line 3 says "for an engineering squad" and "vanilla three.js" (the app is React three fiber, D8). The Working the backlog section says "the four gates"; Release 2 has three. The Commands section ends "There are no tests yet", but `npm test` runs Vitest. Keep every ground rule as written.
- `docs/design.md`: line 33 names a private voice balance indicator, a squad channel and a ticketing tool by name. Describe the facilitator layer by what it does, with no tool or channel named.
- Release 1 as history: the Release 1 section of `tickets.md` (from line 426) is already headed "archived"; mark its gates (G1 to G4, S) as history in the same words. Add one line at the top of `prompts/README.md` saying its run order and waves are Release 1's, and that Release 2 prompts follow the gates in `tickets.md`. The ticket playbook's `when` line in `.agents/playbooks/retro-ticket.md` may already cover Release 2 on `main`; check, and change it only if it still names a date.
- Dated decision text: `docs/open-decisions.md` gets "history" notes on the decisions superseded by D15 (D14, and the dated gates in D7). Make this edit only after the maintainer's own planning edits to that file are on `main`, and rebase onto them first.
- UI samples: the signposts paste placeholder in `src/dock/sections.tsx` line 384 carries a past date (`2026-10-20`). Use a date that is plainly a sample and a generic name. The room-full message in `src/app/App.tsx` line 143 hard-codes 16; build it from `LIMITS.players`.

Files. `README.md`, `CLAUDE.md`, `docs/design.md`, `tickets.md` (the Release 1 section only), `prompts/README.md`, `.agents/playbooks/retro-ticket.md` if needed, `docs/open-decisions.md` (history notes only), `src/dock/sections.tsx`, `src/app/App.tsx`.

Out of scope. The setup screen's copy (T63), the facilitator guide (T75), and `src/dock/` beyond the one placeholder, since T64 deletes it.

Verify.

    node .claude/skills/verify/scripts/verify.mjs lifecycle
    node .claude/skills/verify/scripts/verify.mjs signposts
    node .claude/skills/verify/scripts/verify.mjs board-shell

`lifecycle` asserts the exact room-full text (`verify.mjs` line 2866); it must still pass with the text built from `LIMITS`. Then a search for leftovers, recorded in a log row:

    git grep -niE 'squad|facilitation guide|parking|voice balance|Tuesday|13 October' -- README.md CLAUDE.md docs/design.md src

Every hit is gone, a history note, or the D1 ground rule in `CLAUDE.md` line 10, which names squads on purpose. Run the forbidden-terms hook on the staged diff by committing normally; never `--no-verify`.

Traps.

- No em dashes. Run unslop over every paragraph you write; the README is the first thing an outside team reads.
- `CLAUDE.md` is loaded into every agent session. Keep it short and keep the ground rules word for word.
- Do not add docs that T75 owns (facilitator guide, self-hosting, licence).
