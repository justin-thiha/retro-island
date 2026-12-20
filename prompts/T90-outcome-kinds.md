/poteto-mode Build ticket T90 (Actions, experiments and insights) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. A field on `Action` and its readers.
Branch: `t90-outcome-kinds` off `main`, after T88.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T90, T88 and T91, `docs/open-decisions.md` D21, then `src/retro/types.ts` (`Action`), `rules.ts` (`action/*`), `notes.ts`, `export.ts`, `src/report/Report.tsx`, `ActionsPanel.tsx`, `src/world/stations/layout.ts` (`flags`) and `fixtures.tsx` (`Summit`), and `art/island/look.json`.

Context. D21: a retro can agree an action, try an experiment, or record an insight that needs no action. Retromat and Derby both treat "no action, just insight" as a valid outcome.

Data shape.

```ts
export type OutcomeKind = 'action' | 'experiment' | 'insight';
// Action gains kind: OutcomeKind. An insight forces owner { kind: 'none' }, due { kind: 'none' }
// and has no progress: make that a separate union member so the illegal combinations cannot be built.
```

Old records load every action as `action`, converted in `decodeRecord`.

Files. `src/retro/types.ts`, `rules.ts`, `notes.ts`, `export.ts` and tests; `server/record.ts` and test; `ActionsPanel.tsx`; `Report.tsx`; `src/world/stations/layout.ts`, `fixtures.tsx`.

Out of scope. Carry-forward (T91). New art: if the experiment cloth or the insight lantern cannot be made from existing kit pieces and the toon palette, stop and hand back for a look-dev page.

Verify. `npm test` for each kind, the illegal combinations refused, and an old record. Extend `flags` and `finish` verify features with one of each kind.

    node .claude/skills/verify/scripts/verify.mjs flags
    node .claude/skills/verify/scripts/verify.mjs finish

Traps. T84 gives a confidence vote to each planted action; if it has merged, insights get none.
