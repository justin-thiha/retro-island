/poteto-mode Build ticket T80 (Notes that paste cleanly into Miro) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Three pure formatters and one clipboard helper; the shape is below.
Branch: `t80-miro-notes` off `main`, after T64.
Read first: `CLAUDE.md` (D1), `tickets.md` sections T80, T64 and T78, `docs/open-decisions.md` D1 and D9 (with its Release 2 amendment), then `src/retro/export.ts`, `src/retro/notes.ts`, `src/dock/sections.tsx` (`useCopy`, lines 443 to 458; `WrapUpControls`, 462; `NotesControls`, 548) or T64's replacement in `src/facilitator/`, and `src/board/phases/done/FinishedPanel.tsx`.

Context. The facilitator moves the finished retro into the team's Miro board in pastes, and it lands tidy: themes as rows of stickies, actions as a grid, and a summary list. The Markdown download stays as the archive. Copy and paste only, as D9's amendment already records.

Data shape.

```ts
// src/retro/miro.ts, pure, no DOM
export interface Clip { readonly html: string; readonly text: string; readonly part: number; readonly parts: number }
export const MIRO_PASTE_LIMIT = 6000;   // characters, per the ticket
export function themesClip(view: NotesView): readonly Clip[];
export function actionsClip(view: Pick<PlayerView, 'actions' | 'players' | 'nextFacilitator'>): readonly Clip[];
export function summaryClip(view: NotesView): readonly Clip[];
// src/app/clipboard.ts
export function copyClip(clip: Clip, fallback: HTMLElement | null): Promise<'copied' | 'selected'>;
//   navigator.clipboard.write([new ClipboardItem({ 'text/html': ..., 'text/plain': ... })]);
//   refused or missing: select the fallback element's text, as useCopy does today
```

- Themes: one row per theme sorted by votes (the tallies `formatNotes` reads, `notes.ts` lines 83 to 87; the notes list themes in creation order), the first cell is the theme name and votes, then each card in a cell of its own, prefixed with its column label (`COLUMN_LABEL`, line 20). Loose cards (`theme === null`, line 94) form the last row. Rows are not padded to one length: Miro lays each row out as a line of stickies and makes a blank one of every empty cell. The HTML is a `<table>`; the text is tab-separated with one row per line.
- Actions: one row per action with outcome, owner, due, link and status, as `formatExport` builds them (`export.ts` lines 29 to 47), then the next facilitator last. This replaces the pipe-joined copy in the wrap-up controls. `formatExport` stays only if a test or another caller still needs it; otherwise delete it.
- Summary: an HTML `<ul>` with purpose, mood, previous actions, discussed topics and one recap line (people, cards, themes, previous actions done), plus a plain-text twin.
- Splitting: a payload whose HTML or text exceeds `MIRO_PASTE_LIMIT` splits at row boundaries into numbered parts; the UI shows one button per part ("Copy themes, part 2 of 3"). A theme row never splits across parts if it fits in one; one that does not continues on a row whose title ends "(continued)".
- Authors: no copy carries one, even after reveal-authors, because the notes print none (`cardLine`, `src/retro/notes.ts` lines 48 to 50). Never read `PublicCard.author` here.

Where the buttons go. T64's command bar (the wrap-up and notes sections), T78's console if it has merged, and the finished board panel (`FinishedPanel.tsx`), which the summit sheet mirrors. The finished panel shows the printed notes to everyone, so its buttons copy nothing that view does not already show.

Files. `src/retro/miro.ts` and test; `src/app/clipboard.ts`; `src/facilitator/` (T64) and the console (T78) if present; `src/board/phases/done/FinishedPanel.tsx`; `src/retro/export.ts` and its tests if `formatExport` goes; `docs/build-log/T80.tsv`.

Out of scope. Any Miro API call, credential or app (D9). Changing the Markdown download.

Verify.

- `npm test`, `npm run typecheck`. Unit tests: column order follows tallies, loose cards last, column prefixes, no author in any clip even when the view's cards carry `author`, the action grid's columns and the next facilitator row, a payload just over 6,000 characters splits into two parts and none exceeds the limit, HTML escapes `<`, `&` and quotes in card text.
- Verify, extending `finish` (or a new `miro` feature) to click each copy button with clipboard permissions granted, read `navigator.clipboard.read()` back, and assert both types are present; then deny the permission and assert the fallback selects the text.

      node .claude/skills/verify/scripts/verify.mjs finish
      node .claude/skills/verify/scripts/verify.mjs command-bar

- The Miro check is the maintainer's (Miro needs a login). Before the layout is final, leave a `pause` row in the build log that asks the maintainer to paste all three into a scratch board, then record what each became, with a screenshot, and finish from there.

Traps.

- Card text is user input. Escape it for HTML, and strip tabs and newlines from the text twin (`oneLine`, `export.ts` line 10), or a tab inside a card moves every later cell.
- Some browsers allow `clipboard.write` only from the click's own task. Build the clip before the click, and call `write` first thing in the handler.
