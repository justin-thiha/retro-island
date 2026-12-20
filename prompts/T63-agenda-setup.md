/poteto-mode Build ticket T63 (Agenda in the retro state and the setup screen) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. New reducer events and state fields in the shared module, as T10 to T13 added; no new wire message.
Branch: `t63-agenda-setup` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T63, T62, T64 and T67, `docs/open-decisions.md` D4, D5, D10 and D16, `docs/audits/release-2-qa.md` findings 1, 2 and 11 and "Assumptions an outside team would trip on", the setup screen in `art/facilitator/lab.html` (`SETUP` and `setup()`, lines 358 to 375), and T62's `src/retro/runsheet.ts`.

Context. D16: the facilitator prepares the retro before anyone walks the trail, and every step is optional. Today the agenda's minutes, the vote rules and the line under the purpose are hard-coded, and the paste box rejects the tool's own export. Its PR merges after gate R1 holds. T67 also changes `src/retro/` or `src/net/protocol.ts`: merge one at a time and rebase the other.

Data shape. Name it first.

```ts
// src/retro/types.ts, RetroState gains
readonly plan: {
  readonly minutes: Readonly<Record<OpenPhase, number>>; // from PHASE_MINUTES today
};
readonly rules: {
  readonly pebbles: number;        // LIMITS.pebbles, 3
  readonly maxOnOneTheme: number;  // 3: no cap beyond the pebble count today
  readonly topics: number;         // TOP in src/retro/agenda.ts line 12, 3
  readonly topicMinutes: number;   // LIMITS.topicDefaultMs, 6
};
// PlayerEventMap gains
'agenda/set': { readonly minutes: Readonly<Record<OpenPhase, number>> };
'rules/set': { readonly rules: RetroState['rules'] };
```

The 45, 60 and 90 minute presets are pure data in `src/retro/`, each a `minutes` record, applied through `agenda/set`. Both events are facilitator only; accept `rules/set` only before the vote phase, so nobody's pebbles change under them.

What reads the new fields.

- `idleFor` in `src/retro/rules.ts` line 166 reads `PHASE_MINUTES` (`src/retro/initial.ts` lines 3 to 11); it reads `s.plan.minutes` instead, so each phase's timer starts from its agenda minutes.
- Pebbles: the `Pebbles` tuple in `src/retro/types.ts` lines 34 to 39 makes a fourth pebble unrepresentable. With a configurable count it becomes `readonly ThemeId[]`, and the cap moves into `pebbles()` (`rules.ts` lines 229 to 234), `vote/cast` and `vote/take` (lines 579 to 600). Keep a test that proves the cap. `you.pebblesLeft` and `spent` in `src/retro/project.ts` lines 157 and 238 to 240 read `s.rules.pebbles`.
- Topics: `TOP` and `MAX_WITH_TIES` in `src/retro/agenda.ts` lines 12 and 13 become arguments; `TIE_RULE` (lines 15 and 16) becomes a function of the rules, shown at `src/board/phases/vote/VotePanel.tsx` line 80. `topic/start` (`rules.ts` lines 607 to 627) takes its length from `topicMinutes`. The vote panel's copy at line 20 reads the rules.
- `PlayerView` gains `plan` and `rules`, public to every player.
- The purpose line: `src/board/ContextPanel.tsx` line 72 hard-codes "Be candid and kind." Remove it; if the default purpose should say it, it is part of the purpose text.
- Old records: `decodeRecord` (`server/record.ts` lines 32 to 50) spreads `initialState()` under the stored state, so a record saved before this ticket loads with today's values. Add a record test.

The paste. `parsePrevious` (`src/retro/previous.ts` lines 15 to 34) splits `text | owner | due` and rejects a fourth field. Accept also:

- the wrap-up export (`formatExport`, `src/retro/export.ts` lines 29 to 47): rows `outcome | owner | due | link | status`, an optional free-text header first, `No actions agreed.`, and `Next facilitator: ...` last;
- the notes table (`src/retro/notes.ts` lines 105 to 116): `| Outcome | Owner | Due | Link | Status |`, the `| --- |` rule, and rows with `\|` escaping a bar inside a cell.

A due that is not a date must survive. Today `previous/mark` drops it when an action is carried (`rules.ts` line 559) because `Action.due` must match `DATE` to plant. Keep it as text beside the date, the way `ownerHint` keeps an owner who is not in the room: `ActionCommon` (`types.ts` lines 134 to 141) gains `dueHint`, shown by the flag's date field, the hover preview, the export and the notes.

The icebreaker bank: at least 40 generic questions in one data file, with a shuffle. No team, product or company in any of them (D1).

The setup screen. Build to the lab's setup (steps: purpose and icebreaker, last retro's actions, agenda and timings, invite). It opens for the facilitator on the load that created the room, which is the load where `facilitatorLink` is set (`src/app/App.tsx` lines 29 to 30 and 66), and stays reachable from the facilitator controls (the dock until T64 replaces it). Purpose and icebreaker fields show their current values, unlike the dock's `TextField` (`src/dock/sections.tsx` lines 304 to 326).

Files. `src/retro/types.ts`, `rules.ts`, `initial.ts`, `agenda.ts`, `project.ts`, `previous.ts`, `export.ts`, `notes.ts` and their tests; `server/record.test.ts`; a setup component under `src/board/` or `src/app/`; `src/board/ContextPanel.tsx`; `src/board/phases/vote/VotePanel.tsx`; `src/board/phases/review/ReviewPanel.tsx` (line 20 points at the dock); `src/app/App.tsx`; `src/net/protocol.ts` if the event decoders need entries.

Out of scope. The extras step of the lab's setup: T67 owns the extras set and its switches. The facilitator's recommended quality tier from D17. The command bar (T64).

Verify.

- `npm test` and `npm run typecheck`: reducer tests for both events and the presets, a timer starting from its agenda minutes after `phase/advance` and `phase/back`, the pebble cap at 2 and at 5, `maxOnOneTheme`, a paste of a real `formatExport` output and a real notes table producing the same items, and a carried "next sprint" due kept as `dueHint`.
- A new verify feature, `setup`, with its doc: the creating load opens setup, each step can be skipped, the preset changes the context timer, a pasted export becomes signposts, and the setup is reachable again.

      node .claude/skills/verify/scripts/verify.mjs setup
      node .claude/skills/verify/scripts/verify.mjs campfire
      node .claude/skills/verify/scripts/verify.mjs signposts
      node .claude/skills/verify/scripts/verify.mjs voting
      node .claude/skills/verify/scripts/verify.mjs flags

  plus `--gpu` runs. The playbook's frame capture applies, because the view gains fields.

Traps.

- `src/retro/agenda.ts` already means the vote's topic agenda (`Agenda`, `mayStart`). Do not reuse the word for the time plan in code; the ticket's event name `agenda/set` is fine, the state field is `plan`.
- The export's header is free text with no bar, which reads like a one-field action. Recognise the export as a whole by its `Next facilitator:` last line and drop its first line only then.
- `pendingSnapshot` and the reveal rules are untouched. The setup screen shows no per-person state (D5).
- Today's values stay the defaults everywhere, so every existing verify feature passes unchanged.
