/poteto-mode Build ticket T91 (Open items open the next retro) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. A text format both ends of which live in `src/retro/`.
Branch: `t91-carry-forward` off `main`, after T90.
Read first: `CLAUDE.md`, `tickets.md` sections T91, T90 and T63, `docs/open-decisions.md` D4, D9 and D21, then `src/retro/export.ts`, `previous.ts` (as T63 left it), `types.ts` (`PreviousInput`, `PreviousAction`, `PrevStatus`), `rules.ts` (`previous/set`, `previous/mark`), `src/board/phases/review/ReviewPanel.tsx`, the signposts in `src/world/stations/`, and `src/report/Report.tsx`.

Context. Seeing last retro's open items first is the strongest follow-through lever in the research behind D21. Today the export and the paste do not agree. T63 makes the paste accept the export; this ticket makes the export carry everything the next retro needs.

Data shape.

```ts
// PreviousInput gains
readonly owner: ActionOwner;   // from T88
readonly due: ActionDue;
readonly kind: 'action' | 'experiment';
readonly waited: number;       // retros this item has been carried, 0 when new
```

The line format is `outcome | owner | due | kind | retros waited: N` under a `Carry forward:` line. Owner prints `the team`, a name, or `-`. Due prints `next retro`, a date, or `-`. Write one `formatCarry` and one `parseCarry` beside each other, and a test that round-trips every owner, due and kind.

Files. `src/retro/export.ts`, `previous.ts`, `types.ts`, `rules.ts`, `notes.ts` and tests; `ReviewPanel.tsx`; signposts in the world; `Report.tsx`.

Verify. `npm test`: the round trip; an old `text | owner | due` paste; T63's notes-table paste. Extend the `signposts` verify feature: finish a retro, paste its export into a new room, keep an item in one click, and its age shows 2.

    node .claude/skills/verify/scripts/verify.mjs signposts

Traps. Names in the export are owners, which are public by design. No card text or author ever enters the carry block (D5).
