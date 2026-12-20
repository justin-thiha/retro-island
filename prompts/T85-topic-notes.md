/poteto-mode Build ticket T85 (Discussion notes per topic) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One state field and one facilitator event; the shape is below.
Branch: `t85-topic-notes` off `main`, after T64 and T72.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T85, T64 and T66, `art/island/look.json` (the ridge station, lines 265 to 285), then `src/retro/types.ts` (`Topic`, lines 156 to 160; `topic` and `discussed`, 198 to 199), `src/retro/rules.ts` (`endTopic`, lines 172 to 175; `topic/start`, 607; `LIMITS.longText`, line 50), `src/retro/notes.ts` (the "Discussed" section, lines 100 to 101), `src/board/Topic.tsx` and `src/world/stations/fixtures.tsx` (`Ridge`, lines 94 to 100).

Context. While a topic runs, the facilitator types a few lines of what was said and decided. They show on the ridge and the board, and land in the notes under that topic.

Data shape.

```ts
// RetroState
readonly topicNotes: Readonly<Record<ThemeId, string>>;  // trimmed, at most LIMITS.longText (280)
// event
'topic/note': { readonly theme: ThemeId; readonly text: string };  // facilitator, vote phase
// PlayerView.topicNotes: public, same shape
```

- Keyed by theme, not by the running `Topic`, so a note survives `endTopic` (which clears `topic`) and going back a phase. The rule accepts the running topic or any discussed theme; an empty text deletes the note.
- Notes: `formatNotes` writes each discussed topic's note under its line in "Discussed". T80's summary, if merged, adds it too.
- Old records: `decodeRecord` fills `{}`.

The ridge has no sign today: its props (look.json line 274) are braziers, pebble piles and the cave, and `Ridge` draws benches and the cave. Add a sign to the ridge in `art/island/look.json` and `art/island/lab.html` with a reference render first, then build it. The text on it is canvas text, as the notes sheet draws it (`src/world/NotesSheet.tsx`) or the crystal projection's (`src/world/stations/crystal.ts`, `projectable`, line 138).

Files. `src/retro/types.ts`, `rules.ts`, `initial.ts`, `project.ts`, `notes.ts` and their tests; `server/record.ts` and test; `src/net/retroCodecs.ts` for the event; a text field in T64's topic controls; the note under the topic banner in `src/board/Topic.tsx`; the ridge sign in `src/world/stations/fixtures.tsx` or its own file; `art/island/look.json`, `lab.html` and the ridge reference.

Out of scope. Notes from anyone but the facilitator. Rich text. Notes in other phases.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Reducer tests: only the facilitator writes, the cap at 280, the note survives `topic/end`, back and return (and T66's restored topic if it has merged), an empty text deletes, a note on a theme never discussed is refused.
- Verify, extending `voting`: the facilitator types a note during a topic, a second page sees it on the board and, with `--gpu`, on the ridge sign; after finish the notes carry it under the topic.

      node .claude/skills/verify/scripts/verify.mjs voting
      node .claude/skills/verify/scripts/verify.mjs voting --gpu
      node .claude/skills/verify/scripts/verify.mjs finish
      node .claude/skills/verify/scripts/verify.mjs command-bar

Traps.

- Only the facilitator writes, so a note never shows who said what unless the facilitator types a name. Do not add an author field.
- The look.json change redeploys the Worker on merge. Merge outside a retro.
- A canvas texture per keystroke is expensive. Repaint the sign when the note changes, debounced, not per frame.
