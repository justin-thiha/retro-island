/poteto-mode Build ticket T84 (Wrap-up rating and confidence votes) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Two reads in the mood check's pattern; the shape is below.
Branch: `t84-wrap-up-votes` off `main`, after T64 and T72.
Read first: `CLAUDE.md` (D5, D8), `tickets.md` sections T84, T64 and T80, `docs/open-decisions.md` D5, then `src/retro/rules.ts` (`mood/log` and `moods/close`, lines 411 to 423; `action/remove`, 725 to 732; `retro/finish`, 769 to 779), `src/retro/project.ts` (`moodView`, lines 226 to 235), `src/retro/types.ts` (`Action`, lines 142 to 153), `src/retro/notes.ts` and `src/world/stations/fixtures.tsx` (`Summit`).

Context. Two quick reads at the summit: each planted action gets a confidence vote (how sure are we this happens, 1 to 5), and the retro ends with a one-tap rating of how worthwhile the hour was.

Data shape.

```ts
// RetroState
readonly confidence: { readonly votes: Readonly<Record<ActionId, Readonly<Record<PlayerId, Score>>>>; readonly closed: boolean };
readonly rating: { readonly votes: Readonly<Record<PlayerId, Score>>; readonly closed: boolean };
// events, actions phase only
'confidence/vote': { readonly action: ActionId; readonly score: Score };  // anyone, planted actions only
'confidence/close': {};                                                    // facilitator
'rating/give': { readonly score: Score };                                  // anyone
'rating/close': {};                                                        // facilitator
// PlayerView
confidence: { kind: 'open'; answered: number; mine: Record<ActionId, Score> }
          | { kind: 'closed'; totals: Record<ActionId, { sum: number; n: number } | null>; mine };
rating:     { kind: 'open'; answered: number; mine: Score | null }
          | { kind: 'closed'; total: { sum: number; n: number } | null; mine: Score | null };
```

- `Score` is 1 to 5 (share T83's type if it has merged). A repeat vote replaces the earlier one.
- A total is null below `LIMITS.moodHistogramMin` (3) answers, per action and for the rating. Both close latches are one way.
- `action/remove` drops that action's votes. Editing a planted action keeps them.
- `retro/finish` closes any read still open, so the notes always carry the final totals. The finish header and blockers are unchanged.
- Notes and the Miro summary (`formatNotes`, and T80's `summaryClip` if it has merged) gain the confidence per action and the rating, or "too few answers".

Files. `src/retro/types.ts`, `rules.ts`, `initial.ts`, `project.ts`, `notes.ts` and their tests; `src/retro/miro.ts` if T80 has merged; `server/record.ts` and test (old records load with both reads empty and open); `src/net/retroCodecs.ts` and `src/net/protocol.ts` for the events; the actions board panel (`src/board/phases/actions/`) with five buttons per planted action and five for the rating; T64's command bar for the two closes; the world pieces at the summit, shapes added to `art/island/look.json` and its lab first; the verify feature below.

Out of scope. Confidence on draft actions. Any per-person result.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Reducer and projection tests: one vote per person per action, replacement, no viewer sees another's score, totals null below three, latches hold, removal drops votes, finish closes both.
- A verify feature, `wrap-up-votes`, with its doc: three players vote on two actions and rate; totals are absent before close and present after; a frame capture from a fourth page shows no score beside a player ID; the notes carry both, and so does the Miro summary if T80 has merged.

      node .claude/skills/verify/scripts/verify.mjs wrap-up-votes
      node .claude/skills/verify/scripts/verify.mjs flags
      node .claude/skills/verify/scripts/verify.mjs finish

  The playbook's frame capture applies.

Traps.

- The world must not show an answer to the room. Everyone sees every player's position and held object, so stepping onto stone 4, or holding up a flag numbered 2, tells the room that person's score (D5). So, as the ticket says, the number on a held flag shows only on its holder's screen (others see a blank flag), and the five stones sit in a per-client shuffled order, so a position says nothing.
- `answered` counts people who answered at least once, never per action, for the same reason as T83.
- The actions phase ends with `retro/finish`, after which state is read-only. Any vote after finish is refused by the phase gate; do not add a done-phase write.
