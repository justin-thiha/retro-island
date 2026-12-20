/poteto-mode Build ticket T88 (Actions need only their text) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. It changes the `Action` type in the shared reducer and how the outputs print it. No new wire message.
Branch: `t88-actions-need-text` off `main`, after T63 merges.
Read first: `CLAUDE.md`, `tickets.md` sections T88, T63 and T38, `docs/open-decisions.md` D21, D5 and D16, then in `src/retro/`: `types.ts` (`ActionOwner`, `SUGGESTED_OWNER`, `ActionCommon`, `Action`), `rules.ts` (`ownerHere`, `missingForPlant`, `finishBlockers`, `action/add`, `action/edit`, `action/plant`, `previous/mark`, `retro/finish`), `export.ts` (`ownerName`, `formatExport`), `notes.ts`, plus `src/board/phases/actions/ActionsPanel.tsx`, `src/board/phases.ts`, `src/dock/sections.tsx` (the Finish section and its blocker list), `src/report/Report.tsx` and `src/app/hud/preview.ts`.

Context. D21: an action needs only its text. Today `missingForPlant` requires outcome, owner and an ISO due, `action/plant` and `action/edit` refuse without them, and `retro/finish` refuses while any draft exists. Every output already copes with a blank owner or due, so the gate protects nothing. A facilitator stuck on one ownerless action cannot finish, and since notes download only after Finish, closing the room loses the retro.

Data shape. Name it first.

```ts
// src/retro/types.ts
export type ActionOwner =
  | { readonly kind: 'team' }
  | { readonly kind: 'player'; readonly id: PlayerId }
  | { readonly kind: 'outside'; readonly name: string } // non-empty, LIMITS.longText
  | { readonly kind: 'none' };
export type ActionDue =
  | { readonly kind: 'next-retro' }
  | { readonly kind: 'date'; readonly date: string } // DATE
  | { readonly kind: 'none' };
// Action: both stages carry owner: ActionOwner and due: ActionDue (defaults team, next-retro).
// The planted stage no longer narrows owner or due. SUGGESTED_OWNER and ownerHint go:
// a carried owner becomes { kind: 'outside', name: ownerHint }, or team when blank.
// T63's dueHint stays as read-only text beside due.
```

`missingForPlant` becomes "outcome is empty" and `finishBlockers` is deleted with its callers. `retro/finish` maps drafts: text plants with progress `not started`, empty drops. Presence is checked only when an `action/edit` sets an owner of kind `player` that differs from the current one.

Old records: `decodeRecord` in `server/record.ts` must read the old shapes (`owner` as a player id, `'suggested'` or null; `due` as a string or null). Convert at that boundary, once, with a record test, so nothing inside handles both.

Files. `src/retro/types.ts`, `rules.ts`, `export.ts`, `notes.ts`, `previous.ts` and their tests; `server/record.ts` and its test; `src/net/protocol.ts` if event decoders need entries; `ActionsPanel.tsx`; `src/board/phases.ts`; `src/dock/sections.tsx` (or the run sheet's finish confirm if T64 has merged); `src/report/Report.tsx`; `src/app/hud/preview.ts`; the world's flag label, if it prints an owner.

Out of scope. Kinds (T90), reopening and early notes (T89), the export's carry-forward lines (T91), the nudge and draft flags (T93).

Verify.

- `npm test` and `npm run typecheck`: plant with only an outcome; refuse an empty outcome; refuse an outside owner with an empty name; edit the link of a flag whose owner left; finish with one draft that has text and one empty; an old record with `'suggested'` and a string due loads.
- Update the `flags` and `finish` verify features to plant with text only and to finish with a draft left over:

      node .claude/skills/verify/scripts/verify.mjs flags
      node .claude/skills/verify/scripts/verify.mjs finish
      node .claude/skills/verify/scripts/verify.mjs signposts

  plus `--gpu` runs. The playbook's frame capture applies, because the action shape on the wire changes.

Traps.

- Owners are public by design (`project.ts`: actions are public). Nothing here touches cards or authors (D5).
- The report's "Draft" label and the notes' `draft` status become reachable before Finish only; after Finish there are no drafts. Delete them if T89 does not use them.
- The finish confirm states counts, not names of who wrote the drafts.
