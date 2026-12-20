/poteto-mode Build ticket T83 (Team health check) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The mood check is the pattern: state that only the server sees, a close latch and an aggregate view.
Branch: `t83-health-check` off `main`, after T63 and T72.
Read first: `CLAUDE.md` (D1, D5, D8), `tickets.md` sections T83 and T63, `docs/open-decisions.md` D1 and D5, T63's setup component and `parsePrevious`, then `src/retro/rules.ts` (`mood/log` and `moods/close`, lines 411 to 423), `src/retro/project.ts` (`moodView`, lines 226 to 235), `src/retro/types.ts` (lines 177 to 179) and `src/retro/notes.ts`.

Context. An optional check at the campfire: five to seven statements (for example "We release with confidence") each scored 1 to 5. Players tap scores on the board. The world shows one plain stone by the campfire per person who has answered, as the mood check's logs do (`src/world/Campfire.tsx` lines 18 to 24); the room sees a radar of totals only once the facilitator closes it.

Data shape.

```ts
// src/retro/health.ts
export type StatementId = string & { readonly __statement: true };
export type Score = 1 | 2 | 3 | 4 | 5;
export const HEALTH_BANK: readonly string[];   // generic statements, nothing company-specific (D1)
// RetroState
readonly health: {
  readonly statements: readonly { readonly id: StatementId; readonly text: string }[]; // 0, or 5 to 7
  readonly scores: Readonly<Record<StatementId, Readonly<Record<PlayerId, Score>>>>;  // never projected
  readonly closed: boolean;                                                           // one-way latch
};
// events
'health/set': { readonly statements: readonly string[] };       // facilitator, setup or context, before any score
'health/score': { readonly statement: StatementId; readonly score: Score }; // anyone, context, before close
'health/close': {};                                              // facilitator
// PlayerView.health
| { kind: 'off' }
| { kind: 'open'; statements; answered: number; mine: Readonly<Record<StatementId, Score>> }
| { kind: 'closed'; statements; totals: Readonly<Record<StatementId, { sum: number; n: number } | null>>; mine }
```

- One answer per person per statement: a second `health/score` replaces the first, as `mood/log` does.
- `totals[id]` is null when fewer than `LIMITS.moodHistogramMin` (3) people scored that statement, so one shy statement does not hide the rest. While open, `answered` counts people who scored at least one statement, never per statement.
- A removed player's scores stay, for the reason `player/remove` gives (`rules.ts` lines 795 to 796).
- Notes: `formatNotes` adds a "Health" section with each statement and its total (sum and count, or "too few answers"). T63's `parsePrevious` reads that section back, and setup shows last retro's totals beside this one's radar.
- Old records: `decodeRecord` fills `health` as off.

Files. `src/retro/health.ts` and test; `types.ts`, `rules.ts`, `initial.ts`, `project.ts`, `notes.ts`, T63's previous parser and their tests; `server/record.ts` and test; `src/net/protocol.ts` and `src/net/retroCodecs.ts` for the events; T63's setup step (pick from the bank, edit, reorder); a board panel with five buttons per statement and an SVG radar under the campfire panel (`src/board/ContextPanel.tsx`); plain answer stones at the campfire, one per `answered` (the shape added to `art/island/look.json` and its lab first); the verify feature below.

Out of scope. Trends across more than one previous retro. Per-person results. Free-text comments.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Reducer and projection tests: one score per person per statement, replace works, no viewer sees another's score before or after close, a statement with two answers shows null, the latch never reopens, `health/set` after the first score is refused.
- A verify feature, `health`, with its doc: three players score, the radar is absent before close, present after, a two-answer statement shows as too few; in `?quality=board` the radar renders (if T59 has merged; otherwise T59 adds the check); the notes carry the totals; pasting the notes into the next room's setup shows them.

      node .claude/skills/verify/scripts/verify.mjs health
      node .claude/skills/verify/scripts/verify.mjs campfire
      node .claude/skills/verify/scripts/verify.mjs finish

  The playbook's frame capture applies: no frame holds a `scores` record, a player ID beside a score, or a total before close.

Traps.

- No scoring in the world. Everyone sees every player's position, so a ring or stone that stands for a score tells the room who chose it (D5). The stones are identical, drawn from the `answered` count alone, in a fixed order.
- Totals shown twice leak by subtraction, which is why the mood latch exists (`types.ts` line 179). Closing is final, and a score after close is refused.
- `answered` must not move per statement while open, or a player who taps one statement shows the room which one they answered.
- The radar is plain SVG in the board. Do not reach into three for it; the board-only build (T59) must not load three.
