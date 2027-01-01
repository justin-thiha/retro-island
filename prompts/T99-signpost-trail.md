/poteto-mode Build ticket T99 (Signpost trail on the review board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t99-signpost-trail` off `main`, after T98 has merged.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` section T99, `docs/open-decisions.md` D5, D8 and D22 (with its 20 December 2026 clarification), `art/review/README.md` and `art/review/lab.html`, `src/board/scene/` (what T98 settled), `src/board/phases/review/ReviewPanel.tsx` and `review.css`, `src/board/phases/pending.ts`, `src/retro/rules.ts` (`previous/mark`, `LIMITS`), `src/retro/types.ts` (`PreviousAction`, `PrevStatus`), `.claude/skills/verify/features/signposts.md` and the `signposts` feature in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the review screen is a numbered list: each action has its text, owner and due, its status and three buttons, all on show at once. The maintainer approved the lab's trail: posts on a climbing path, one selected post shown in full below. Build the lab's look, not its scaffolding. The lab is the source of truth for the scene; `ReviewPanel` is the source of truth for what a mark does.

Data shape. Everything comes from `view.previous` and `can(view, 'previous/mark')`. The selection is local to the panel.

```ts
// src/board/phases/review/trail.ts, pure and tested
export interface Spot { readonly x: number; readonly y: number; readonly row: number }
/** Posts in rows of up to four that switch back as the trail climbs; the lab's `layout`. */
export function trail(count: number, width: number): { readonly spots: readonly Spot[]; readonly height: number };
/** After a first mark on `id`: the next unmarked post after it, wrapping, or null when none is left. */
export function nextUnmarked(previous: readonly PreviousAction[], id: PrevId): PrevId | null;
```

- Select by click, arrow keys, or the previous and next buttons. A first mark (`status.kind` was `open`) selects `nextUnmarked` once the `previous/mark` promise resolves with no refusal. A changed mark leaves the selection alone. A teammate's mark changes the posts but never the selection or an open re-scope form.
- Keep `RescopeForm`'s single-flight and `sent` logic. It already stays open until the room accepts, and the lab does not simulate that.
- A re-scoped post shows `ownerHint` and `due` from its `rescoped` status, as `Signpost` does today.
- The detail area has a spare row under the status for T91's kind, age and "Did it work?". Leave it empty.

Files. `src/board/phases/review/ReviewPanel.tsx` (rewritten), `trail.ts` and its test, `review.css`, the verify feature and its doc.

Out of scope. T91's kind, age and "Did it work?", the 3D signposts (T79 owns the toppling), and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `trail` (0, 1, 4, 5 and 12 posts, narrow and wide) and `nextUnmarked` (wraps, skips marked, null when all are marked).
- Update `signposts`: its `mark` step must select a post before it clicks `[data-signpost-action]`. Add a first mark moving on, a changed mark staying put, and a teammate's mark leaving B's selection and open form alone.

      node .claude/skills/verify/scripts/verify.mjs signposts

- Screenshots at 1400, 728 and 390 px wide with 12 posts and 280-character wording and owner, and one under reduced motion. Look at them.

Traps.

- `STATUS_LABEL` is exported from `ReviewPanel.tsx` and `src/app/hud/HoverPreview.tsx` imports it. Keep the export or move it and fix the importer.
- The lab calls the owner `owner`; the product calls it `ownerHint`. The lab's empty state says "from the dock"; the product's says "Nothing to review: no actions were pasted at setup." and has no "dock".
- The lab moves to the next post at once on a first mark. The product waits for the room.
- The lab's walker marks the selected post. It stands for no player.
- The lab hard-codes colours and fonts. Take roles from `palette.ts`.
