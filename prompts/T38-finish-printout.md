/poteto-mode Build ticket T38 (Finish retro, summit printout and full-notes download) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t38-finish` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T38 and T15, `docs/open-decisions.md` D1, D4 and D9 with their 7 October amendments, then `src/retro/`, `src/retro/export.ts` (T15), `src/world/stations/` and the dock registry.

Context. The closing moment. The facilitator finishes the retro, the room becomes read-only, a large copy of the full notes feeds out of a cloud beside the summit for everyone, and only the facilitator downloads the file. The download depends on T29's confirmation. If that narrows, swapping the download for T15's action-table export must stay a one-line change.

Shape.

- `PHASES` gains `done` after `actions`. A facilitator event `retro/finish {}` moves `actions` to `done`, accepted only when every action is planted (drafts planted or removed). The rules table rejects every write in `done` except `room/close`, and `phase/back` from `done` is rejected, so the printout and the download always show the same notes.
- `src/retro/notes.ts`: a pure `formatNotes(view, header, date): string` producing Markdown in a fixed order: header (the facilitator's typed header from T15), date, purpose, mood histogram if shown, previous actions with their status, revealed cards grouped by theme with vote tallies and author initials if revealed, topics in the order discussed, the action table (outcome, owner, due, link, status), and the next facilitator. Generic headings only (D1). It reads only fields every player's view shares in `done`, so the facilitator's file matches what everyone saw.
- Dock: "Finish retro", disabled with a list of what is missing. In `done`, a "Download notes" button for the facilitator only: a Blob and an anchor with `download="retro-notes-<date>.md"`, created inside the click handler so browsers do not block it. T15's copy button stays as the fallback.
- World: in `done`, a cloud beside the summit feeds out a large sheet over about 8 seconds, with the `formatNotes` output drawn to a canvas texture that scrolls as it feeds, then hangs readable. Aiming at it (T35) opens the notes in a scrollable overlay. If the animation is cut at G3, the sheet appears static.

Out of scope. Moving everyone to the summit (the facilitator uses gather). Any integration (D9).

Verify. Unit: `retro/finish` is rejected with a draft action and from a non-facilitator; every write event is rejected in `done`; a golden-string test for `formatNotes`. Live with three contexts: the facilitator finishes; all three screenshot the printout; only the facilitator has a download button; Playwright captures the downloaded file and asserts it equals `formatNotes` of the facilitator's view; frame capture shows no player received anything at finish beyond the view.
